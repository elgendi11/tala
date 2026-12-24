import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InventoryMovementType, ReturnDisposition } from '@prisma/client';
import { Decimal, dCost } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  AdjustStockDto,
  ClearStockDto,
  CreateStockCountDto,
  IssueStockDto,
  ListInventoryQueryDto,
  ListMovementsQueryDto,
  OpeningStockDto,
  ReceiveStockDto,
} from './dto/inventory.dto';

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function roundCost(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

/**
 * Moving Weighted Average Cost (MWAC)
 * New Average Cost = (Current Inventory Value + Incoming Inventory Value) / (Current Stock Qty + Incoming Qty)
 */
export function calculateMovingWeightedAverageCost(
  currentQty: number,
  currentAvgCost: number,
  incomingQty: number,
  incomingUnitCost: number
): number {
  const totalQty = currentQty + incomingQty;
  if (totalQty <= 0) return roundCost(incomingUnitCost);
  const currentValue = currentQty * currentAvgCost;
  const incomingValue = incomingQty * incomingUnitCost;
  return roundCost((currentValue + incomingValue) / totalQty);
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService
  ) {}

  private async lockBalanceRow(tx: any, storeId: string, variantId: string) {
    if (typeof tx.$queryRaw === 'function') {
      await tx.$queryRaw`
        SELECT "id" FROM "inventory_balances"
        WHERE "storeId" = ${storeId}::uuid AND "variantId" = ${variantId}::uuid
        FOR UPDATE
      `;
    }
  }

  private async getAllowNegativeStock(tx: any, storeId: string): Promise<boolean> {
    if (!tx.storeSettings?.findUnique) return false;
    const settings = await tx.storeSettings.findUnique({ where: { storeId } });
    return Boolean(settings?.allowNegativeStock);
  }

  async getBalances(actor: AuthenticatedUser, query: ListInventoryQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where = {
      storeId: actor.storeId,
      variant: {
        product: { isArchived: false },
        ...(search
          ? {
              OR: [
                { sku: { contains: search, mode: 'insensitive' as const } },
                { barcodes: { some: { code: { contains: search } } } },
                { product: { name: { contains: search, mode: 'insensitive' as const } } },
                { product: { nameAr: { contains: search } } },
              ],
            }
          : {}),
      },
    };

    const [rows, total, allForValuation] = await this.prisma.$transaction([
      this.prisma.inventoryBalance.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          variant: {
            include: {
              product: { include: { category: true, brand: true } },
              barcodes: true,
              prices: { where: { isActive: true }, orderBy: { effectiveAt: 'desc' }, take: 1 },
            },
          },
        },
      }),
      this.prisma.inventoryBalance.count({ where }),
      this.prisma.inventoryBalance.findMany({
        where,
        select: { quantity: true, averageCost: true },
      }),
    ]);

    const totalValuation = roundMoney(
      allForValuation.reduce(
        (sum, r) => sum + roundMoney(r.quantity * Number(r.averageCost)),
        0
      )
    );

    const now = new Date();
    const activeOffers =
      rows.length > 0 && this.prisma.productOffer?.findMany
        ? await this.prisma.productOffer.findMany({
            where: {
              storeId: actor.storeId,
              variantId: { in: rows.map((r) => r.variantId) },
              isActive: true,
              startsAt: { lte: now },
              endsAt: { gte: now },
            },
            orderBy: { createdAt: 'desc' },
          })
        : [];
    const offerByVariant = new Map<string, (typeof activeOffers)[number]>();
    for (const o of activeOffers) {
      if (!offerByVariant.has(o.variantId)) offerByVariant.set(o.variantId, o);
    }

    const items = rows.map((row) => {
      const avgCost = Number(row.averageCost);
      const valuation = roundMoney(row.quantity * avgCost);
      const reorderPoint = row.variant.reorderPoint;
      const isLowStock = row.quantity <= reorderPoint;
      const regularPrice = Number(
        (row.variant as any).prices?.[0]?.retailPrice ??
          row.variant.sellingPrice ??
          row.variant.product.sellingPrice
      );
      const offer = offerByVariant.get(row.variantId);
      return {
        ...row,
        averageCost: avgCost,
        valuation,
        sellingPrice: offer ? Number(offer.offerPrice) : regularPrice,
        originalPrice: regularPrice,
        activeOffer: offer
          ? {
              id: offer.id,
              title: offer.title,
              offerPrice: Number(offer.offerPrice),
              originalPrice: Number(offer.originalPrice),
              discountPercent: offer.discountPercent ? Number(offer.discountPercent) : null,
              endsAt: offer.endsAt,
            }
          : null,
        isLowStock,
        recommendedReorderQty: isLowStock ? Math.max(1, reorderPoint * 2 - row.quantity) : 0,
      };
    });

    return { items, summary: { totalValuation }, meta: { page, limit, total } };
  }

  async getLowStockAlerts(actor: AuthenticatedUser) {
    const balances = await this.prisma.inventoryBalance.findMany({
      where: { storeId: actor.storeId },
      include: {
        variant: { include: { product: true } },
      },
    });

    return balances
      .filter((b) => b.quantity <= b.variant.reorderPoint)
      .map((b) => ({
        variantId: b.variantId,
        sku: b.variant.sku,
        productName: b.variant.product.name,
        productNameAr: b.variant.product.nameAr,
        quantity: b.quantity,
        reorderPoint: b.variant.reorderPoint,
        recommendedReorderQty: Math.max(1, b.variant.reorderPoint * 2 - b.quantity),
      }));
  }

  async getMovements(actor: AuthenticatedUser, query: ListMovementsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where = {
      storeId: actor.storeId,
      ...(query.variantId ? { variantId: query.variantId } : {}),
      ...(query.type ? { type: query.type } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          variant: { include: { product: true } },
        },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async recordOpeningStock(actor: AuthenticatedUser, dto: OpeningStockDto, ipAddress?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({ where: { id: dto.variantId } });
      if (!variant) throw new NotFoundException('Product variant not found');

      await this.lockBalanceRow(tx, actor.storeId, dto.variantId);

      let balance = await tx.inventoryBalance.findUnique({
        where: { storeId_variantId: { storeId: actor.storeId, variantId: dto.variantId } },
      });

      if (!balance) {
        balance = await tx.inventoryBalance.create({
          data: {
            storeId: actor.storeId,
            variantId: dto.variantId,
            quantity: 0,
            averageCost: dto.unitCost,
          },
        });
      }

      const previousBalance = balance.quantity;
      const newBalance = previousBalance + dto.quantity;
      const newAvgCost = calculateMovingWeightedAverageCost(
        previousBalance,
        Number(balance.averageCost),
        dto.quantity,
        dto.unitCost
      );

      const updatedBalance = await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { quantity: newBalance, averageCost: newAvgCost },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          storeId: actor.storeId,
          variantId: dto.variantId,
          responsibleUserId: actor.id,
          type: InventoryMovementType.OPENING_STOCK,
          quantityDelta: dto.quantity,
          unitCost: roundCost(dto.unitCost),
          previousBalance,
          newBalance,
          balanceAfter: newBalance,
          referenceType: 'OPENING_STOCK',
          notes: dto.notes?.trim() || 'Opening stock entry',
        },
      });

      return { balance: updatedBalance, movement };
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'INVENTORY_OPENING_STOCK',
      entityType: 'InventoryBalance',
      entityId: result.balance.id,
      afterData: {
        variantId: dto.variantId,
        quantity: dto.quantity,
        unitCost: dto.unitCost,
        newBalance: result.balance.quantity,
      },
      ipAddress,
    });

    return result;
  }

  async receiveStock(actor: AuthenticatedUser, dto: ReceiveStockDto, ipAddress?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({ where: { id: dto.variantId } });
      if (!variant) throw new NotFoundException('Product variant not found');

      await this.lockBalanceRow(tx, actor.storeId, dto.variantId);

      let balance = await tx.inventoryBalance.findUnique({
        where: { storeId_variantId: { storeId: actor.storeId, variantId: dto.variantId } },
      });

      if (!balance) {
        balance = await tx.inventoryBalance.create({
          data: {
            storeId: actor.storeId,
            variantId: dto.variantId,
            quantity: 0,
            averageCost: dto.unitCost,
          },
        });
      }

      const previousBalance = balance.quantity;
      const newBalance = previousBalance + dto.quantity;
      const newAvgCost = calculateMovingWeightedAverageCost(
        previousBalance,
        Number(balance.averageCost),
        dto.quantity,
        dto.unitCost
      );

      const updatedBalance = await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { quantity: newBalance, averageCost: newAvgCost },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          storeId: actor.storeId,
          variantId: dto.variantId,
          responsibleUserId: actor.id,
          type: InventoryMovementType.PURCHASE_RECEIPT,
          quantityDelta: dto.quantity,
          unitCost: roundCost(dto.unitCost),
          previousBalance,
          newBalance,
          balanceAfter: newBalance,
          referenceType: dto.referenceType ?? 'PURCHASE_RECEIPT',
          referenceId: dto.referenceId,
          notes: dto.notes?.trim(),
        },
      });

      return { balance: updatedBalance, movement };
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'INVENTORY_RECEIVED',
      entityType: 'InventoryBalance',
      entityId: result.balance.id,
      afterData: {
        variantId: dto.variantId,
        quantity: dto.quantity,
        unitCost: dto.unitCost,
        averageCost: Number(result.balance.averageCost),
        newBalance: result.balance.quantity,
      },
      ipAddress,
    });

    return result;
  }

  async issueStock(actor: AuthenticatedUser, dto: IssueStockDto, ipAddress?: string) {
    const allowedIssueTypes: InventoryMovementType[] = [
      InventoryMovementType.SALE,
      InventoryMovementType.SUPPLIER_RETURN,
      InventoryMovementType.DAMAGE,
      InventoryMovementType.WRITE_OFF,
    ];
    if (!allowedIssueTypes.includes(dto.type)) {
      throw new BadRequestException('Invalid movement type for stock issue');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockBalanceRow(tx, actor.storeId, dto.variantId);

      const balance = await tx.inventoryBalance.findUnique({
        where: { storeId_variantId: { storeId: actor.storeId, variantId: dto.variantId } },
      });
      if (!balance) throw new NotFoundException('Inventory balance not found');

      const allowNegative = await this.getAllowNegativeStock(tx, actor.storeId);
      const previousBalance = balance.quantity;
      const newBalance = previousBalance - dto.quantity;

      if (newBalance < 0 && !allowNegative) {
        throw new BadRequestException(
          `Insufficient inventory balance (available: ${previousBalance}, requested: ${dto.quantity})`
        );
      }

      const unitCost = roundCost(Number(balance.averageCost));
      const updatedBalance = await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: {
          quantity: newBalance,
          ...(dto.type === InventoryMovementType.DAMAGE
            ? { damagedQty: balance.damagedQty + dto.quantity }
            : {}),
        },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          storeId: actor.storeId,
          variantId: dto.variantId,
          responsibleUserId: actor.id,
          type: dto.type,
          quantityDelta: -dto.quantity,
          unitCost,
          previousBalance,
          newBalance,
          balanceAfter: newBalance,
          referenceType: dto.referenceType ?? dto.type,
          referenceId: dto.referenceId,
          notes: dto.reason?.trim(),
        },
      });

      return { balance: updatedBalance, movement };
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: `INVENTORY_${dto.type}`,
      entityType: 'InventoryBalance',
      entityId: result.balance.id,
      afterData: {
        variantId: dto.variantId,
        quantity: dto.quantity,
        newBalance: result.balance.quantity,
      },
      ipAddress,
    });

    return result;
  }

  async adjustStock(actor: AuthenticatedUser, dto: AdjustStockDto, ipAddress?: string) {
    if (dto.quantityDelta === 0) {
      throw new BadRequestException('Adjustment quantityDelta cannot be zero');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockBalanceRow(tx, actor.storeId, dto.variantId);

      let balance = await tx.inventoryBalance.findUnique({
        where: { storeId_variantId: { storeId: actor.storeId, variantId: dto.variantId } },
      });
      if (!balance) {
        balance = await tx.inventoryBalance.create({
          data: {
            storeId: actor.storeId,
            variantId: dto.variantId,
            quantity: 0,
            averageCost: dto.unitCost ?? 0,
          },
        });
      }

      const allowNegative = await this.getAllowNegativeStock(tx, actor.storeId);
      const bucket = dto.bucket ?? 'AVAILABLE';

      const previousBalance = balance.quantity;
      let newBalance = previousBalance;
      let newDamaged = balance.damagedQty;
      let newQuarantined = balance.quarantinedQty;
      let newAvgCost = Number(balance.averageCost);

      if (bucket === 'AVAILABLE') {
        newBalance = previousBalance + dto.quantityDelta;
        if (newBalance < 0 && !allowNegative) {
          throw new BadRequestException('Adjustment would result in negative inventory');
        }
        if (dto.quantityDelta > 0 && dto.unitCost !== undefined) {
          newAvgCost = calculateMovingWeightedAverageCost(
            previousBalance,
            newAvgCost,
            dto.quantityDelta,
            dto.unitCost
          );
        } else if (newBalance === 0 && dto.resetAverageCost) {
          newAvgCost = 0;
        }
      } else if (bucket === 'DAMAGED') {
        newDamaged = balance.damagedQty + dto.quantityDelta;
        if (newDamaged < 0) throw new BadRequestException('Damaged balance cannot be negative');
      } else if (bucket === 'QUARANTINED') {
        newQuarantined = balance.quarantinedQty + dto.quantityDelta;
        if (newQuarantined < 0) {
          throw new BadRequestException('Quarantined balance cannot be negative');
        }
      }

      const unitCost = roundCost(dto.unitCost ?? Number(balance.averageCost));

      const adjustment = await tx.stockAdjustment.create({
        data: {
          storeId: actor.storeId,
          reason: dto.reason.trim(),
          items: {
            create: [
              {
                variantId: dto.variantId,
                quantityDelta: dto.quantityDelta,
                unitCost,
              },
            ],
          },
        },
      });

      const updatedBalance = await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: {
          quantity: newBalance,
          damagedQty: newDamaged,
          quarantinedQty: newQuarantined,
          averageCost: newAvgCost,
        },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          storeId: actor.storeId,
          variantId: dto.variantId,
          responsibleUserId: actor.id,
          type:
            dto.quantityDelta > 0
              ? InventoryMovementType.ADJUSTMENT_IN
              : InventoryMovementType.ADJUSTMENT_OUT,
          quantityDelta: dto.quantityDelta,
          unitCost,
          previousBalance,
          newBalance,
          balanceAfter: newBalance,
          referenceType: 'STOCK_ADJUSTMENT',
          referenceId: adjustment.id,
          notes: `[${bucket}] ${dto.reason.trim()}`,
        },
      });

      return { adjustment, balance: updatedBalance, movement };
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'INVENTORY_ADJUSTED',
      entityType: 'StockAdjustment',
      entityId: result.adjustment.id,
      afterData: {
        variantId: dto.variantId,
        quantityDelta: dto.quantityDelta,
        reason: dto.reason,
        newBalance: result.balance.quantity,
      },
      ipAddress,
    });

    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'INVENTORY_UPDATED',
      title: 'Inventory Adjusted',
      titleAr: 'تم تعديل المخزون',
      message: `Inventory adjusted (${dto.quantityDelta > 0 ? '+' : ''}${dto.quantityDelta}) • New balance: ${result.balance.quantity}`,
      messageAr: `تم تعديل المخزون (${dto.quantityDelta > 0 ? '+' : ''}${dto.quantityDelta}) • الرصيد الجديد: ${result.balance.quantity}`,
      entityId: result.balance.id,
    });

    return result;
  }

  async clearStock(actor: AuthenticatedUser, dto: ClearStockDto, ipAddress?: string) {
    const reasonText = dto.reason?.trim() || 'Removed accidental stock entry';
    const includeOtherBuckets = dto.includeDamagedAndQuarantined !== false;
    const resetAvgCost = dto.resetAverageCost !== false;

    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockBalanceRow(tx, actor.storeId, dto.variantId);

      const balance = await tx.inventoryBalance.findUnique({
        where: { storeId_variantId: { storeId: actor.storeId, variantId: dto.variantId } },
      });
      if (!balance) {
        throw new NotFoundException('Inventory balance not found');
      }

      const prevAvailable = balance.quantity;
      const prevDamaged = balance.damagedQty;
      const prevQuarantined = balance.quarantinedQty;
      const prevAvgCost = Number(balance.averageCost);

      const willChangeAvailable = prevAvailable !== 0;
      const willChangeOther = includeOtherBuckets && (prevDamaged !== 0 || prevQuarantined !== 0);
      const willResetCost = resetAvgCost && prevAvgCost !== 0;

      if (!willChangeAvailable && !willChangeOther && !willResetCost) {
        throw new BadRequestException('Inventory balance is already zero');
      }

      const nextDamaged = includeOtherBuckets ? 0 : prevDamaged;
      const nextQuarantined = includeOtherBuckets ? 0 : prevQuarantined;
      const nextAvgCost = resetAvgCost ? 0 : prevAvgCost;
      const quantityDelta = -prevAvailable;

      const adjustment = await tx.stockAdjustment.create({
        data: {
          storeId: actor.storeId,
          reason: reasonText,
          items: {
            create: [
              {
                variantId: dto.variantId,
                quantityDelta,
                unitCost: roundCost(prevAvgCost),
              },
            ],
          },
        },
      });

      const updatedBalance = await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: {
          quantity: 0,
          damagedQty: nextDamaged,
          quarantinedQty: nextQuarantined,
          averageCost: nextAvgCost,
        },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          storeId: actor.storeId,
          variantId: dto.variantId,
          responsibleUserId: actor.id,
          type: InventoryMovementType.ADJUSTMENT_OUT,
          quantityDelta,
          unitCost: roundCost(prevAvgCost),
          previousBalance: prevAvailable,
          newBalance: 0,
          balanceAfter: 0,
          referenceType: 'ACCIDENTAL_STOCK_REMOVAL',
          referenceId: adjustment.id,
          notes: `[CLEAR_STOCK] ${reasonText}`,
        },
      });

      return {
        adjustment,
        balance: updatedBalance,
        movement,
        cleared: {
          available: prevAvailable,
          damaged: includeOtherBuckets ? prevDamaged : 0,
          quarantined: includeOtherBuckets ? prevQuarantined : 0,
          previousAverageCost: prevAvgCost,
        },
      };
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'INVENTORY_ACCIDENTAL_STOCK_CLEARED',
      entityType: 'InventoryBalance',
      entityId: result.balance.id,
      afterData: {
        variantId: dto.variantId,
        reason: reasonText,
        cleared: result.cleared,
        newBalance: result.balance.quantity,
        newAverageCost: Number(result.balance.averageCost),
      },
      ipAddress,
    });

    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'INVENTORY_UPDATED',
      title: 'Accidental Stock Cleared',
      titleAr: 'تمت إزالة رصيد المخزون',
      message: `Cleared ${result.cleared.available} units to 0`,
      messageAr: `تم تصفير ${result.cleared.available} قطعة من المخزون`,
      entityId: result.balance.id,
    });

    return result;
  }

  async recordStockCount(actor: AuthenticatedUser, dto: CreateStockCountDto, ipAddress?: string) {
    const count = await this.prisma.$transaction(async (tx) => {
      const itemsToCreate: {
        variantId: string;
        expectedQty: number;
        countedQty: number;
        variance: number;
      }[] = [];

      for (const line of dto.items) {
        const balance = await tx.inventoryBalance.findUnique({
          where: { storeId_variantId: { storeId: actor.storeId, variantId: line.variantId } },
        });
        if (!balance) throw new NotFoundException(`Balance not found for variant ${line.variantId}`);

        await this.lockBalanceRow(tx, actor.storeId, line.variantId);
        const variance = line.countedQty - balance.quantity;
        itemsToCreate.push({
          variantId: line.variantId,
          expectedQty: balance.quantity,
          countedQty: line.countedQty,
          variance,
        });

        if (variance !== 0) {
          await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: { quantity: line.countedQty },
          });
          await tx.inventoryMovement.create({
            data: {
              storeId: actor.storeId,
              variantId: line.variantId,
              responsibleUserId: actor.id,
              type:
                variance > 0
                  ? InventoryMovementType.ADJUSTMENT_IN
                  : InventoryMovementType.ADJUSTMENT_OUT,
              quantityDelta: variance,
              unitCost: balance.averageCost,
              previousBalance: balance.quantity,
              newBalance: line.countedQty,
              balanceAfter: line.countedQty,
              referenceType: 'STOCK_COUNT',
              notes: dto.notes?.trim() || 'Physical stock count reconciliation',
            },
          });
        }
      }

      return tx.stockCount.create({
        data: {
          storeId: actor.storeId,
          notes: dto.notes?.trim(),
          items: { create: itemsToCreate },
        },
        include: { items: true },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'INVENTORY_STOCK_COUNT',
      entityType: 'StockCount',
      entityId: count.id,
      afterData: { itemsCount: count.items.length },
      ipAddress,
    });

    return count;
  }

  /**
   * Phase F transactional hook: Deduct stock atomically inside a POS checkout transaction.
   * Reuses Phase D row-level locking, negative stock prevention, MWAC cost snapshot, and immutable movements.
   */
  async applySaleDeductionInTx(
    tx: any,
    params: {
      storeId: string;
      variantId: string;
      quantity: number;
      userId: string;
      invoiceId: string;
      invoiceNumber: string;
    }
  ): Promise<Decimal> {
    // Lock BEFORE reading balance so concurrent checkouts read newly committed quantity
    await this.lockBalanceRow(tx, params.storeId, params.variantId);

    const balance = await tx.inventoryBalance.findUnique({
      where: {
        storeId_variantId: { storeId: params.storeId, variantId: params.variantId },
      },
    });
    if (!balance) {
      throw new BadRequestException(`No inventory balance found for variant ${params.variantId}`);
    }

    const allowNegative = await this.getAllowNegativeStock(tx, params.storeId);
    const previousBalance = balance.quantity;
    const newBalance = previousBalance - params.quantity;

    if (newBalance < 0 && !allowNegative) {
      throw new BadRequestException(
        `Insufficient inventory balance (available: ${previousBalance}, requested: ${params.quantity})`
      );
    }

    const unitCost = dCost(balance.averageCost.toString());

    await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: { quantity: newBalance },
    });

    await tx.inventoryMovement.create({
      data: {
        storeId: params.storeId,
        variantId: params.variantId,
        responsibleUserId: params.userId,
        type: InventoryMovementType.SALE,
        quantityDelta: -params.quantity,
        unitCost: unitCost.toNumber(),
        previousBalance,
        newBalance,
        balanceAfter: newBalance,
        referenceType: 'SALES_INVOICE',
        referenceId: params.invoiceId,
        notes: `POS Sale ${params.invoiceNumber}`,
      },
    });

    return unitCost;
  }

  /**
   * Phase F transactional hook: Process sales return stock disposition inside a return transaction.
   * Restores resellable stock & recalculates MWAC using original cost snapshot; routes damaged/quarantined separately.
   */
  async applySalesReturnInTx(
    tx: any,
    params: {
      storeId: string;
      variantId: string;
      quantity: number;
      originalUnitCost: Decimal.Value;
      disposition: ReturnDisposition;
      userId: string;
      returnId: string;
      returnNumber: string;
    }
  ): Promise<void> {
    await this.lockBalanceRow(tx, params.storeId, params.variantId);

    let balance = await tx.inventoryBalance.findUnique({
      where: {
        storeId_variantId: { storeId: params.storeId, variantId: params.variantId },
      },
    });

    const returnCost = dCost(params.originalUnitCost);

    if (!balance) {
      balance = await tx.inventoryBalance.create({
        data: {
          storeId: params.storeId,
          variantId: params.variantId,
          quantity: 0,
          damagedQty: 0,
          quarantinedQty: 0,
          averageCost: returnCost.toNumber(),
        },
      });
      await this.lockBalanceRow(tx, params.storeId, params.variantId);
    }

    const previousBalance = balance.quantity;

    if (params.disposition === ReturnDisposition.RESELLABLE) {
      const currentValue = new Decimal(previousBalance).mul(balance.averageCost.toString());
      const returningValue = new Decimal(params.quantity).mul(returnCost);
      const newBalance = previousBalance + params.quantity;
      const newAvgCost =
        newBalance > 0
          ? dCost(currentValue.plus(returningValue).div(newBalance))
          : returnCost;

      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: {
          quantity: newBalance,
          averageCost: newAvgCost.toNumber(),
        },
      });

      await tx.inventoryMovement.create({
        data: {
          storeId: params.storeId,
          variantId: params.variantId,
          responsibleUserId: params.userId,
          type: InventoryMovementType.SALES_RETURN,
          quantityDelta: params.quantity,
          unitCost: returnCost.toNumber(),
          previousBalance,
          newBalance,
          balanceAfter: newBalance,
          referenceType: 'SALES_RETURN',
          referenceId: params.returnId,
          notes: `${params.returnNumber} (RESELLABLE)`,
        },
      });
    } else if (params.disposition === ReturnDisposition.DAMAGED) {
      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { damagedQty: balance.damagedQty + params.quantity },
      });

      await tx.inventoryMovement.create({
        data: {
          storeId: params.storeId,
          variantId: params.variantId,
          responsibleUserId: params.userId,
          type: InventoryMovementType.DAMAGE,
          quantityDelta: params.quantity,
          unitCost: returnCost.toNumber(),
          previousBalance,
          newBalance: previousBalance,
          balanceAfter: previousBalance,
          referenceType: 'SALES_RETURN_DAMAGED',
          referenceId: params.returnId,
          notes: `${params.returnNumber} (DAMAGED - not restored to resellable stock)`,
        },
      });
    } else {
      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { quarantinedQty: balance.quarantinedQty + params.quantity },
      });

      await tx.inventoryMovement.create({
        data: {
          storeId: params.storeId,
          variantId: params.variantId,
          responsibleUserId: params.userId,
          type: InventoryMovementType.SALES_RETURN,
          quantityDelta: params.quantity,
          unitCost: returnCost.toNumber(),
          previousBalance,
          newBalance: previousBalance,
          balanceAfter: previousBalance,
          referenceType: 'SALES_RETURN_QUARANTINED',
          referenceId: params.returnId,
          notes: `${params.returnNumber} (QUARANTINED)`,
        },
      });
    }
  }
}

