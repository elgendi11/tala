import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashMovementType,
  FinancialChannel,
  InventoryMovementType,
  MovementDirection,
  PaymentStatus,
  PurchasePaymentType,
  PurchaseReturnCondition,
  ShiftStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  CreatePurchaseInvoiceDto,
  CreatePurchaseReturnDto,
  CreateSupplierPaymentDto,
  UpdateSupplierPaymentDto,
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

    const { invoice, payment } = await this.prisma.$transaction(async (tx) => {
      let linkedPo: {
        id: string;
        supplierId: string;
        paymentType?: PurchasePaymentType;
        paymentSource?: FinancialChannel | null;
      } | null = null;
      if (dto.purchaseOrderId) {
        linkedPo = await tx.purchaseOrder.findFirst({
          where: { id: dto.purchaseOrderId, storeId: actor.storeId },
        });
        if (!linkedPo) {
          throw new NotFoundException('Purchase order not found');
        }
        if (linkedPo.supplierId !== dto.supplierId) {
          throw new BadRequestException('Purchase order belongs to a different supplier');
        }
      }

      const isCashOrder = linkedPo?.paymentType === PurchasePaymentType.CASH;
      const shouldConfirmPayment = Boolean(dto.confirmPayment);

      if (isCashOrder && !shouldConfirmPayment) {
        throw new BadRequestException(
          'Payment confirmation is required when registering an invoice for a CASH purchase order'
        );
      }

      if (shouldConfirmPayment) {
        const canPay =
          actor.roles.includes('SUPER_ADMIN') ||
          actor.permissions.some((p) => p.replace('.', ':') === 'supplier_payments:create');
        if (!canPay) {
          throw new ForbiddenException('Missing required permission: supplier_payments:create');
        }
        if (totalAmount <= 0) {
          throw new BadRequestException('Cannot confirm payment for zero-total purchase invoice');
        }
        if (dto.idempotencyKey) {
          const existingIdem = await tx.supplierPayment.findUnique({
            where: { idempotencyKey: dto.idempotencyKey },
          });
          if (existingIdem) {
            throw new ConflictException('Duplicate supplier payment idempotencyKey');
          }
        }
      }

      const resolvedSource = dto.paymentSource ?? linkedPo?.paymentSource ?? undefined;
      if (shouldConfirmPayment && !resolvedSource) {
        throw new BadRequestException(
          'Payment source (CASH or BANK) is required when confirming payment'
        );
      }

      // Validate explicit cashShiftId BEFORE creating the invoice/updating balances
      if (shouldConfirmPayment && resolvedSource === FinancialChannel.CASH && dto.cashShiftId) {
        const shift = await tx.cashShift?.findFirst?.({
          where: { id: dto.cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
        });
        if (!shift) {
          throw new BadRequestException('Invalid or closed cash shift for this store');
        }
      }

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

      const freshSupplier = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
      await tx.supplier.update({
        where: { id: dto.supplierId },
        data: { balance: roundMoney(Number((freshSupplier ?? supplier).balance) + totalAmount) },
      });

      let recordedPayment: any = null;
      if (shouldConfirmPayment && resolvedSource) {
        const paymentMethod = resolvedSource === FinancialChannel.CASH ? 'CASH' : 'BANK_TRANSFER';
        const idemKey = dto.idempotencyKey?.trim() || `pinv-cash-${inv.id}-${crypto.randomUUID()}`;
        recordedPayment = await this.recordPaymentInTx(tx, actor, {
          supplierId: dto.supplierId,
          purchaseInvoiceId: inv.id,
          amount: totalAmount,
          method: paymentMethod,
          reference: dto.paymentReference?.trim() || invoiceNumber,
          idempotencyKey: idemKey,
          cashShiftId: dto.cashShiftId,
          notes: `Immediate cash purchase payment for ${invoiceNumber}`,
        });
      }

      const refreshedInv = recordedPayment
        ? { ...inv, paidAmount: totalAmount, paymentStatus: PaymentStatus.PAID }
        : inv;

      return { invoice: refreshedInv, payment: recordedPayment };
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PURCHASE_INVOICE_CREATED',
      entityType: 'PurchaseInvoice',
      entityId: invoice.id,
      afterData: {
        invoiceNumber,
        totalAmount,
        supplierId: dto.supplierId,
        paymentConfirmed: Boolean(payment),
        paymentMethod: payment?.method ?? null,
      },
      ipAddress,
    });

    if (payment) {
      await this.auditService.log({
        storeId: actor.storeId,
        userId: actor.id,
        action: 'SUPPLIER_PAYMENT_CREATED',
        entityType: 'SupplierPayment',
        entityId: payment.id,
        afterData: {
          supplierId: dto.supplierId,
          purchaseInvoiceId: invoice.id,
          amount: Number(payment.amount),
          method: payment.method,
        },
        ipAddress,
      });
    }

    return {
      ...invoice,
      payment,
      outstandingAmount: roundMoney(totalAmount - Number(invoice.paidAmount)),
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

  private async recordPaymentInTx(
    tx: any,
    actor: AuthenticatedUser,
    params: {
      supplierId: string;
      purchaseInvoiceId?: string;
      amount: number;
      method: string;
      reference?: string;
      idempotencyKey: string;
      cashShiftId?: string;
      paidAt?: string;
      notes?: string;
    }
  ) {
    const existingIdem = await tx.supplierPayment.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existingIdem) {
      throw new ConflictException('Duplicate supplier payment idempotencyKey');
    }

    const supplier = await tx.supplier.findUnique({ where: { id: params.supplierId } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    const amount = roundMoney(params.amount);
    const normalizedMethod = params.method.trim().toUpperCase();
    const isCash = normalizedMethod === 'CASH';

    if (params.purchaseInvoiceId) {
      const inv = await tx.purchaseInvoice.findFirst({
        where: {
          id: params.purchaseInvoiceId,
          supplierId: params.supplierId,
          storeId: actor.storeId,
        },
      });
      if (!inv) throw new NotFoundException('Purchase invoice not found for this store/supplier');

      const priorInvoiceReturns = tx.purchaseReturn?.findMany
        ? await tx.purchaseReturn.findMany({
            where: { purchaseInvoiceId: inv.id },
            select: { totalCredit: true },
          })
        : [];
      const totalReturned = roundMoney(
        priorInvoiceReturns.reduce((s: number, r: any) => s + Number(r.totalCredit ?? 0), 0)
      );
      const effectiveInvoiceDue = roundMoney(Math.max(0, Number(inv.totalAmount) - totalReturned));
      const remaining = roundMoney(Math.max(0, effectiveInvoiceDue - Number(inv.paidAmount)));
      if (amount > remaining) {
        throw new BadRequestException(
          `Payment (${amount}) exceeds invoice outstanding amount (${remaining})`
        );
      }

      const nextPaid = roundMoney(Number(inv.paidAmount) + amount);
      const nextStatus =
        nextPaid >= effectiveInvoiceDue
          ? PaymentStatus.PAID
          : PaymentStatus.PARTIAL;

      await tx.purchaseInvoice.update({
        where: { id: inv.id },
        data: { paidAmount: nextPaid, paymentStatus: nextStatus },
      });
    }

    let activeShiftId: string | null = null;
    if (isCash) {
      const shift = params.cashShiftId
        ? await tx.cashShift?.findFirst?.({
            where: { id: params.cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
          })
        : await tx.cashShift?.findFirst?.({
            where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
            orderBy: { openedAt: 'desc' },
          });

      if (params.cashShiftId && !shift) {
        throw new BadRequestException('Invalid or closed cash shift for this store');
      }
      activeShiftId = shift?.id ?? null;
    }

    const resolvedReference =
      params.reference?.trim() ||
      `SPAY-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const paidAtDate = params.paidAt ? new Date(params.paidAt) : new Date();

    const createdPayment = await tx.supplierPayment.create({
      data: {
        storeId: actor.storeId,
        supplierId: params.supplierId,
        purchaseInvoiceId: params.purchaseInvoiceId,
        amount,
        method: normalizedMethod,
        reference: resolvedReference,
        idempotencyKey: params.idempotencyKey,
        notes: params.notes?.trim(),
        paidAt: paidAtDate,
      },
      include: { supplier: true, purchaseInvoice: true },
    });

    await tx.supplier.update({
      where: { id: params.supplierId },
      data: { balance: roundMoney(Number(supplier.balance) - amount) },
    });

    let cashMoveId: string | null = null;
    if (isCash && activeShiftId && tx.cashMovement?.create) {
      const cm = await tx.cashMovement.create({
        data: {
          cashShiftId: activeShiftId,
          performedById: actor.id,
          type: CashMovementType.CASH_OUT,
          amount,
          reason: `Supplier payment (${supplier.name}) - ${resolvedReference}`,
          referenceId: createdPayment.id,
        },
      });
      cashMoveId = cm?.id ?? null;
    }

    // Record a FinancialMovement for every cash or bank supplier payment so payment movements are never silently skipped even without an open shift
    if (tx.financialMovement?.create) {
      await tx.financialMovement.create({
        data: {
          storeId: actor.storeId,
          channel: isCash ? FinancialChannel.CASH : FinancialChannel.BANK,
          direction: MovementDirection.OUT,
          amount,
          sourceType: 'SUPPLIER_PAYMENT',
          sourceId: createdPayment.id,
          referenceKey: `SUPPLIER_PAY:${createdPayment.id}`,
          cashMovementId: cashMoveId,
          performedById: actor.id,
          occurredAt: paidAtDate,
          notes:
            params.notes?.trim() ||
            `Supplier payment (${supplier.name}) - ${resolvedReference}`,
        },
      });
    }

    return createdPayment;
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

    const payment = await this.prisma.$transaction((tx) =>
      this.recordPaymentInTx(tx, actor, {
        supplierId: dto.supplierId,
        purchaseInvoiceId: dto.purchaseInvoiceId,
        amount: dto.amount,
        method: dto.method,
        reference: dto.reference,
        idempotencyKey: dto.idempotencyKey,
        cashShiftId: dto.cashShiftId,
        paidAt: dto.paidAt,
        notes: dto.notes,
      })
    );

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SUPPLIER_PAYMENT_CREATED',
      entityType: 'SupplierPayment',
      entityId: payment.id,
      afterData: {
        supplierId: dto.supplierId,
        amount: Number(payment.amount),
        method: payment.method,
        reference: payment.reference,
      },
      ipAddress,
    });

    return payment;
  }

  async updatePayment(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateSupplierPaymentDto,
    ipAddress?: string
  ) {
    const { before, updated } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.supplierPayment.findFirst({
        where: { id, storeId: actor.storeId },
      });
      if (!existing) {
        throw new NotFoundException('Supplier payment not found for this store');
      }

      const supplier = await tx.supplier.findUnique({ where: { id: existing.supplierId } });
      if (!supplier) {
        throw new NotFoundException('Supplier not found');
      }

      const oldAmount = roundMoney(Number(existing.amount));
      const newAmount = dto.amount !== undefined ? roundMoney(dto.amount) : oldAmount;
      const amountDelta = roundMoney(newAmount - oldAmount);

      const oldMethod = existing.method.trim().toUpperCase();
      const newMethod = dto.method ? dto.method.trim().toUpperCase() : oldMethod;
      const oldIsCash = oldMethod === 'CASH';
      const newIsCash = newMethod === 'CASH';

      const newReference =
        dto.reference !== undefined
          ? dto.reference.trim() || existing.reference
          : existing.reference;
      const newNotes =
        dto.notes !== undefined ? dto.notes.trim() || null : existing.notes;
      const newPaidAt = dto.paidAt ? new Date(dto.paidAt) : existing.paidAt;

      if (existing.purchaseInvoiceId && amountDelta !== 0) {
        const inv = await tx.purchaseInvoice.findFirst({
          where: {
            id: existing.purchaseInvoiceId,
            supplierId: existing.supplierId,
            storeId: actor.storeId,
          },
        });
        if (inv) {
          const nextPaid = roundMoney(Number(inv.paidAmount) + amountDelta);
          const invTotal = roundMoney(Number(inv.totalAmount));
          if (nextPaid < 0 || nextPaid > invTotal) {
            throw new BadRequestException(
              `Updated payment (${newAmount}) results in invalid invoice paid amount (${nextPaid} / ${invTotal})`
            );
          }
          const nextStatus =
            nextPaid <= 0
              ? PaymentStatus.UNPAID
              : nextPaid >= invTotal
              ? PaymentStatus.PAID
              : PaymentStatus.PARTIAL;
          await tx.purchaseInvoice.update({
            where: { id: inv.id },
            data: { paidAmount: nextPaid, paymentStatus: nextStatus },
          });
        }
      }

      if (amountDelta !== 0) {
        await tx.supplier.update({
          where: { id: supplier.id },
          data: { balance: roundMoney(Number(supplier.balance) - amountDelta) },
        });
      }

      const savedPayment = await tx.supplierPayment.update({
        where: { id: existing.id },
        data: {
          amount: newAmount,
          method: newMethod,
          reference: newReference,
          notes: newNotes,
          paidAt: newPaidAt,
        },
        include: { supplier: true, purchaseInvoice: true },
      });

      const fm = tx.financialMovement?.findFirst
        ? await tx.financialMovement.findFirst({
            where: { storeId: actor.storeId, referenceKey: `SUPPLIER_PAY:${existing.id}` },
          })
        : null;

      let nextCashMoveId: string | null = fm?.cashMovementId ?? null;
      const moveReason = `Supplier payment (${supplier.name})${newReference ? ` - ${newReference}` : ''}`;

      if (oldIsCash && newIsCash) {
        if (nextCashMoveId && tx.cashMovement?.update) {
          await tx.cashMovement.update({
            where: { id: nextCashMoveId },
            data: { amount: newAmount, reason: moveReason },
          });
        }
      } else if (oldIsCash && !newIsCash) {
        if (nextCashMoveId && tx.cashMovement?.delete) {
          await tx.cashMovement.delete({ where: { id: nextCashMoveId } });
        }
        nextCashMoveId = null;
      } else if (!oldIsCash && newIsCash) {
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
          const cm = await tx.cashMovement.create({
            data: {
              cashShiftId: shift.id,
              performedById: actor.id,
              type: CashMovementType.CASH_OUT,
              amount: newAmount,
              reason: moveReason,
              referenceId: existing.id,
            },
          });
          nextCashMoveId = cm?.id ?? null;
        }
      }

      if (fm && tx.financialMovement?.update) {
        await tx.financialMovement.update({
          where: { id: fm.id },
          data: {
            channel: newIsCash ? FinancialChannel.CASH : FinancialChannel.BANK,
            amount: newAmount,
            cashMovementId: nextCashMoveId,
            occurredAt: newPaidAt,
            notes: newNotes || moveReason,
          },
        });
      }

      return {
        before: {
          amount: oldAmount,
          method: oldMethod,
          reference: existing.reference,
          paidAt: existing.paidAt,
          notes: existing.notes,
        },
        updated: savedPayment,
      };
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SUPPLIER_PAYMENT_UPDATED',
      entityType: 'SupplierPayment',
      entityId: updated.id,
      beforeData: before,
      afterData: {
        supplierId: updated.supplierId,
        amount: Number(updated.amount),
        method: updated.method,
        reference: updated.reference,
        paidAt: updated.paidAt,
        notes: updated.notes,
      },
      ipAddress,
    });

    return updated;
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

      // Reconcile linked PurchaseInvoice paymentStatus after return credit
      const allReturnsCredit = roundMoney(
        priorReturns.reduce((s, pr) => s + Number(pr.totalCredit ?? 0), 0) + totalCredit
      );
      const effectiveDue = roundMoney(Math.max(0, Number(invoice.totalAmount) - allReturnsCredit));
      const invPaid = roundMoney(Number(invoice.paidAmount));
      const nextInvStatus =
        effectiveDue <= 0 || invPaid >= effectiveDue
          ? PaymentStatus.PAID
          : invPaid > 0
          ? PaymentStatus.PARTIAL
          : PaymentStatus.UNPAID;
      if (nextInvStatus !== invoice.paymentStatus && tx.purchaseInvoice?.update) {
        await tx.purchaseInvoice.update({
          where: { id: invoice.id },
          data: { paymentStatus: nextInvStatus },
        });
      }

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

  async removeInvoice(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const isOwnerOrSuperAdmin =
      actor.roles.includes('OWNER') || actor.roles.includes('SUPER_ADMIN');
    if (!isOwnerOrSuperAdmin) {
      throw new ForbiddenException('Only owners or super admins can delete purchase invoices');
    }

    const invoice = await this.prisma.purchaseInvoice.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!invoice) throw new NotFoundException('Purchase invoice not found');

    const stats = { deletedPayments: 0, deletedReturns: 0 };

    const executeDelete = async (tx: any) => {
      const payments: Array<{ id: string; amount: any }> = tx.supplierPayment?.findMany
        ? await tx.supplierPayment.findMany({
            where: { purchaseInvoiceId: id },
            select: { id: true, amount: true },
          })
        : [];
      const paymentIds = payments.map((p) => p.id);
      stats.deletedPayments = paymentIds.length;

      const returns: Array<{ id: string; totalCredit: any }> = tx.purchaseReturn?.findMany
        ? await tx.purchaseReturn.findMany({
            where: { purchaseInvoiceId: id },
            select: { id: true, totalCredit: true },
          })
        : [];
      const returnIds = returns.map((r) => r.id);
      stats.deletedReturns = returnIds.length;

      if (paymentIds.length > 0) {
        let cashMovementIds: string[] = [];
        if (tx.financialMovement?.findMany) {
          const fms: Array<{ cashMovementId: string | null }> =
            await tx.financialMovement.findMany({
              where: {
                sourceType: 'SUPPLIER_PAYMENT',
                sourceId: { in: paymentIds },
              },
              select: { cashMovementId: true },
            });
          cashMovementIds = fms
            .map((fm) => fm.cashMovementId)
            .filter((cmId): cmId is string => Boolean(cmId));
        }

        if (tx.financialMovement?.deleteMany) {
          await tx.financialMovement.deleteMany({
            where: {
              sourceType: 'SUPPLIER_PAYMENT',
              sourceId: { in: paymentIds },
            },
          });
        }

        if (tx.cashMovement?.deleteMany) {
          const cashOr: any[] = [{ referenceId: { in: paymentIds } }];
          if (cashMovementIds.length > 0) {
            cashOr.push({ id: { in: cashMovementIds } });
          }
          await tx.cashMovement.deleteMany({ where: { OR: cashOr } });
        }

        if (tx.supplierPayment?.deleteMany) {
          await tx.supplierPayment.deleteMany({
            where: { id: { in: paymentIds } },
          });
        }
      }

      if (returnIds.length > 0 && tx.purchaseReturn?.deleteMany) {
        await tx.purchaseReturn.deleteMany({ where: { id: { in: returnIds } } });
      }

      await tx.purchaseInvoice.delete({ where: { id } });

      // Reconcile supplier payable balance
      const sumPaid = payments.reduce((s, p) => s + Number(p.amount ?? 0), 0);
      const sumReturned = returns.reduce((s, r) => s + Number(r.totalCredit ?? 0), 0);
      const balanceDelta = roundMoney(-Number(invoice.totalAmount) + sumPaid + sumReturned);

      if (balanceDelta !== 0 && tx.supplier?.findUnique && tx.supplier?.update) {
        const supplier = await tx.supplier.findUnique({ where: { id: invoice.supplierId } });
        if (supplier) {
          await tx.supplier.update({
            where: { id: invoice.supplierId },
            data: { balance: roundMoney(Number(supplier.balance) + balanceDelta) },
          });
        }
      }
    };

    if (typeof this.prisma.$transaction === 'function') {
      await this.prisma.$transaction(async (tx) => executeDelete(tx));
    } else {
      await executeDelete(this.prisma);
    }

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PURCHASE_INVOICE_DELETED',
      entityType: 'PurchaseInvoice',
      entityId: id,
      beforeData: {
        invoiceNumber: invoice.invoiceNumber,
        supplierId: invoice.supplierId,
        totalAmount: Number(invoice.totalAmount),
        paidAmount: Number(invoice.paidAmount),
        ...stats,
      },
      ipAddress,
    });

    return { deleted: true, id };
  }
}

