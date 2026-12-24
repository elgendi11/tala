import {
  BadRequestException,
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
  PurchaseOrderStatus,
  PurchasePaymentType,
  ShiftStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { buildPhoneSearchTerms, toAsciiDigits } from '../customers/phone.util';
import { calculateMovingWeightedAverageCost } from '../inventory/inventory.service';
import {
  CreatePurchaseOrderDto,
  ListPurchasesQueryDto,
  PurchaseOrderItemDto,
  UpdatePurchaseOrderDto,
} from './dto/purchasing.dto';

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function roundCost(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

function computeOrderTotals(
  items: PurchaseOrderItemDto[],
  discountTotal: number,
  additionalCharges: number
) {
  let subtotal = 0;
  for (const item of items) {
    const hasVariant = Boolean(item.variantId);
    const hasManualName = Boolean(item.customItemName?.trim());
    if (!hasVariant && !hasManualName) {
      throw new BadRequestException(
        'Each purchase order item must select a product or enter a manual item name'
      );
    }
    if (item.lineTotal === undefined && item.unitCost === undefined) {
      throw new BadRequestException(
        'Each purchase order item must specify either lineTotal or unitCost'
      );
    }
    const lineGross =
      item.lineTotal !== undefined
        ? roundMoney(item.lineTotal)
        : item.orderedQty * (item.unitCost ?? 0);
    const lineNet = Math.max(0, lineGross - (item.discountAmount ?? 0));
    subtotal = roundMoney(subtotal + lineNet);
  }
  const netSubtotal = Math.max(0, roundMoney(subtotal - discountTotal));
  const totalCost = roundMoney(netSubtotal + additionalCharges);

  const totalUnits = items.reduce((s, i) => s + i.orderedQty, 0);
  const itemsWithLanded = items.map((item) => {
    const lineGross =
      item.lineTotal !== undefined
        ? roundMoney(item.lineTotal)
        : item.orderedQty * (item.unitCost ?? 0);
    const lineNet = Math.max(0, lineGross - (item.discountAmount ?? 0));
    const baseUnit =
      item.orderedQty > 0 ? roundCost(lineNet / item.orderedQty) : roundCost(lineNet);
    const shareRatio = subtotal > 0 ? lineNet / subtotal : 1 / items.length;
    const allocatedExtra = roundMoney((additionalCharges - discountTotal) * shareRatio);
    const landedUnitCost =
      totalUnits > 0 ? roundCost(Math.max(0, baseUnit + allocatedExtra / item.orderedQty)) : baseUnit;

    return {
      variantId: item.variantId ?? null,
      customItemName: item.customItemName?.trim() || null,
      orderedQty: item.orderedQty,
      unitCost:
        item.lineTotal !== undefined
          ? item.orderedQty > 0
            ? roundCost(lineGross / item.orderedQty)
            : roundCost(lineGross)
          : roundCost(item.unitCost ?? 0),
      discountAmount: roundMoney(item.discountAmount ?? 0),
      landedUnitCost,
    };
  });

  return { subtotal, totalCost, itemsWithLanded };
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  async findAll(actor: AuthenticatedUser, query: ListPurchasesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();
    const phoneTerms = search ? buildPhoneSearchTerms(search) : [];
    const asciiSearch = search ? toAsciiDigits(search) : '';

    const where = {
      storeId: actor.storeId,
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { poNumber: { contains: search, mode: 'insensitive' as const } },
              ...(asciiSearch && asciiSearch !== search
                ? [{ poNumber: { contains: asciiSearch, mode: 'insensitive' as const } }]
                : []),
              { supplier: { name: { contains: search, mode: 'insensitive' as const } } },
              { supplier: { nameAr: { contains: search } } },
              ...phoneTerms.map((term) => ({ supplier: { phone: { contains: term } } })),
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          supplier: true,
          items: { include: { variant: { include: { product: true } } } },
        },
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
      include: {
        supplier: true,
        items: { include: { variant: { include: { product: true } } } },
        goodsReceipts: { include: { items: true } },
        purchaseInvoices: true,
      },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    return po;
  }

  async create(actor: AuthenticatedUser, dto: CreatePurchaseOrderDto, ipAddress?: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier || supplier.isArchived) {
      throw new BadRequestException('Invalid or archived supplier');
    }

    const discountTotal = roundMoney(dto.discountTotal ?? 0);
    const additionalCharges = roundMoney(dto.additionalCharges ?? 0);
    const { subtotal, totalCost, itemsWithLanded } = computeOrderTotals(
      dto.items,
      discountTotal,
      additionalCharges
    );

    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;
    const paymentType = dto.paymentType ?? PurchasePaymentType.CREDIT;
    const paymentSource =
      paymentType === PurchasePaymentType.CASH ? (dto.paymentSource ?? null) : null;

    if (dto.directPost) {
      const resolvedDirectSource =
        paymentType === PurchasePaymentType.CASH
          ? (paymentSource ?? FinancialChannel.CASH)
          : null;
      const now = new Date();
      const result = await this.prisma.$transaction(async (tx: any) => {
        const createdPo = await tx.purchaseOrder.create({
          data: {
            storeId: actor.storeId,
            supplierId: dto.supplierId,
            poNumber,
            currency: 'EGP',
            subtotal,
            discountTotal,
            additionalCharges,
            totalCost,
            eta: dto.eta ? new Date(dto.eta) : undefined,
            notes: dto.notes?.trim(),
            paymentType,
            paymentSource: resolvedDirectSource,
            status: PurchaseOrderStatus.FULLY_RECEIVED,
            submittedAt: now,
            approvedAt: now,
            approvedById: actor.id,
            items: {
              create: itemsWithLanded.map((it) => ({
                ...it,
                receivedQty: it.orderedQty,
              })),
            },
          },
          include: { supplier: true, items: true },
        });

        // 1. Auto-post Goods Receipt & update inventory for catalog variants
        const receiptNumber = `GRN-${now.getFullYear()}-${crypto.randomInt(100000, 999999)}`;
        const receiptItemsToCreate: any[] = [];
        for (const poItem of createdPo.items ?? []) {
          const landedUnitCost =
            Number(poItem.landedUnitCost) > 0
              ? Number(poItem.landedUnitCost)
              : Number(poItem.unitCost);

          receiptItemsToCreate.push({
            purchaseOrderItemId: poItem.id,
            variantId: poItem.variantId ?? null,
            receivedQty: poItem.orderedQty,
            acceptedQty: poItem.orderedQty,
            damagedQty: 0,
            rejectedQty: 0,
            unitCost: Number(poItem.unitCost),
            landedUnitCost,
          });

          if (poItem.variantId && poItem.orderedQty > 0 && tx.inventoryBalance) {
            if (typeof tx.$queryRaw === 'function') {
              await tx.$queryRaw`
                SELECT "id" FROM "inventory_balances"
                WHERE "storeId" = ${actor.storeId}::uuid AND "variantId" = ${poItem.variantId}::uuid
                FOR UPDATE
              `;
            }

            let balance = await tx.inventoryBalance.findUnique({
              where: {
                storeId_variantId: { storeId: actor.storeId, variantId: poItem.variantId },
              },
            });

            if (!balance) {
              balance = await tx.inventoryBalance.create({
                data: {
                  storeId: actor.storeId,
                  variantId: poItem.variantId,
                  quantity: 0,
                  averageCost: landedUnitCost,
                },
              });
            }

            const prevQty = balance.quantity;
            const nextQty = prevQty + poItem.orderedQty;
            const nextAvgCost = calculateMovingWeightedAverageCost(
              prevQty,
              Number(balance.averageCost),
              poItem.orderedQty,
              landedUnitCost
            );

            await tx.inventoryBalance.update({
              where: { id: balance.id },
              data: { quantity: nextQty, averageCost: nextAvgCost },
            });

            if (tx.inventoryMovement?.create) {
              await tx.inventoryMovement.create({
                data: {
                  storeId: actor.storeId,
                  variantId: poItem.variantId,
                  responsibleUserId: actor.id,
                  type: InventoryMovementType.PURCHASE_RECEIPT,
                  quantityDelta: poItem.orderedQty,
                  unitCost: landedUnitCost,
                  previousBalance: prevQty,
                  newBalance: nextQty,
                  balanceAfter: nextQty,
                  referenceType: 'GOODS_RECEIPT',
                  notes: `${receiptNumber} (${poNumber})`,
                },
              });
            }
          }
        }

        const goodsReceipt = tx.goodsReceipt?.create
          ? await tx.goodsReceipt.create({
              data: {
                storeId: actor.storeId,
                purchaseOrderId: createdPo.id,
                receivedById: actor.id,
                receiptNumber,
                freightCost: 0,
                additionalCost: 0,
                receivedAt: now,
                items: { create: receiptItemsToCreate },
              },
              include: { items: true },
            })
          : null;

        // 2. Auto-post Purchase Invoice
        const invoiceNumber = `SINV-${poNumber.replace(/^PO-/, '')}`;
        const isCashPurchase = paymentType === PurchasePaymentType.CASH;
        const invoice = await tx.purchaseInvoice.create({
          data: {
            storeId: actor.storeId,
            supplierId: dto.supplierId,
            purchaseOrderId: createdPo.id,
            goodsReceiptId: goodsReceipt?.id ?? null,
            invoiceNumber,
            invoiceDate: now,
            subtotal,
            discountTotal,
            taxTotal: 0,
            totalAmount: totalCost,
            paidAmount: isCashPurchase ? totalCost : 0,
            paymentStatus: isCashPurchase ? PaymentStatus.PAID : PaymentStatus.UNPAID,
          },
        });

        let payment: any = null;
        if (isCashPurchase && totalCost > 0) {
          const isPhysicalCash = resolvedDirectSource === FinancialChannel.CASH;
          const paymentMethod = isPhysicalCash ? 'CASH' : 'BANK_TRANSFER';
          let activeShiftId: string | null = null;
          if (isPhysicalCash && tx.cashShift?.findFirst) {
            const shift = await tx.cashShift.findFirst({
              where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
              orderBy: { openedAt: 'desc' },
            });
            activeShiftId = shift?.id ?? null;
          }

          payment = await tx.supplierPayment.create({
            data: {
              storeId: actor.storeId,
              supplierId: dto.supplierId,
              purchaseInvoiceId: invoice.id,
              amount: totalCost,
              method: paymentMethod,
              reference: invoiceNumber,
              idempotencyKey: `po-direct-cash-${createdPo.id}`,
              notes: `Direct cash purchase (${poNumber})`,
              paidAt: now,
            },
          });

          let cashMoveId: string | null = null;
          if (isPhysicalCash && activeShiftId && tx.cashMovement?.create) {
            const cm = await tx.cashMovement.create({
              data: {
                cashShiftId: activeShiftId,
                performedById: actor.id,
                type: CashMovementType.CASH_OUT,
                amount: totalCost,
                reason: `Supplier payment (${supplier.name}) - ${invoiceNumber}`,
                referenceId: payment.id,
              },
            });
            cashMoveId = cm?.id ?? null;
          }

          if (tx.financialMovement?.create) {
            await tx.financialMovement.create({
              data: {
                storeId: actor.storeId,
                channel: isPhysicalCash ? FinancialChannel.CASH : FinancialChannel.BANK,
                direction: MovementDirection.OUT,
                amount: totalCost,
                sourceType: 'SUPPLIER_PAYMENT',
                sourceId: payment.id,
                referenceKey: `SUPPLIER_PAY:${payment.id}`,
                cashMovementId: cashMoveId,
                performedById: actor.id,
                occurredAt: now,
                notes: `Direct cash purchase (${supplier.name}) - ${poNumber}`,
              },
            });
          }
        } else if (!isCashPurchase && totalCost > 0) {
          // CREDIT purchase: immediately increase supplier payable balance using fresh in-tx read
          const freshSupplier = tx.supplier?.findUnique
            ? await tx.supplier.findUnique({ where: { id: dto.supplierId } })
            : supplier;
          await tx.supplier.update({
            where: { id: dto.supplierId },
            data: { balance: roundMoney(Number((freshSupplier ?? supplier).balance) + totalCost) },
          });
        }

        return { createdPo, goodsReceipt, invoice, payment };
      });

      await this.auditService.log({
        storeId: actor.storeId,
        userId: actor.id,
        action: 'PO_CREATED',
        entityType: 'PurchaseOrder',
        entityId: result.createdPo.id,
        afterData: {
          poNumber: result.createdPo.poNumber,
          totalCost,
          status: result.createdPo.status,
          paymentType,
          paymentSource: resolvedDirectSource,
          directPost: true,
          invoiceId: result.invoice?.id,
          paymentId: result.payment?.id ?? null,
        },
        ipAddress,
      });

      return {
        ...result.createdPo,
        paymentType: result.createdPo.paymentType ?? paymentType,
        paymentSource: result.createdPo.paymentSource ?? resolvedDirectSource,
        invoice: result.invoice,
        payment: result.payment,
      };
    }

    const created = await this.prisma.purchaseOrder.create({
      data: {
        storeId: actor.storeId,
        supplierId: dto.supplierId,
        poNumber,
        currency: 'EGP',
        subtotal,
        discountTotal,
        additionalCharges,
        totalCost,
        eta: dto.eta ? new Date(dto.eta) : undefined,
        notes: dto.notes?.trim(),
        paymentType,
        paymentSource,
        status: PurchaseOrderStatus.DRAFT,
        items: { create: itemsWithLanded },
      },
      include: { supplier: true, items: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_CREATED',
      entityType: 'PurchaseOrder',
      entityId: created.id,
      afterData: {
        poNumber: created.poNumber,
        totalCost,
        status: created.status,
        paymentType: created.paymentType ?? paymentType,
        paymentSource: created.paymentSource ?? paymentSource,
      },
      ipAddress,
    });

    return {
      ...created,
      paymentType: created.paymentType ?? paymentType,
      paymentSource: created.paymentSource ?? paymentSource,
    };
  }

  async updateDraft(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdatePurchaseOrderDto,
    ipAddress?: string
  ) {
    const existing = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
      include: { items: true },
    });
    if (!existing) throw new NotFoundException('Purchase order not found');

    if (existing.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException('Only DRAFT purchase orders can be edited directly');
    }

    if (dto.supplierId && dto.supplierId !== existing.supplierId) {
      const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
      if (!supplier || supplier.isArchived) {
        throw new BadRequestException('Invalid or archived supplier');
      }
    }

    const nextPaymentType =
      dto.paymentType ?? existing.paymentType ?? PurchasePaymentType.CREDIT;
    const nextPaymentSource: FinancialChannel | null =
      nextPaymentType === PurchasePaymentType.CASH
        ? dto.paymentSource !== undefined
          ? dto.paymentSource
          : (existing.paymentSource ?? null)
        : null;

    const itemsInput: PurchaseOrderItemDto[] =
      dto.items ??
      existing.items.map((i) => ({
        variantId: i.variantId ?? undefined,
        customItemName: i.customItemName ?? undefined,
        orderedQty: i.orderedQty,
        unitCost: Number(i.unitCost),
        discountAmount: Number(i.discountAmount),
      }));

    const discountTotal = roundMoney(dto.discountTotal ?? Number(existing.discountTotal));
    const additionalCharges = roundMoney(
      dto.additionalCharges ?? Number(existing.additionalCharges)
    );
    const { subtotal, totalCost, itemsWithLanded } = computeOrderTotals(
      itemsInput,
      discountTotal,
      additionalCharges
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
      }

      return tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId ? { supplierId: dto.supplierId } : {}),
          ...(dto.eta !== undefined ? { eta: dto.eta ? new Date(dto.eta) : null } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          paymentType: nextPaymentType,
          paymentSource: nextPaymentSource,
          subtotal,
          discountTotal,
          additionalCharges,
          totalCost,
          ...(dto.items ? { items: { create: itemsWithLanded } } : {}),
        },
        include: { supplier: true, items: true },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_UPDATED',
      entityType: 'PurchaseOrder',
      entityId: id,
      afterData: {
        totalCost,
        paymentType: nextPaymentType,
        paymentSource: nextPaymentSource,
      },
      ipAddress,
    });

    return {
      ...updated,
      paymentType: updated.paymentType ?? nextPaymentType,
      paymentSource: updated.paymentSource ?? nextPaymentSource,
    };
  }

  async submitForApproval(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    if (po.status !== PurchaseOrderStatus.DRAFT) {
      throw new BadRequestException('Only DRAFT purchase orders can be submitted for approval');
    }

    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: PurchaseOrderStatus.PENDING_APPROVAL, submittedAt: new Date() },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_SUBMITTED',
      entityType: 'PurchaseOrder',
      entityId: id,
      ipAddress,
    });

    return updated;
  }

  async approve(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!po) throw new NotFoundException('Purchase order not found');

    if (
      po.status !== PurchaseOrderStatus.DRAFT &&
      po.status !== PurchaseOrderStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException('Purchase order cannot be approved in its current status');
    }

    const approved = await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.APPROVED,
        approvedAt: new Date(),
        approvedById: actor.id,
      },
      include: { supplier: true, items: true },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_APPROVED',
      entityType: 'PurchaseOrder',
      entityId: id,
      beforeData: { status: po.status },
      afterData: { status: approved.status, approvedById: actor.id },
      ipAddress,
    });

    return approved;
  }

  async cancel(actor: AuthenticatedUser, id: string, reason?: string, ipAddress?: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!po) throw new NotFoundException('Purchase order not found');

    if (
      po.status === PurchaseOrderStatus.PARTIALLY_RECEIVED ||
      po.status === PurchaseOrderStatus.FULLY_RECEIVED
    ) {
      throw new BadRequestException('Cannot cancel a purchase order that has received goods');
    }

    const cancelled = await this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: PurchaseOrderStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: reason?.trim(),
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PO_CANCELLED',
      entityType: 'PurchaseOrder',
      entityId: id,
      afterData: { reason },
      ipAddress,
    });

    return cancelled;
  }

  async remove(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const isOwnerOrSuperAdmin =
      actor.roles.includes('OWNER') || actor.roles.includes('SUPER_ADMIN');
    const canCancel =
      actor.permissions.includes('purchases.cancel') ||
      actor.permissions.includes('purchases:cancel');

    if (!isOwnerOrSuperAdmin && !canCancel) {
      throw new ForbiddenException('Missing required permission');
    }

    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, storeId: actor.storeId },
      include: {
        goodsReceipts: true,
        purchaseInvoices: true,
      },
    });
    if (!po) throw new NotFoundException('Purchase order not found');

    const linkedReceiptsCount = (po as any).goodsReceipts?.length ?? 0;
    const linkedInvoicesCount = (po as any).purchaseInvoices?.length ?? 0;

    if (!isOwnerOrSuperAdmin) {
      if (
        (po.status !== PurchaseOrderStatus.DRAFT &&
          po.status !== PurchaseOrderStatus.CANCELLED) ||
        linkedReceiptsCount > 0 ||
        linkedInvoicesCount > 0
      ) {
        throw new BadRequestException(
          'Only owners can delete active, received, or invoiced purchase orders'
        );
      }
    }

    const stats = {
      deletedInvoices: 0,
      deletedPayments: 0,
      deletedReturns: 0,
      deletedReceipts: linkedReceiptsCount,
    };

    const executeDelete = async (tx: any) => {
      const invoices: Array<{ id: string; totalAmount: any }> = tx.purchaseInvoice?.findMany
        ? await tx.purchaseInvoice.findMany({
            where: { purchaseOrderId: id },
            select: { id: true, totalAmount: true },
          })
        : [];
      const invoiceIds = invoices.map((inv) => inv.id);
      stats.deletedInvoices = invoiceIds.length;

      const payments: Array<{ id: string; amount: any }> =
        invoiceIds.length > 0 && tx.supplierPayment?.findMany
          ? await tx.supplierPayment.findMany({
              where: { purchaseInvoiceId: { in: invoiceIds } },
              select: { id: true, amount: true },
            })
          : [];
      const paymentIds = payments.map((p) => p.id);
      stats.deletedPayments = paymentIds.length;

      const returnsByPo: Array<{ id: string; totalCredit: any }> = tx.purchaseReturn?.findMany
        ? await tx.purchaseReturn.findMany({
            where: { purchaseOrderId: id },
            select: { id: true, totalCredit: true },
          })
        : [];
      const returnsByInv: Array<{ id: string; totalCredit: any }> =
        invoiceIds.length > 0 && tx.purchaseReturn?.findMany
          ? await tx.purchaseReturn.findMany({
              where: { purchaseInvoiceId: { in: invoiceIds } },
              select: { id: true, totalCredit: true },
            })
          : [];
      const uniqueReturnsMap = new Map<string, { id: string; totalCredit: any }>();
      for (const r of [...returnsByPo, ...returnsByInv]) {
        uniqueReturnsMap.set(r.id, r);
      }
      const uniqueReturns = Array.from(uniqueReturnsMap.values());
      const returnIds = uniqueReturns.map((r) => r.id);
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

      // Reverse inventory balances for any goods receipts (net of already-deleted returns) before removing receipts
      if (tx.goodsReceipt?.findMany && tx.inventoryBalance?.findUnique && tx.inventoryBalance?.update) {
        const receiptsWithItems: Array<{
          items?: Array<{
            variantId: string | null;
            acceptedQty: number;
            damagedQty: number;
            landedUnitCost: any;
          }>;
        }> = await tx.goodsReceipt.findMany({
          where: { purchaseOrderId: id },
          include: { items: true },
        });

        const returnedByVariant = new Map<string, { resalable: number; damaged: number }>();
        if (returnIds.length > 0 && tx.purchaseReturn?.findMany) {
          const returnsWithItems: Array<{
            items?: Array<{ variantId: string; quantity: number; condition: string }>;
          }> = await tx.purchaseReturn.findMany({
            where: { id: { in: returnIds } },
            include: { items: true },
          });
          for (const ret of returnsWithItems) {
            for (const ri of ret.items ?? []) {
              const cur = returnedByVariant.get(ri.variantId) ?? { resalable: 0, damaged: 0 };
              if (ri.condition === 'DAMAGED') cur.damaged += ri.quantity;
              else cur.resalable += ri.quantity;
              returnedByVariant.set(ri.variantId, cur);
            }
          }
        }

        const netReceivedByVariant = new Map<
          string,
          { accepted: number; damaged: number; unitCost: number }
        >();
        for (const rec of receiptsWithItems) {
          for (const item of rec.items ?? []) {
            if (!item.variantId) continue;
            const cur = netReceivedByVariant.get(item.variantId) ?? {
              accepted: 0,
              damaged: 0,
              unitCost: Number(item.landedUnitCost ?? 0),
            };
            cur.accepted += item.acceptedQty ?? 0;
            cur.damaged += item.damagedQty ?? 0;
            netReceivedByVariant.set(item.variantId, cur);
          }
        }

        for (const [variantId, recQty] of netReceivedByVariant.entries()) {
          const retQty = returnedByVariant.get(variantId) ?? { resalable: 0, damaged: 0 };
          const netAcceptedToReverse = Math.max(0, recQty.accepted - retQty.resalable);
          const netDamagedToReverse = Math.max(0, recQty.damaged - retQty.damaged);
          if (netAcceptedToReverse === 0 && netDamagedToReverse === 0) continue;

          const bal = await tx.inventoryBalance.findUnique({
            where: { storeId_variantId: { storeId: actor.storeId, variantId } },
          });
          if (!bal) continue;

          const prevQty = bal.quantity;
          const nextQty = Math.max(0, prevQty - netAcceptedToReverse);
          const nextDamaged = Math.max(0, (bal.damagedQty ?? 0) - netDamagedToReverse);

          await tx.inventoryBalance.update({
            where: { id: bal.id },
            data: { quantity: nextQty, damagedQty: nextDamaged },
          });

          if (netAcceptedToReverse > 0 && tx.inventoryMovement?.create) {
            await tx.inventoryMovement.create({
              data: {
                storeId: actor.storeId,
                variantId,
                responsibleUserId: actor.id,
                type: InventoryMovementType.ADJUSTMENT_OUT,
                quantityDelta: -(prevQty - nextQty),
                unitCost: recQty.unitCost,
                previousBalance: prevQty,
                newBalance: nextQty,
                balanceAfter: nextQty,
                referenceType: 'PO_DELETED',
                notes: `Stock reversal for deleted PO ${po.poNumber}`,
              },
            });
          }
        }
      }

      if (returnIds.length > 0 && tx.purchaseReturn?.deleteMany) {
        await tx.purchaseReturn.deleteMany({ where: { id: { in: returnIds } } });
      }

      if (invoiceIds.length > 0 && tx.purchaseInvoice?.deleteMany) {
        await tx.purchaseInvoice.deleteMany({ where: { id: { in: invoiceIds } } });
      }

      if (tx.goodsReceipt?.deleteMany) {
        await tx.goodsReceipt.deleteMany({ where: { purchaseOrderId: id } });
      }

      await tx.purchaseOrder.delete({ where: { id } });

      // Reconcile supplier payable balance for removed invoices, payments, and returns
      const sumInvoiced = invoices.reduce((s, inv) => s + Number(inv.totalAmount ?? 0), 0);
      const sumPaid = payments.reduce((s, p) => s + Number(p.amount ?? 0), 0);
      const sumReturned = uniqueReturns.reduce((s, r) => s + Number(r.totalCredit ?? 0), 0);
      const balanceDelta = roundMoney(-sumInvoiced + sumPaid + sumReturned);

      if (balanceDelta !== 0 && tx.supplier?.findUnique && tx.supplier?.update) {
        const supplier = await tx.supplier.findUnique({ where: { id: po.supplierId } });
        if (supplier) {
          await tx.supplier.update({
            where: { id: po.supplierId },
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
      action: 'PO_DELETED',
      entityType: 'PurchaseOrder',
      entityId: id,
      beforeData: {
        poNumber: po.poNumber,
        supplierId: po.supplierId,
        status: po.status,
        totalCost: Number(po.totalCost),
        ...stats,
      },
      ipAddress,
    });

    return { deleted: true, id };
  }
}

