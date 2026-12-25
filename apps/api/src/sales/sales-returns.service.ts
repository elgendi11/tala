import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  CashMovementType,
  FinancialChannel,
  InvoiceStatus,
  ReturnDisposition,
  ShiftStatus,
} from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../inventory/inventory.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { buildPhoneSearchTerms, toAsciiDigits } from '../customers/phone.util';
import { normalizeDateBounds } from '../reports/dto/reports.dto';
import {
  CreateSalesReturnDto,
  ListInvoicesQueryDto,
  SalesReportQueryDto,
} from './dto/sales.dto';

@Injectable()
export class SalesReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly auditService: AuditService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService
  ) {}

  private enrichInvoiceWithReturnTotals<
    T extends {
      grandTotal: { toString(): string };
      returns?: { refundTotal: { toString(): string } }[];
    },
  >(inv: T) {
    const returnedDec = (inv.returns ?? []).reduce(
      (sum, ret) => sum.plus(ret.refundTotal.toString()),
      new Decimal(0)
    );
    const returnedNum = Number(dMoney(returnedDec).toFixed(2));
    const netNum = Number(
      dMoney(Decimal.max(0, new Decimal(inv.grandTotal.toString()).minus(returnedDec))).toFixed(2)
    );
    return {
      ...inv,
      returnedTotal: Object.is(returnedNum, -0) ? 0 : returnedNum,
      netGrandTotal: Object.is(netNum, -0) ? 0 : netNum,
    };
  }

  async listInvoices(actor: AuthenticatedUser, query: ListInvoicesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const phoneTerms = search ? buildPhoneSearchTerms(search) : [];
    const asciiSearch = search ? toAsciiDigits(search) : '';
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);

    const where = {
      storeId: actor.storeId,
      ...(query.status ? { status: query.status } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: 'insensitive' as const } },
              ...(asciiSearch && asciiSearch !== search
                ? [{ invoiceNumber: { contains: asciiSearch, mode: 'insensitive' as const } }]
                : []),
              { customer: { name: { contains: search, mode: 'insensitive' as const } } },
              { customer: { nameAr: { contains: search } } },
              ...phoneTerms.map((term) => ({ customer: { phone: { contains: term } } })),
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.salesInvoice.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: true,
          items: { include: { variant: { include: { product: true } }, returnItems: true } },
          payments: { include: { paymentMethod: true } },
          returns: { include: { items: true } },
        },
      }),
      this.prisma.salesInvoice.count({ where }),
    ]);

    return {
      items: items.map((inv) => this.enrichInvoiceWithReturnTotals(inv)),
      meta: { page, limit, total },
    };
  }

  async getInvoice(actor: AuthenticatedUser, id: string) {
    const inv = await this.prisma.salesInvoice.findFirst({
      where: { id, storeId: actor.storeId },
      include: {
        customer: true,
        items: { include: { variant: { include: { product: true } }, returnItems: true } },
        payments: { include: { paymentMethod: true } },
        returns: { include: { items: true } },
      },
    });
    if (!inv) throw new NotFoundException('Sales invoice not found');
    return this.enrichInvoiceWithReturnTotals(inv);
  }

  listReturns(actor: AuthenticatedUser) {
    return this.prisma.salesReturn.findMany({
      where: { storeId: actor.storeId },
      orderBy: { createdAt: 'desc' },
      include: {
        salesInvoice: true,
        customer: true,
        items: { include: { variant: { include: { product: true } } } },
      },
    });
  }

  async processReturn(actor: AuthenticatedUser, dto: CreateSalesReturnDto, ipAddress?: string) {
    const existingIdem = await this.prisma.salesReturn.findUnique({
      where: {
        storeId_idempotencyKey: {
          storeId: actor.storeId,
          idempotencyKey: dto.idempotencyKey,
        },
      },
    });
    if (existingIdem) {
      throw new ConflictException('Duplicate sales return request (refund already processed)');
    }

    let salesReturn: any;
    try {
      salesReturn = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`
          SELECT id FROM sales_invoices WHERE id = ${dto.salesInvoiceId}::uuid FOR UPDATE
        `;
      }

      const invoice = await tx.salesInvoice.findFirst({
        where: { id: dto.salesInvoiceId, storeId: actor.storeId },
        include: {
          items: { include: { returnItems: true } },
          payments: { include: { paymentMethod: true } },
        },
      });
      if (!invoice) throw new NotFoundException('Original sales invoice not found');
      if (invoice.status === InvoiceStatus.CANCELLED) {
        throw new BadRequestException('Cannot process return on a cancelled invoice');
      }

      const refundMethodCode = (dto.refundMethodCode ?? 'CASH').trim().toUpperCase();
      const refundMethod = await tx.paymentMethod.findUnique({
        where: { code: refundMethodCode },
      });
      if (!refundMethod || !refundMethod.isActive) {
        throw new BadRequestException(`Invalid refund method: ${refundMethodCode}`);
      }

      let activeShiftId: string | null = null;
      if (refundMethod.isPhysicalCash) {
        const shift = dto.cashShiftId
          ? await tx.cashShift.findFirst({
              where: { id: dto.cashShiftId, storeId: actor.storeId, status: ShiftStatus.OPEN },
            })
          : await tx.cashShift.findFirst({
              where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
              orderBy: { openedAt: 'desc' },
            });
        if (!shift) {
          throw new BadRequestException('An open cash shift is required for cash refunds');
        }
        activeShiftId = shift.id;
      }

      let totalRefund = new Decimal(0);
      let totalTaxRefund = new Decimal(0);
      const returnNumber = `SRET-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;

      const returnItemsToCreate: {
        salesInvoiceItemId: string;
        variantId: string;
        quantity: number;
        refundAmount: number;
        disposition: ReturnDisposition;
      }[] = [];

      // Validate quantities against sold - previously returned
      const returningQtyByItem = new Map<string, number>();
      const returningRefundByItem = new Map<string, Decimal>();
      const returningTaxByItem = new Map<string, Decimal>();

      for (const reqItem of dto.items) {
        const invItem = invoice.items.find((i) => i.id === reqItem.salesInvoiceItemId);
        if (!invItem) {
          throw new BadRequestException(
            `Invoice item ${reqItem.salesInvoiceItemId} does not belong to invoice`
          );
        }

        const alreadyReturned = invItem.returnItems.reduce((s, r) => s + r.quantity, 0);
        const pendingThisReq = returningQtyByItem.get(invItem.id) ?? 0;
        const maxReturnable = invItem.quantity - alreadyReturned - pendingThisReq;

        if (reqItem.quantity > maxReturnable) {
          throw new BadRequestException(
            `Cannot return ${reqItem.quantity} units; remaining returnable quantity is ${maxReturnable}`
          );
        }

        // Calculate exact proportional refund from original invoice lineTotal & taxAmount.
        // On the final remaining quantity, reconcile against remaining lineTotal & taxAmount
        // to eliminate cumulative 0.01 rounding drift across multiple partial returns.
        const perUnitTotal = new Decimal(invItem.lineTotal.toString()).div(invItem.quantity);
        const perUnitTax = new Decimal(invItem.taxAmount.toString()).div(invItem.quantity);
        let lineRefund: Decimal;
        let lineTaxRefund: Decimal;

        if (reqItem.quantity === maxReturnable) {
          const prevRefundedDb = invItem.returnItems.reduce(
            (sum, r) => sum.plus(r.refundAmount.toString()),
            new Decimal(0)
          );
          const prevRefundedThisReq = returningRefundByItem.get(invItem.id) ?? new Decimal(0);
          const prevTaxRefundedDb = invItem.returnItems.reduce(
            (sum, r) => sum.plus(dMoney(perUnitTax.mul(r.quantity))),
            new Decimal(0)
          );
          const prevTaxRefundedThisReq = returningTaxByItem.get(invItem.id) ?? new Decimal(0);

          lineRefund = dMoney(
            Decimal.max(
              0,
              new Decimal(invItem.lineTotal.toString())
                .minus(prevRefundedDb)
                .minus(prevRefundedThisReq)
            )
          );
          lineTaxRefund = dMoney(
            Decimal.max(
              0,
              new Decimal(invItem.taxAmount.toString())
                .minus(prevTaxRefundedDb)
                .minus(prevTaxRefundedThisReq)
            )
          );
        } else {
          lineRefund = dMoney(perUnitTotal.mul(reqItem.quantity));
          lineTaxRefund = dMoney(perUnitTax.mul(reqItem.quantity));
        }

        returningQtyByItem.set(invItem.id, pendingThisReq + reqItem.quantity);
        returningRefundByItem.set(
          invItem.id,
          (returningRefundByItem.get(invItem.id) ?? new Decimal(0)).plus(lineRefund)
        );
        returningTaxByItem.set(
          invItem.id,
          (returningTaxByItem.get(invItem.id) ?? new Decimal(0)).plus(lineTaxRefund)
        );

        totalRefund = totalRefund.plus(lineRefund);
        totalTaxRefund = totalTaxRefund.plus(lineTaxRefund);

        returnItemsToCreate.push({
          salesInvoiceItemId: invItem.id,
          variantId: invItem.variantId,
          quantity: reqItem.quantity,
          refundAmount: lineRefund.toNumber(),
          disposition: reqItem.disposition,
        });
      }

      totalRefund = dMoney(totalRefund);
      totalTaxRefund = dMoney(totalTaxRefund);
      const netRevenueReversal = dMoney(totalRefund.minus(totalTaxRefund));

      const createdReturn = await tx.salesReturn.create({
        data: {
          storeId: actor.storeId,
          salesInvoiceId: invoice.id,
          customerId: invoice.customerId,
          cashShiftId: activeShiftId,
          processedById: actor.id,
          returnNumber,
          idempotencyKey: dto.idempotencyKey,
          refundMethodCode,
          refundTotal: totalRefund.toNumber(),
          reason: dto.reason?.trim(),
          items: { create: returnItemsToCreate },
        },
        include: { items: true },
      });

      // Update Inventory according to disposition (RESALABLE vs DAMAGED vs QUARANTINED)
      for (const reqItem of dto.items) {
        const invItem = invoice.items.find((i) => i.id === reqItem.salesInvoiceItemId)!;
        await this.inventoryService.applySalesReturnInTx(tx, {
          storeId: actor.storeId,
          variantId: invItem.variantId,
          quantity: reqItem.quantity,
          originalUnitCost: invItem.unitCost.toString(),
          disposition: reqItem.disposition,
          userId: actor.id,
          returnId: createdReturn.id,
          returnNumber,
        });
      }

      // Record Refund Payment
      await tx.payment.create({
        data: {
          salesInvoiceId: invoice.id,
          paymentMethodId: refundMethod.id,
          amount: totalRefund.toNumber(),
          reference: returnNumber,
          isRefund: true,
        },
      });

      // Record Cash Refund movement ONLY when refunding physical cash
      if (refundMethod.isPhysicalCash && activeShiftId) {
        await tx.cashMovement.create({
          data: {
            cashShiftId: activeShiftId,
            performedById: actor.id,
            type: CashMovementType.CASH_REFUND,
            amount: totalRefund.toNumber(),
            reason: `Sales return ${returnNumber} (${invoice.invoiceNumber})`,
            referenceId: createdReturn.id,
          },
        });
      }

      // Emit negative RevenueEntry to reverse revenue cleanly without mutating original invoice
      await tx.revenueEntry.create({
        data: {
          storeId: actor.storeId,
          customerId: invoice.customerId ?? null,
          createdById: actor.id,
          approvedById: actor.id,
          cashShiftId: activeShiftId,
          sourceType: 'SALES_RETURN',
          sourceId: createdReturn.id,
          referenceNumber: returnNumber,
          paymentMethodCode: refundMethodCode,
          channel: refundMethod.isPhysicalCash
            ? FinancialChannel.CASH
            : FinancialChannel.BANK,
          netAmount: netRevenueReversal.neg().toNumber(),
          taxAmount: totalTaxRefund.neg().toNumber(),
          grossAmount: totalRefund.neg().toNumber(),
        },
      });

      // Update invoice status (never editing original amounts or items)
      const allFullyReturned = invoice.items.every((item) => {
        const prev = item.returnItems.reduce((s, r) => s + r.quantity, 0);
        const now = returningQtyByItem.get(item.id) ?? 0;
        return prev + now >= item.quantity;
      });
      await tx.salesInvoice.update({
        where: { id: invoice.id },
        data: {
          status: allFullyReturned
            ? InvoiceStatus.RETURNED
            : InvoiceStatus.PARTIALLY_RETURNED,
        },
      });

      // Adjust customer lifetime spend
      if (invoice.customerId) {
        const cust = await tx.customer.findUnique({ where: { id: invoice.customerId } });
        if (cust) {
          const nextSpend = dMoney(
            Decimal.max(0, new Decimal(cust.lifetimeSpend.toString()).minus(totalRefund))
          );
          await tx.customer.update({
            where: { id: cust.id },
            data: { lifetimeSpend: nextSpend.toNumber() },
          });
        }
      }

      return createdReturn;
    });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Duplicate sales return request (refund already processed)');
      }
      throw err;
    }

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'SALES_RETURN_CREATED',
      entityType: 'SalesReturn',
      entityId: salesReturn.id,
      afterData: {
        returnNumber: salesReturn.returnNumber,
        salesInvoiceId: dto.salesInvoiceId,
        refundTotal: Number(salesReturn.refundTotal),
      },
      ipAddress,
    });

    const refundNum = Number(salesReturn.refundTotal);
    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'SALE_RETURNED',
      title: 'Sales Return Processed',
      titleAr: 'تم تسجيل مرتجع مبيعات',
      message: `Return ${salesReturn.returnNumber} • Refund ${refundNum.toFixed(2)} EGP`,
      messageAr: `مرتجع ${salesReturn.returnNumber} • استرداد ${refundNum.toFixed(2)} ج.م`,
      amount: refundNum,
      entityId: salesReturn.id,
      reference: salesReturn.returnNumber,
    });

    return salesReturn;
  }

  async getSalesReport(actor: AuthenticatedUser, query: SalesReportQueryDto) {
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
    const dateFilter =
      fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {};

    const [invoices, returns] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: {
          storeId: actor.storeId,
          status: { not: InvoiceStatus.CANCELLED },
          ...dateFilter,
        },
        include: {
          items: true,
          payments: { include: { paymentMethod: true } },
        },
      }),
      this.prisma.salesReturn.findMany({
        where: {
          storeId: actor.storeId,
          salesInvoice: { status: { not: InvoiceStatus.CANCELLED } },
          ...dateFilter,
        },
        include: { items: { include: { salesInvoiceItem: true } } },
      }),
    ]);

    let grossSales = new Decimal(0);
    let discounts = new Decimal(0);
    let taxCollected = new Decimal(0);
    let cogs = new Decimal(0);
    const paymentBreakdown: Record<string, Decimal> = {};

    for (const inv of invoices) {
      grossSales = grossSales.plus(inv.subtotal.toString());
      discounts = discounts.plus(inv.discountTotal.toString());
      taxCollected = taxCollected.plus(inv.taxTotal.toString());

      for (const item of inv.items) {
        cogs = cogs.plus(new Decimal(item.unitCost.toString()).mul(item.quantity));
      }

      for (const pay of inv.payments) {
        if (!pay.isRefund) {
          const code = pay.paymentMethod.code;
          paymentBreakdown[code] = (paymentBreakdown[code] ?? new Decimal(0)).plus(
            pay.amount.toString()
          );
        }
      }
    }

    let returnsTotal = new Decimal(0);
    let returnsExVat = new Decimal(0);
    let returnTax = new Decimal(0);
    let returnedResellableCost = new Decimal(0);

    for (const ret of returns) {
      returnsTotal = returnsTotal.plus(ret.refundTotal.toString());

      if (ret.items && ret.items.length > 0) {
        for (const ri of ret.items) {
          const lineRefund = new Decimal(ri.refundAmount.toString());
          const lineTaxRefund =
            ri.salesInvoiceItem && ri.salesInvoiceItem.quantity > 0
              ? dMoney(
                  new Decimal(ri.salesInvoiceItem.taxAmount.toString())
                    .div(ri.salesInvoiceItem.quantity)
                    .mul(ri.quantity)
                )
              : new Decimal(0);

          returnsExVat = returnsExVat.plus(dMoney(lineRefund.minus(lineTaxRefund)));
          returnTax = returnTax.plus(lineTaxRefund);

          if (ri.disposition === ReturnDisposition.RESELLABLE && ri.salesInvoiceItem) {
            returnedResellableCost = returnedResellableCost.plus(
              new Decimal(ri.salesInvoiceItem.unitCost.toString()).mul(ri.quantity)
            );
          }
        }
      } else {
        returnsExVat = returnsExVat.plus(ret.refundTotal.toString());
      }
    }

    const netSales = dMoney(grossSales.minus(discounts).minus(returnsExVat));
    const netTaxCollected = dMoney(taxCollected.minus(returnTax));
    const netCogs = dMoney(cogs.minus(returnedResellableCost));
    const grossProfit = dMoney(netSales.minus(netCogs));

    const formattedBreakdown: Record<string, number> = {};
    for (const [k, v] of Object.entries(paymentBreakdown)) {
      formattedBreakdown[k] = dMoney(v).toNumber();
    }

    return {
      invoicesCount: invoices.length,
      returnsCount: returns.length,
      grossSales: dMoney(grossSales).toNumber(),
      discounts: dMoney(discounts).toNumber(),
      returnsTotal: dMoney(returnsTotal).toNumber(),
      returnsExVat: dMoney(returnsExVat).toNumber(),
      netSales: netSales.toNumber(),
      taxCollected: netTaxCollected.toNumber(),
      cogs: netCogs.toNumber(),
      grossProfit: grossProfit.toNumber(),
      paymentBreakdown: formattedBreakdown,
    };
  }
}
