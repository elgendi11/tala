import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InventoryMovementType, PurchaseOrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { calculateMovingWeightedAverageCost } from '../inventory/inventory.service';
import { CreateGoodsReceiptDto } from './dto/purchasing.dto';

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function roundCost(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

@Injectable()
export class GoodsReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService
  ) {}

  findAll(actor: AuthenticatedUser) {
    return this.prisma.goodsReceipt.findMany({
      where: { storeId: actor.storeId },
      orderBy: { receivedAt: 'desc' },
      include: {
        purchaseOrder: { include: { supplier: true } },
        items: { include: { variant: { include: { product: true } } } },
      },
    });
  }

  async receive(actor: AuthenticatedUser, dto: CreateGoodsReceiptDto, ipAddress?: string) {
    const freightCost = roundMoney(dto.freightCost ?? 0);
    const additionalCost = roundMoney(dto.additionalCost ?? 0);
    const totalExtraCosts = roundMoney(freightCost + additionalCost);

    const receipt = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`
          SELECT id FROM purchase_orders WHERE id = ${dto.purchaseOrderId}::uuid FOR UPDATE
        `;
      }

      const po = await tx.purchaseOrder.findFirst({
        where: { id: dto.purchaseOrderId, storeId: actor.storeId },
        include: { items: true },
      });
      if (!po) throw new NotFoundException('Purchase order not found');

      if (
        po.status !== PurchaseOrderStatus.APPROVED &&
        po.status !== PurchaseOrderStatus.PARTIALLY_RECEIVED
      ) {
        throw new BadRequestException(
          'Goods can only be received against APPROVED or PARTIALLY_RECEIVED purchase orders'
        );
      }

      const canOverride =
        actor.roles.includes('SUPER_ADMIN') ||
        actor.permissions.some((p) => p.replace('.', ':') === 'purchases:approve');

      if (dto.allowOverReceive && !canOverride) {
        throw new ForbiddenException('Over-receiving requires purchases:approve authorization');
      }

      // Validate lines and compute total accepted value for freight/landed cost allocation
      let totalAcceptedValue = 0;
      const preparedLines = dto.items.map((line) => {
        const poItem = po.items.find((i) => i.id === line.purchaseOrderItemId);
        if (!poItem) {
          throw new BadRequestException(`PO item ${line.purchaseOrderItemId} not found on this order`);
        }

        const damaged = line.damagedQty ?? 0;
        const rejected = line.rejectedQty ?? 0;
        const totalLineQty = line.acceptedQty + damaged + rejected;
        if (totalLineQty <= 0) {
          throw new BadRequestException('Received line quantity must be greater than zero');
        }

        const qtyCountedAgainstOrder = line.acceptedQty + damaged;
        const remaining = poItem.orderedQty - poItem.receivedQty;
        if (qtyCountedAgainstOrder > remaining && !dto.allowOverReceive) {
          throw new BadRequestException(
            `Cannot receive ${qtyCountedAgainstOrder} units; only ${remaining} remaining on order`
          );
        }

        const baseUnitCost = roundCost(
          line.unitCost !== undefined
            ? line.unitCost
            : Number(poItem.landedUnitCost) > 0
            ? Number(poItem.landedUnitCost)
            : Number(poItem.unitCost)
        );
        const acceptedLineValue = line.acceptedQty * baseUnitCost;
        totalAcceptedValue = roundMoney(totalAcceptedValue + acceptedLineValue);

        return {
          poItem,
          acceptedQty: line.acceptedQty,
          damagedQty: damaged,
          rejectedQty: rejected,
          totalLineQty,
          baseUnitCost,
          acceptedLineValue,
        };
      });

      const receiptNumber = `GRN-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;

      const receiptItemsToCreate: {
        purchaseOrderItemId: string;
        variantId: string | null;
        receivedQty: number;
        acceptedQty: number;
        damagedQty: number;
        rejectedQty: number;
        unitCost: number;
        landedUnitCost: number;
      }[] = [];

      for (const line of preparedLines) {
        const extraShare =
          totalAcceptedValue > 0 && line.acceptedQty > 0
            ? (line.acceptedLineValue / totalAcceptedValue) * totalExtraCosts
            : 0;
        const landedUnitCost =
          line.acceptedQty > 0
            ? roundCost(line.baseUnitCost + extraShare / line.acceptedQty)
            : line.baseUnitCost;

        receiptItemsToCreate.push({
          purchaseOrderItemId: line.poItem.id,
          variantId: line.poItem.variantId,
          receivedQty: line.totalLineQty,
          acceptedQty: line.acceptedQty,
          damagedQty: line.damagedQty,
          rejectedQty: line.rejectedQty,
          unitCost: line.baseUnitCost,
          landedUnitCost,
        });

        // Update PO Item received quantity (accepted + damaged fulfilled against order)
        const fulfilledQty = line.acceptedQty + line.damagedQty;
        if (fulfilledQty > 0) {
          await tx.purchaseOrderItem.update({
            where: { id: line.poItem.id },
            data: { receivedQty: line.poItem.receivedQty + fulfilledQty },
          });
        }

        // Lock BEFORE reading InventoryBalance so concurrent receipts see latest MWAC & qty
        const itemVariantId = line.poItem.variantId;
        if (itemVariantId && (line.acceptedQty > 0 || line.damagedQty > 0)) {
          if (typeof tx.$queryRaw === 'function') {
            await tx.$queryRaw`
              SELECT "id" FROM "inventory_balances"
              WHERE "storeId" = ${actor.storeId}::uuid AND "variantId" = ${itemVariantId}::uuid
              FOR UPDATE
            `;
          }

          let balance = await tx.inventoryBalance.findUnique({
            where: {
              storeId_variantId: { storeId: actor.storeId, variantId: itemVariantId },
            },
          });

          if (!balance) {
            balance = await tx.inventoryBalance.create({
              data: {
                storeId: actor.storeId,
                variantId: itemVariantId,
                quantity: 0,
                averageCost: landedUnitCost,
              },
            });
          }

          const prevQty = balance.quantity;
          const nextQty = prevQty + line.acceptedQty;
          const nextAvgCost =
            line.acceptedQty > 0
              ? calculateMovingWeightedAverageCost(
                  prevQty,
                  Number(balance.averageCost),
                  line.acceptedQty,
                  landedUnitCost
                )
              : Number(balance.averageCost);

          await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: {
              quantity: nextQty,
              damagedQty: balance.damagedQty + line.damagedQty,
              averageCost: nextAvgCost,
            },
          });

          if (line.acceptedQty > 0) {
            await tx.inventoryMovement.create({
              data: {
                storeId: actor.storeId,
                variantId: itemVariantId,
                responsibleUserId: actor.id,
                type: InventoryMovementType.PURCHASE_RECEIPT,
                quantityDelta: line.acceptedQty,
                unitCost: landedUnitCost,
                previousBalance: prevQty,
                newBalance: nextQty,
                balanceAfter: nextQty,
                referenceType: 'GOODS_RECEIPT',
                notes: `${receiptNumber} (${po.poNumber})`,
              },
            });
          }

          if (line.damagedQty > 0) {
            await tx.inventoryMovement.create({
              data: {
                storeId: actor.storeId,
                variantId: itemVariantId,
                responsibleUserId: actor.id,
                type: InventoryMovementType.DAMAGE,
                quantityDelta: line.damagedQty,
                unitCost: landedUnitCost,
                previousBalance: nextQty,
                newBalance: nextQty,
                balanceAfter: nextQty,
                referenceType: 'GOODS_RECEIPT_DAMAGED',
                notes: `${receiptNumber} damaged on arrival: ${line.damagedQty}`,
              },
            });
          }
        }
      }

      const createdReceipt = await tx.goodsReceipt.create({
        data: {
          storeId: actor.storeId,
          purchaseOrderId: po.id,
          receivedById: actor.id,
          receiptNumber,
          deliveryDocRef: dto.deliveryDocRef?.trim(),
          freightCost,
          additionalCost,
          notes: dto.notes?.trim(),
          items: { create: receiptItemsToCreate },
        },
        include: { items: true },
      });

      // Recompute PO status
      const updatedItems = await tx.purchaseOrderItem.findMany({
        where: { purchaseOrderId: po.id },
      });
      const allReceived = updatedItems.every((i) => i.receivedQty >= i.orderedQty);
      const anyReceived = updatedItems.some((i) => i.receivedQty > 0);
      const nextStatus = allReceived
        ? PurchaseOrderStatus.FULLY_RECEIVED
        : anyReceived
        ? PurchaseOrderStatus.PARTIALLY_RECEIVED
        : po.status;

      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: nextStatus },
      });

      return createdReceipt;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'GOODS_RECEIPT_CREATED',
      entityType: 'GoodsReceipt',
      entityId: receipt.id,
      afterData: {
        receiptNumber: receipt.receiptNumber,
        purchaseOrderId: dto.purchaseOrderId,
      },
      ipAddress,
    });

    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'GOODS_RECEIVED',
      title: 'Goods Received into Inventory',
      titleAr: 'تم استلام بضاعة جديدة للمخزون',
      message: `Receipt ${receipt.receiptNumber} posted and MWAC updated`,
      messageAr: `تم ترحيل إذن الاستلام ${receipt.receiptNumber} وتحديث المخزون`,
      entityId: receipt.id,
      reference: receipt.receiptNumber,
    });

    return receipt;
  }
}

