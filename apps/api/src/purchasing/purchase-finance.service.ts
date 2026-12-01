import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashMovementType,
  InventoryMovementType,
  PaymentStatus,
  PurchaseReturnCondition,
  ShiftStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  CreatePurchaseInvoiceDto,
  CreatePurchaseReturnDto,
  CreateSupplierPaymentDto,
} from './dto/purchasing.dto';

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function roundCost(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

@Injectable()
export class PurchaseFinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  // ============================================================================
  // PURCHASE INVOICES
  // ============================================================================

  listInvoices(actor: AuthenticatedUser) {
    return this.prisma.purchaseInvoice.findMany({
      where: { storeId: actor.storeId },
      orderBy: { createdAt: 'desc' },
      include: { supplier: true, purchaseOrder: true, goodsReceipt: true },
    });
  }

  async createInvoice(
    actor: AuthenticatedUser,
    dto: CreatePurchaseInvoiceDto,
    ipAddress?: string
  ) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    const invoiceNumber = dto.invoiceNumber.trim();
    const dup = await this.prisma.purchaseInvoice.findUnique({
      where: { supplierId_invoiceNumber: { supplierId: dto.supplierId, invoiceNumber } },
    });
    if (dup) {
      throw new ConflictException(
        `Supplier invoice "${invoiceNumber}" already registered for this supplier`
      );
    }

    const subtotal = roundMoney(dto.subtotal);
    const discountTotal = roundMoney(dto.discountTotal ?? 0);
    const taxTotal = roundMoney(dto.taxTotal ?? 0);
    const totalAmount = roundMoney(Math.max(0, subtotal - discountTotal + taxTotal));

    const created = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.purchaseInvoice.create({
        data: {
          storeId: actor.storeId,
          supplierId: dto.supplierId,
          purchaseOrderId: dto.purchaseOrderId,
          goodsReceiptId: dto.goodsReceiptId,
          invoiceNumber,
          invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
          subtotal,
          discountTotal,
          taxTotal,
          totalAmount,
          paidAmount: 0,
          paymentStatus: PaymentStatus.UNPAID,
        },
        include: { supplier: true },
      });

      await tx.supplier.update({
        where: { id: dto.supplierId },
        data: { balance: roundMoney(Number(supplier.balance) + totalAmount) },
      });

      return inv;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PURCHASE_INVOICE_CREATED',
      entityType: 'PurchaseInvoice',
      entityId: created.id,
      afterData: { invoiceNumber, totalAmount, supplierId: dto.supplierId },
      ipAddress,
    });

    return {
      ...created,
      outstandingAmount: totalAmount,
    };
  }

  // ============================================================================
  // SUPPLIER PAYMENTS
  // ============================================================================

  listPayments(actor: AuthenticatedUser) {
    return this.prisma.supplierPayment.findMany({
      where: { storeId: actor.storeId },
      orderBy: { paidAt: 'desc' },
      include: { supplier: true, purchaseInvoice: true },
    });
  }

  async createPayment(
    actor: AuthenticatedUser,
    dto: CreateSupplierPaymentDto,
    ipAddress?: string
  ) {
    const existingIdem = await this.prisma.supplierPayment.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existingIdem) {
      throw new ConflictException('Duplicate supplier payment idempotencyKey');
    }

    const amount = roundMoney(dto.amount);

    const payment = await this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!supplier) throw new NotFoundException('Supplier not found');

      if (dto.purchaseInvoiceId) {
        const inv = await tx.purchaseInvoice.findFirst({
          where: {
            id: dto.purchaseInvoiceId,
            supplierId: dto.supplierId,
            storeId: actor.storeId,
          },
        });
        if (!inv) throw new NotFoundException('Purchase invoice not found for this store/supplier');

        const remaining = roundMoney(Number(inv.totalAmount) - Number(inv.paidAmount));
        if (amount > remaining) {
          throw new BadRequestException(
            `Payment (${amount}) exceeds invoice outstanding amount (${remaining})`
          );
        }

        const nextPaid = roundMoney(Number(inv.paidAmount) + amount);
        const nextStatus =
          nextPaid >= roundMoney(Number(inv.totalAmount))
            ? PaymentStatus.PAID
            : PaymentStatus.PARTIAL;

        await tx.purchaseInvoice.update({
          where: { id: inv.id },
          data: { paidAmount: nextPaid, paymentStatus: nextStatus },
        });
      }

      const createdPayment = await tx.supplierPayment.create({
        data: {
          storeId: actor.storeId,
          supplierId: dto.supplierId,
          purchaseInvoiceId: dto.purchaseInvoiceId,
          amount,
          method: dto.method.trim().toUpperCase(),
          reference: dto.reference?.trim(),
          idempotencyKey: dto.idempotencyKey,
          notes: dto.notes?.trim(),
        },
        include: { supplier: true, purchaseInvoice: true },
      });

      await tx.supplier.update({
        where: { id: dto.supplierId },
        data: { balance: roundMoney(Number(supplier.balance) - amount) },
      });

      // If physical CASH, link to specified or active open CashShift and record CASH_OUT so Physical Cash Balance stays reconciled
      if (dto.method.trim().toUpperCase() === 'CASH') {
        const shift = dto.cashShiftId
          ? await tx.cashShift?.findFirst?.({
              where: { id: dto.cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
            })
          : await tx.cashShift?.findFirst?.({
              where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
              orderBy: { openedAt: 'desc' },
            });

        if (dto.cashShiftId && !shift) {
          throw new BadRequestException('Invalid or closed cash shift for this store');
        }

        if (shift && tx.cashMovement?.create) {
          await tx.cashMovement.create({
            data: {
              cashShiftId: shift.id,
              performedById: actor.id,
              type: CashMovementType.CASH_OUT,
              amount,
              reason: `Supplier payment (${supplier.name})`,
              referenceId: createdPayment.id,
            },
          });
        }
      }

      return createdPayment;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SUPPLIER_PAYMENT_CREATED',
      entityType: 'SupplierPayment',
      entityId: payment.id,
      afterData: { supplierId: dto.supplierId, amount, method: payment.method },
      ipAddress,
    });

    return payment;
  }

  // ============================================================================
  // PURCHASE RETURNS
  // ============================================================================

  listReturns(actor: AuthenticatedUser) {
    return this.prisma.purchaseReturn.findMany({
      where: { storeId: actor.storeId },
      orderBy: { createdAt: 'desc' },
      include: { supplier: true, purchaseInvoice: true, items: true },
    });
  }

  async createReturn(
    actor: AuthenticatedUser,
    dto: CreatePurchaseReturnDto,
    ipAddress?: string
  ) {
    const createdReturn = await this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!supplier) throw new NotFoundException('Supplier not found');

      const invoice = await tx.purchaseInvoice.findFirst({
        where: {
          id: dto.purchaseInvoiceId,
          supplierId: dto.supplierId,
          storeId: actor.storeId,
        },
      });
      if (!invoice) throw new NotFoundException('Purchase invoice not found for this store/supplier');

      const poId = dto.purchaseOrderId ?? invoice.purchaseOrderId;
      let poItems: any[] = [];
      if (poId) {
        const po = await tx.purchaseOrder.findUnique({
          where: { id: poId },
          include: { items: true },
        });
        poItems = po?.items ?? [];
      }

      // Check previously returned quantities for this invoice
      const priorReturns = await tx.purchaseReturn.findMany({
        where: { purchaseInvoiceId: invoice.id },
        include: { items: true },
      });
      const returnedByVariant = new Map<string, number>();
      for (const pr of priorReturns) {
        for (const item of pr.items) {
          returnedByVariant.set(
            item.variantId,
            (returnedByVariant.get(item.variantId) ?? 0) + item.quantity
          );
        }
      }

      let totalCredit = 0;
      const returnItemsToCreate: {
        variantId: string;
        quantity: number;
        unitCost: number;
        lineCredit: number;
        condition: PurchaseReturnCondition;
      }[] = [];

      const returnNumber = `PRET-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;

      for (const line of dto.items) {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`
            SELECT "id" FROM "inventory_balances"
            WHERE "storeId" = ${actor.storeId}::uuid AND "variantId" = ${line.variantId}::uuid
            FOR UPDATE
          `;
        }

        const balance = await tx.inventoryBalance.findUnique({
          where: { storeId_variantId: { storeId: actor.storeId, variantId: line.variantId } },
        });
        if (!balance) {
          throw new NotFoundException(`Inventory balance not found for variant ${line.variantId}`);
        }

        const poItem = poItems.find((i) => i.variantId === line.variantId);
        if (poItem) {
          const alreadyReturned = returnedByVariant.get(line.variantId) ?? 0;
          const maxReturnable = poItem.receivedQty - alreadyReturned;
          if (line.quantity > maxReturnable) {
            throw new BadRequestException(
              `Cannot return ${line.quantity} units; max returnable is ${maxReturnable}`
            );
          }
        }

        const snapshotUnitCost = roundCost(
          poItem
            ? Number(poItem.landedUnitCost) > 0
              ? Number(poItem.landedUnitCost)
              : Number(poItem.unitCost)
            : Number(balance.averageCost)
        );
        const lineCredit = roundMoney(line.quantity * snapshotUnitCost);
        totalCredit = roundMoney(totalCredit + lineCredit);

        if (line.condition === PurchaseReturnCondition.RESALABLE) {
          if (balance.quantity < line.quantity) {
            throw new BadRequestException(
              `Insufficient resellable stock for return (available: ${balance.quantity})`
            );
          }
          const nextQty = balance.quantity - line.quantity;
          await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: { quantity: nextQty },
          });
          await tx.inventoryMovement.create({
            data: {
              storeId: actor.storeId,
              variantId: line.variantId,
              responsibleUserId: actor.id,
              type: InventoryMovementType.SUPPLIER_RETURN,
              quantityDelta: -line.quantity,
              unitCost: snapshotUnitCost,
              previousBalance: balance.quantity,
              newBalance: nextQty,
              balanceAfter: nextQty,
              referenceType: 'PURCHASE_RETURN',
              notes: `${returnNumber} (RESALABLE)`,
            },
          });
        } else {
          if (balance.damagedQty < line.quantity) {
            throw new BadRequestException(
              `Insufficient damaged stock for return (damaged available: ${balance.damagedQty})`
            );
          }
          await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: { damagedQty: balance.damagedQty - line.quantity },
          });
          await tx.inventoryMovement.create({
            data: {
              storeId: actor.storeId,
              variantId: line.variantId,
              responsibleUserId: actor.id,
              type: InventoryMovementType.SUPPLIER_RETURN,
              quantityDelta: -line.quantity,
              unitCost: snapshotUnitCost,
              previousBalance: balance.quantity,
              newBalance: balance.quantity,
              balanceAfter: balance.quantity,
              referenceType: 'PURCHASE_RETURN_DAMAGED',
              notes: `${returnNumber} (DAMAGED)`,
            },
          });
        }

        returnItemsToCreate.push({
          variantId: line.variantId,
          quantity: line.quantity,
          unitCost: snapshotUnitCost,
          lineCredit,
          condition: line.condition,
        });
      }

      const ret = await tx.purchaseReturn.create({
        data: {
          storeId: actor.storeId,
          supplierId: dto.supplierId,
          purchaseOrderId: poId,
          purchaseInvoiceId: invoice.id,
          returnNumber,
          condition: dto.items[0].condition,
          totalCredit,
          reason: dto.reason?.trim(),
          items: { create: returnItemsToCreate },
        },
        include: { items: true, supplier: true },
      });

      // Reduce supplier liability balance
      await tx.supplier.update({
        where: { id: dto.supplierId },
        data: { balance: roundMoney(Number(supplier.balance) - totalCredit) },
      });

      return ret;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PURCHASE_RETURN_CREATED',
      entityType: 'PurchaseReturn',
      entityId: createdReturn.id,
      afterData: {
        returnNumber: createdReturn.returnNumber,
        totalCredit: Number(createdReturn.totalCredit),
      },
      ipAddress,
    });

    return createdReturn;
  }
}

