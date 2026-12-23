import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { buildPhoneSearchTerms } from '../customers/phone.util';
import {
  CreateSupplierDto,
  ListSuppliersQueryDto,
  UpdateSupplierDto,
} from './dto/suppliers.dto';

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

export interface StatementLine {
  date: Date;
  type: 'OPENING_BALANCE' | 'PURCHASE_INVOICE' | 'SUPPLIER_PAYMENT' | 'PURCHASE_RETURN';
  reference: string;
  debit: number;
  credit: number;
  runningBalance: number;
  notes?: string | null;
  paymentId?: string;
  method?: string;
  purchaseInvoiceId?: string | null;
}

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  async findAll(query: ListSuppliersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const phoneTerms = search ? buildPhoneSearchTerms(search) : [];

    const where = {
      ...(query.includeArchived ? {} : { isArchived: false }),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { nameAr: { contains: search } },
              { email: { contains: search, mode: 'insensitive' as const } },
              { origin: { contains: search, mode: 'insensitive' as const } },
              ...phoneTerms.map((term) => ({ phone: { contains: term } })),
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { purchaseOrders: true, purchaseInvoices: true },
          },
        },
      }),
      this.prisma.supplier.count({ where }),
    ]);

    return { items, meta: { page, limit, total } };
  }

  async findOne(id: string) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            purchaseOrders: true,
            purchaseInvoices: true,
            payments: true,
            purchaseReturns: true,
          },
        },
      },
    });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  async create(actor: AuthenticatedUser, dto: CreateSupplierDto, ipAddress?: string) {
    const opening = roundMoney(dto.openingBalance ?? 0);
    const openingDate = dto.openingBalanceDate ? new Date(dto.openingBalanceDate) : new Date();
    const created = await this.prisma.supplier.create({
      data: {
        name: dto.name.trim(),
        nameAr: dto.nameAr.trim(),
        contactName: dto.contactName?.trim(),
        origin: dto.origin?.trim(),
        phone: dto.phone?.trim(),
        email: dto.email?.trim().toLowerCase(),
        address: dto.address?.trim(),
        taxNumber: dto.taxNumber?.trim(),
        notes: dto.notes?.trim(),
        leadTimeDays: dto.leadTimeDays ?? 14,
        openingBalance: opening,
        openingBalanceDate: openingDate,
        balance: opening,
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SUPPLIER_CREATED',
      entityType: 'Supplier',
      entityId: created.id,
      afterData: {
        name: created.name,
        openingBalance: opening,
        openingBalanceDate: openingDate.toISOString(),
      },
      ipAddress,
    });

    return created;
  }

  async update(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateSupplierDto,
    ipAddress?: string
  ) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier not found');

    const hasOpeningChange = dto.openingBalance !== undefined;
    const nextOpening = hasOpeningChange
      ? roundMoney(dto.openingBalance!)
      : roundMoney(Number(existing.openingBalance));
    const openingDelta = roundMoney(nextOpening - Number(existing.openingBalance));
    const nextBalance = hasOpeningChange
      ? roundMoney(Number(existing.balance) + openingDelta)
      : undefined;

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.nameAr ? { nameAr: dto.nameAr.trim() } : {}),
        ...(dto.contactName !== undefined ? { contactName: dto.contactName?.trim() || null } : {}),
        ...(dto.origin !== undefined ? { origin: dto.origin?.trim() || null } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
        ...(dto.email !== undefined ? { email: dto.email?.trim().toLowerCase() || null } : {}),
        ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
        ...(dto.taxNumber !== undefined ? { taxNumber: dto.taxNumber?.trim() || null } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
        ...(dto.leadTimeDays !== undefined ? { leadTimeDays: dto.leadTimeDays } : {}),
        ...(hasOpeningChange ? { openingBalance: nextOpening, balance: nextBalance } : {}),
        ...(dto.openingBalanceDate !== undefined
          ? { openingBalanceDate: dto.openingBalanceDate ? new Date(dto.openingBalanceDate) : null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SUPPLIER_UPDATED',
      entityType: 'Supplier',
      entityId: id,
      beforeData: hasOpeningChange
        ? {
            openingBalance: Number(existing.openingBalance),
            balance: Number(existing.balance),
          }
        : undefined,
      afterData: {
        name: updated.name,
        isActive: updated.isActive,
        ...(hasOpeningChange
          ? { openingBalance: nextOpening, balance: nextBalance }
          : {}),
      },
      ipAddress,
    });

    return updated;
  }

  async archive(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier not found');

    const archived = await this.prisma.supplier.update({
      where: { id },
      data: { isArchived: true, isActive: false },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SUPPLIER_ARCHIVED',
      entityType: 'Supplier',
      entityId: id,
      ipAddress,
    });

    return archived;
  }

  async remove(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const isOwnerOrSuperAdmin =
      actor.roles.includes('OWNER') || actor.roles.includes('SUPER_ADMIN');
    const canEditSuppliers =
      actor.permissions.includes('suppliers.edit') ||
      actor.permissions.includes('suppliers:edit');

    if (!isOwnerOrSuperAdmin && !canEditSuppliers) {
      throw new ForbiddenException('Missing required permission');
    }

    const existing = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            purchaseOrders: true,
            purchaseInvoices: true,
            payments: true,
            purchaseReturns: true,
          },
        },
      },
    });
    if (!existing) throw new NotFoundException('Supplier not found');

    const counts = (existing as any)._count ?? {
      purchaseOrders: 0,
      purchaseInvoices: 0,
      payments: 0,
      purchaseReturns: 0,
    };
    const totalLinked =
      (counts.purchaseOrders ?? 0) +
      (counts.purchaseInvoices ?? 0) +
      (counts.payments ?? 0) +
      (counts.purchaseReturns ?? 0);

    if (totalLinked > 0 && !isOwnerOrSuperAdmin) {
      throw new BadRequestException(
        'Cannot delete a supplier with recorded purchase orders, invoices, payments, or returns; archive instead'
      );
    }

    const executeDelete = async (tx: any) => {
      if (totalLinked > 0) {
        const linkedPayments: Array<{ id: string }> = tx.supplierPayment?.findMany
          ? await tx.supplierPayment.findMany({
              where: { supplierId: id },
              select: { id: true },
            })
          : [];
        const paymentIds = linkedPayments.map((p) => p.id);

        const linkedPOs: Array<{ id: string }> = tx.purchaseOrder?.findMany
          ? await tx.purchaseOrder.findMany({
              where: { supplierId: id },
              select: { id: true },
            })
          : [];
        const poIds = linkedPOs.map((po) => po.id);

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
            await tx.supplierPayment.deleteMany({ where: { supplierId: id } });
          }
        }

        if (tx.purchaseReturn?.deleteMany) {
          await tx.purchaseReturn.deleteMany({ where: { supplierId: id } });
        }

        if (tx.purchaseInvoice?.deleteMany) {
          await tx.purchaseInvoice.deleteMany({ where: { supplierId: id } });
        }

        if (poIds.length > 0 && tx.goodsReceipt?.deleteMany) {
          await tx.goodsReceipt.deleteMany({
            where: { purchaseOrderId: { in: poIds } },
          });
        }

        if (tx.purchaseOrder?.deleteMany) {
          await tx.purchaseOrder.deleteMany({ where: { supplierId: id } });
        }
      }

      if (tx.expense?.updateMany) {
        await tx.expense.updateMany({
          where: { supplierId: id },
          data: { supplierId: null },
        });
      }

      await tx.supplier.delete({ where: { id } });
    };

    if (typeof this.prisma.$transaction === 'function') {
      await this.prisma.$transaction(async (tx) => executeDelete(tx));
    } else {
      await executeDelete(this.prisma);
    }

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SUPPLIER_DELETED',
      entityType: 'Supplier',
      entityId: id,
      beforeData: {
        name: existing.name,
        nameAr: existing.nameAr,
        openingBalance: Number(existing.openingBalance),
        ...(totalLinked > 0
          ? {
              forceDeletedByOwner: true,
              deletedPurchaseOrders: counts.purchaseOrders ?? 0,
              deletedPurchaseInvoices: counts.purchaseInvoices ?? 0,
              deletedPayments: counts.payments ?? 0,
              deletedPurchaseReturns: counts.purchaseReturns ?? 0,
            }
          : {}),
      },
      ipAddress,
    });

    return { deleted: true, id };
  }

  async getPurchases(id: string) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier not found');

    return this.prisma.purchaseOrder.findMany({
      where: { supplierId: id },
      orderBy: { createdAt: 'desc' },
      include: { items: true },
    });
  }

  async getStatement(id: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    const [invoices, payments, returns] = await Promise.all([
      this.prisma.purchaseInvoice.findMany({ where: { supplierId: id } }),
      this.prisma.supplierPayment.findMany({ where: { supplierId: id } }),
      this.prisma.purchaseReturn.findMany({ where: { supplierId: id } }),
    ]);

    const rawEvents: Omit<StatementLine, 'runningBalance'>[] = [];

    const openingBalance = roundMoney(Number(supplier.openingBalance));
    if (openingBalance !== 0) {
      rawEvents.push({
        date: supplier.openingBalanceDate ?? supplier.createdAt,
        type: 'OPENING_BALANCE',
        reference: 'OPENING',
        debit: openingBalance > 0 ? 0 : Math.abs(openingBalance),
        credit: openingBalance > 0 ? openingBalance : 0,
        notes: 'Opening supplier balance',
      });
    }

    for (const inv of invoices) {
      rawEvents.push({
        date: inv.invoiceDate,
        type: 'PURCHASE_INVOICE',
        reference: inv.invoiceNumber,
        debit: 0,
        credit: roundMoney(Number(inv.totalAmount)),
        notes: `Invoice ${inv.invoiceNumber}`,
      });
    }

    for (const pay of payments) {
      rawEvents.push({
        date: pay.paidAt,
        type: 'SUPPLIER_PAYMENT',
        reference: pay.reference || pay.id.slice(0, 8),
        debit: roundMoney(Number(pay.amount)),
        credit: 0,
        notes: pay.notes || `${pay.method} payment`,
        paymentId: pay.id,
        method: pay.method,
        purchaseInvoiceId: pay.purchaseInvoiceId ?? null,
      });
    }

    for (const ret of returns) {
      rawEvents.push({
        date: ret.createdAt,
        type: 'PURCHASE_RETURN',
        reference: ret.returnNumber,
        debit: roundMoney(Number(ret.totalCredit)),
        credit: 0,
        notes: ret.reason || `Return ${ret.returnNumber}`,
      });
    }

    rawEvents.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let running = 0;
    const lines: StatementLine[] = rawEvents.map((ev) => {
      // Supplier payable liability increases on credit (invoices) and decreases on debit (payments/returns)
      running = roundMoney(running + ev.credit - ev.debit);
      return { ...ev, runningBalance: running };
    });

    const totalInvoiced = roundMoney(invoices.reduce((s, i) => s + Number(i.totalAmount), 0));
    const totalPaid = roundMoney(payments.reduce((s, p) => s + Number(p.amount), 0));
    const totalReturned = roundMoney(returns.reduce((s, r) => s + Number(r.totalCredit), 0));
    const computedOutstanding = roundMoney(
      openingBalance + totalInvoiced - totalPaid - totalReturned
    );

    return {
      supplier: {
        id: supplier.id,
        name: supplier.name,
        nameAr: supplier.nameAr,
        recordedBalance: roundMoney(Number(supplier.balance)),
        openingBalanceDate: supplier.openingBalanceDate ?? supplier.createdAt,
      },
      summary: {
        openingBalance,
        totalInvoiced,
        totalPaid,
        totalReturned,
        outstandingBalance: computedOutstanding,
        reconciled: computedOutstanding === roundMoney(Number(supplier.balance)),
      },
      lines,
    };
  }
}

