import { Injectable } from '@nestjs/common';
import {
  CashMovementType,
  ExpenseStatus,
  FinancialChannel,
  InvoiceStatus,
  MovementDirection,
  ReturnDisposition,
  RevenueStatus,
} from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { normalizeDateBounds } from '../reports/dto/reports.dto';
import { FinancialReportQueryDto } from './dto/finance.dto';

function toMoneyNumber(value: Decimal.Value): number {
  const num = Number(dMoney(value).toFixed(2));
  return Object.is(num, -0) ? 0 : num;
}

function buildDateFilter(from?: string, to?: string) {
  const { fromDate, toDate } = normalizeDateBounds(from, to);
  if (!fromDate && !toDate) return undefined;
  return {
    ...(fromDate ? { gte: fromDate } : {}),
    ...(toDate ? { lte: toDate } : {}),
  };
}

function computeReturnExVatAndTax(ret: {
  refundTotal: { toString(): string };
  items?: {
    quantity: number;
    refundAmount: { toString(): string };
    disposition: ReturnDisposition;
    salesInvoiceItem?: {
      quantity: number;
      taxAmount: { toString(): string };
      unitCost: { toString(): string };
    } | null;
  }[];
}) {
  const refundTotal = new Decimal(ret.refundTotal.toString());
  let exVat = new Decimal(0);
  let tax = new Decimal(0);
  let resellableCost = new Decimal(0);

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

      exVat = exVat.plus(dMoney(lineRefund.minus(lineTaxRefund)));
      tax = tax.plus(lineTaxRefund);

      if (ri.disposition === ReturnDisposition.RESELLABLE && ri.salesInvoiceItem) {
        resellableCost = resellableCost.plus(
          new Decimal(ri.salesInvoiceItem.unitCost.toString()).mul(ri.quantity)
        );
      }
    }
  } else {
    exVat = exVat.plus(refundTotal);
  }

  return { refundTotal, exVat, tax, resellableCost };
}

@Injectable()
export class FinancialReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCashAndBankBalances(actor: AuthenticatedUser) {
    const [cashShifts, posPayments, supplierPayments, finMovements] = await Promise.all([
      this.prisma.cashShift.findMany({
        where: { storeId: actor.storeId },
        include: { movements: true },
      }),
      this.prisma.payment.findMany({
        where: {
          salesInvoice: {
            storeId: actor.storeId,
            status: { not: InvoiceStatus.CANCELLED },
          },
        },
        include: { paymentMethod: true },
      }),
      this.prisma.supplierPayment.findMany({
        where: { storeId: actor.storeId },
      }),
      this.prisma.financialMovement.findMany({
        where: { storeId: actor.storeId },
        orderBy: { occurredAt: 'desc' },
      }),
    ]);

    // 1. Authoritative Physical Cash Balance from CashShifts & CashMovements
    // Only count OPENING_FLOAT on the earliest shift per cash register so carrying over
    // a drawer float when opening a subsequent shift never double-counts cash.
    const sortedShifts = [...cashShifts].sort(
      (a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime()
    );
    const seenRegisters = new Set<string>();
    let physicalCashBalance = new Decimal(0);
    for (const shift of sortedShifts) {
      const regKey = shift.cashRegisterId ?? '__default__';
      const isFirstShiftForRegister = !seenRegisters.has(regKey);
      seenRegisters.add(regKey);

      for (const m of shift.movements) {
        const amt = new Decimal(m.amount.toString());
        if (m.type === CashMovementType.OPENING_FLOAT) {
          if (isFirstShiftForRegister) {
            physicalCashBalance = physicalCashBalance.plus(amt);
          }
        } else if (
          m.type === CashMovementType.CASH_SALE ||
          m.type === CashMovementType.CASH_IN
        ) {
          physicalCashBalance = physicalCashBalance.plus(amt);
        } else if (
          m.type === CashMovementType.CASH_REFUND ||
          m.type === CashMovementType.CASH_OUT
        ) {
          physicalCashBalance = physicalCashBalance.minus(amt);
        }
      }
    }

    // Also apply CASH FinancialMovements recorded without an open CashShift
    // (e.g. SUPPLIER_PAYMENT, EXPENSE_REVERSAL, MANUAL_REVENUE_REVERSAL;
    // entries with cashMovementId already affect physicalCashBalance via cashShifts.movements above)
    for (const fm of finMovements) {
      if (fm.channel === FinancialChannel.CASH && !fm.cashMovementId) {
        if (fm.direction === MovementDirection.IN) {
          physicalCashBalance = physicalCashBalance.plus(fm.amount.toString());
        } else {
          physicalCashBalance = physicalCashBalance.minus(fm.amount.toString());
        }
      }
    }

    // 2. Bank / Non-Cash Balance (strictly isolated from Physical Cash)
    let bankInflows = new Decimal(0);
    let bankOutflows = new Decimal(0);

    for (const p of posPayments) {
      if (!p.paymentMethod.isPhysicalCash) {
        if (p.isRefund) bankOutflows = bankOutflows.plus(p.amount.toString());
        else bankInflows = bankInflows.plus(p.amount.toString());
      }
    }

    for (const sp of supplierPayments) {
      if (sp.method.toUpperCase() !== 'CASH') {
        bankOutflows = bankOutflows.plus(sp.amount.toString());
      }
    }

    // Add FinancialMovement BANK entries from Expenses & Manual Revenues (avoiding double-count of POS_PAYMENT and SUPPLIER_PAYMENT)
    for (const fm of finMovements) {
      if (
        fm.channel === FinancialChannel.BANK &&
        fm.sourceType !== 'POS_PAYMENT' &&
        fm.sourceType !== 'SUPPLIER_PAYMENT'
      ) {
        if (fm.direction === MovementDirection.IN) bankInflows = bankInflows.plus(fm.amount.toString());
        else bankOutflows = bankOutflows.plus(fm.amount.toString());
      }
    }

    const bankBalance = dMoney(bankInflows.minus(bankOutflows));

    return {
      physicalCashBalance: dMoney(physicalCashBalance).toNumber(),
      bankBalance: bankBalance.toNumber(),
      bankInflows: dMoney(bankInflows).toNumber(),
      bankOutflows: dMoney(bankOutflows).toNumber(),
      recentMovements: finMovements.slice(0, 20),
    };
  }

  async getRevenuesSummary(actor: AuthenticatedUser, query: FinancialReportQueryDto) {
    const dateFilter = buildDateFilter(query.from, query.to);

    const [invoices, returns, manualRevenues] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: {
          storeId: actor.storeId,
          status: { not: InvoiceStatus.CANCELLED },
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        include: { items: true },
      }),
      this.prisma.salesReturn.findMany({
        where: {
          storeId: actor.storeId,
          salesInvoice: { status: { not: InvoiceStatus.CANCELLED } },
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        include: { items: { include: { salesInvoiceItem: true } } },
      }),
      this.prisma.revenueEntry.findMany({
        where: {
          storeId: actor.storeId,
          sourceType: { notIn: ['SALES_INVOICE', 'SALES_RETURN'] },
          status: { in: [RevenueStatus.APPROVED, RevenueStatus.REVERSED] },
          ...(dateFilter ? { recognizedAt: dateFilter } : {}),
        },
      }),
    ]);

    let grossSales = new Decimal(0);
    let discounts = new Decimal(0);
    let rawTaxCollected = new Decimal(0);
    let soldCogs = new Decimal(0);

    for (const inv of invoices) {
      grossSales = grossSales.plus(inv.subtotal.toString());
      discounts = discounts.plus(inv.discountTotal.toString());
      rawTaxCollected = rawTaxCollected.plus(inv.taxTotal.toString());

      for (const item of inv.items ?? []) {
        soldCogs = soldCogs.plus(new Decimal(item.unitCost.toString()).mul(item.quantity));
      }
    }

    let returnsTotal = new Decimal(0);
    let returnsExVat = new Decimal(0);
    let returnTax = new Decimal(0);
    let returnedResellableCost = new Decimal(0);

    for (const ret of returns) {
      const calc = computeReturnExVatAndTax(ret);
      returnsTotal = returnsTotal.plus(calc.refundTotal);
      returnsExVat = returnsExVat.plus(calc.exVat);
      returnTax = returnTax.plus(calc.tax);
      returnedResellableCost = returnedResellableCost.plus(calc.resellableCost);
    }

    let otherOperatingRevenue = new Decimal(0);
    let otherOperatingRevenueCount = 0;
    for (const mr of manualRevenues) {
      otherOperatingRevenue = otherOperatingRevenue.plus(mr.netAmount.toString());
      if (
        mr.status === RevenueStatus.APPROVED &&
        mr.sourceType !== 'MANUAL_REVENUE_REVERSAL'
      ) {
        otherOperatingRevenueCount += 1;
      }
    }

    const netSales = dMoney(grossSales.minus(discounts).minus(returnsExVat));
    const taxCollected = dMoney(rawTaxCollected.minus(returnTax));
    const cogs = dMoney(soldCogs.minus(returnedResellableCost));
    const grossProfit = dMoney(netSales.minus(cogs));
    const totalNetRevenue = dMoney(netSales.plus(otherOperatingRevenue));
    const returnRatePct = grossSales.gt(0)
      ? toMoneyNumber(returnsExVat.div(grossSales).mul(100))
      : 0;

    return {
      invoicesCount: invoices.length,
      returnsCount: returns.length,
      grossSales: toMoneyNumber(grossSales),
      discounts: toMoneyNumber(discounts),
      returnsTotal: toMoneyNumber(returnsTotal),
      returnsExVat: toMoneyNumber(returnsExVat),
      returnTax: toMoneyNumber(returnTax),
      returnRatePct,
      netSales: toMoneyNumber(netSales),
      taxCollected: toMoneyNumber(taxCollected),
      cogs: toMoneyNumber(cogs),
      grossProfit: toMoneyNumber(grossProfit),
      otherOperatingRevenue: toMoneyNumber(otherOperatingRevenue),
      otherOperatingRevenueCount,
      totalNetRevenue: toMoneyNumber(totalNetRevenue),
    };
  }

  async getFinancialSummary(actor: AuthenticatedUser, query: FinancialReportQueryDto) {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    const dateFilter = buildDateFilter(query.from, query.to);

    const [invoices, returns, manualRevenues, rawExpenses, reversalLinks, suppliers, balances] =
      await Promise.all([
      this.prisma.salesInvoice.findMany({
        where: {
          storeId: actor.storeId,
          status: { not: InvoiceStatus.CANCELLED },
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        include: { items: true },
      }),
      this.prisma.salesReturn.findMany({
        where: {
          storeId: actor.storeId,
          salesInvoice: { status: { not: InvoiceStatus.CANCELLED } },
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        include: { items: { include: { salesInvoiceItem: true } } },
      }),
      this.prisma.revenueEntry.findMany({
        where: {
          storeId: actor.storeId,
          sourceType: { notIn: ['SALES_INVOICE', 'SALES_RETURN'] },
          status: { in: [RevenueStatus.APPROVED, RevenueStatus.REVERSED] },
          ...(dateFilter ? { recognizedAt: dateFilter } : {}),
        },
      }),
      this.prisma.expense.findMany({
        where: {
          storeId: actor.storeId,
          OR: [
            {
              status: {
                in: [
                  ExpenseStatus.APPROVED,
                  ExpenseStatus.PARTIALLY_PAID,
                  ExpenseStatus.PAID,
                ],
              },
            },
            { status: ExpenseStatus.CANCELLED, approvedAt: { not: null } },
          ],
          ...(dateFilter ? { expenseDate: dateFilter } : {}),
        },
        include: { category: true },
      }),
      this.prisma.expense.findMany({
        where: {
          storeId: actor.storeId,
          reversalOfId: { not: null },
        },
        select: { reversalOfId: true },
      }),
      this.prisma.supplier.findMany({
        where: { isArchived: false },
      }),
      this.getCashAndBankBalances(actor),
    ]);

    // Exclude unpaid expenses that were directly cancelled after approval (never reversed),
    // while keeping both sides of actual reversal pairs (original + negative reversal entry).
    const reversedOriginalIds = new Set(
      reversalLinks.map((r) => r.reversalOfId).filter((id): id is string => Boolean(id))
    );
    const expenses = rawExpenses.filter((exp) => {
      if (exp.status !== ExpenseStatus.CANCELLED) return true;
      return Boolean(exp.reversalOfId) || reversedOriginalIds.has(exp.id);
    });

    // Net Sales & COGS (using Decimal, consistently ex-VAT)
    let grossSales = new Decimal(0);
    let salesDiscounts = new Decimal(0);
    let totalCogs = new Decimal(0);
    let dailyRevenue = new Decimal(0);
    let monthlyRevenue = new Decimal(0);

    for (const inv of invoices) {
      grossSales = grossSales.plus(inv.subtotal.toString());
      salesDiscounts = salesDiscounts.plus(inv.discountTotal.toString());

      const invNet = new Decimal(inv.subtotal.toString()).minus(inv.discountTotal.toString());
      if (inv.createdAt >= startOfDay) dailyRevenue = dailyRevenue.plus(invNet);
      if (inv.createdAt >= startOfMonth) monthlyRevenue = monthlyRevenue.plus(invNet);

      for (const item of inv.items ?? []) {
        totalCogs = totalCogs.plus(
          new Decimal(item.unitCost.toString()).mul(item.quantity)
        );
      }
    }

    let salesReturnsTotal = new Decimal(0);
    let returnedResellableCost = new Decimal(0);

    for (const ret of returns) {
      const calc = computeReturnExVatAndTax(ret);
      salesReturnsTotal = salesReturnsTotal.plus(calc.exVat);
      returnedResellableCost = returnedResellableCost.plus(calc.resellableCost);
      if (ret.createdAt >= startOfDay) dailyRevenue = dailyRevenue.minus(calc.exVat);
      if (ret.createdAt >= startOfMonth) monthlyRevenue = monthlyRevenue.minus(calc.exVat);
    }

    let otherOperatingRevenue = new Decimal(0);
    for (const mr of manualRevenues) {
      const net = new Decimal(mr.netAmount.toString());
      otherOperatingRevenue = otherOperatingRevenue.plus(net);
      if (mr.recognizedAt >= startOfDay) dailyRevenue = dailyRevenue.plus(net);
      if (mr.recognizedAt >= startOfMonth) monthlyRevenue = monthlyRevenue.plus(net);
    }

    // Operating Expenses (including reversals; never double-counting SupplierPayments)
    let operatingExpenses = new Decimal(0);
    let dailyExpenses = new Decimal(0);
    let monthlyExpenses = new Decimal(0);
    const categoryTotals = new Map<
      string,
      { categoryId: string; name: string; nameAr: string; total: Decimal }
    >();

    for (const exp of expenses) {
      const amt = new Decimal(exp.amount.toString());
      operatingExpenses = operatingExpenses.plus(amt);
      if (exp.expenseDate >= startOfDay) dailyExpenses = dailyExpenses.plus(amt);
      if (exp.expenseDate >= startOfMonth) monthlyExpenses = monthlyExpenses.plus(amt);

      const cur = categoryTotals.get(exp.categoryId) ?? {
        categoryId: exp.categoryId,
        name: exp.category.name,
        nameAr: exp.category.nameAr,
        total: new Decimal(0),
      };
      cur.total = cur.total.plus(amt);
      categoryTotals.set(exp.categoryId, cur);
    }

    const netSales = dMoney(grossSales.minus(salesDiscounts).minus(salesReturnsTotal));
    const netCogs = dMoney(totalCogs.minus(returnedResellableCost));
    // Explicit Formula: Gross Profit = Net Sales - Cost of Goods Sold
    const grossProfit = dMoney(netSales.minus(netCogs));
    const totalNetRevenue = dMoney(netSales.plus(otherOperatingRevenue));
    // Explicit Formula: Operating Result = Gross Profit + Other Operating Revenue - Operating Expenses
    const operatingResult = dMoney(
      grossProfit.plus(otherOperatingRevenue).minus(operatingExpenses)
    );

    const outstandingSupplierLiabilities = dMoney(
      suppliers.reduce((sum, s) => sum.plus(s.balance.toString()), new Decimal(0))
    );

    return {
      currency: 'EGP',
      formulas: {
        grossProfit: 'Net Sales - Cost of Goods Sold',
        operatingResult: 'Gross Profit + Other Operating Revenue - Operating Expenses',
      },
      metrics: {
        dailyRevenue: toMoneyNumber(dailyRevenue),
        dailyExpenses: toMoneyNumber(dailyExpenses),
        monthlyRevenue: toMoneyNumber(monthlyRevenue),
        monthlyExpenses: toMoneyNumber(monthlyExpenses),
        grossSales: toMoneyNumber(grossSales),
        salesDiscounts: toMoneyNumber(salesDiscounts),
        salesReturns: toMoneyNumber(salesReturnsTotal),
        netSales: toMoneyNumber(netSales),
        cogs: toMoneyNumber(netCogs),
        grossProfit: toMoneyNumber(grossProfit),
        otherOperatingRevenue: toMoneyNumber(otherOperatingRevenue),
        totalNetRevenue: toMoneyNumber(totalNetRevenue),
        operatingExpenses: toMoneyNumber(operatingExpenses),
        operatingResult: toMoneyNumber(operatingResult),
        outstandingSupplierLiabilities: toMoneyNumber(outstandingSupplierLiabilities),
        physicalCashBalance: balances.physicalCashBalance,
        bankBalance: balances.bankBalance,
      },
      expenseBreakdown: Array.from(categoryTotals.values()).map((c) => ({
        categoryId: c.categoryId,
        name: c.name,
        nameAr: c.nameAr,
        total: toMoneyNumber(c.total),
      })),
    };
  }

  async exportSummaryCsv(actor: AuthenticatedUser, query: FinancialReportQueryDto): Promise<string> {
    const summary = await this.getFinancialSummary(actor, query);
    const m = summary.metrics;
    const rows = [
      ['Metric', 'Amount (EGP)'],
      ['Daily Revenue', m.dailyRevenue.toFixed(2)],
      ['Daily Expenses', m.dailyExpenses.toFixed(2)],
      ['Monthly Revenue', m.monthlyRevenue.toFixed(2)],
      ['Monthly Expenses', m.monthlyExpenses.toFixed(2)],
      ['Net Sales', m.netSales.toFixed(2)],
      ['Cost of Goods Sold (COGS)', m.cogs.toFixed(2)],
      ['Gross Profit', m.grossProfit.toFixed(2)],
      ['Other Operating Revenue', m.otherOperatingRevenue.toFixed(2)],
      ['Operating Expenses', m.operatingExpenses.toFixed(2)],
      ['Operating Result', m.operatingResult.toFixed(2)],
      ['Physical Cash Balance', m.physicalCashBalance.toFixed(2)],
      ['Bank Balance', m.bankBalance.toFixed(2)],
      ['Outstanding Supplier Liabilities', m.outstandingSupplierLiabilities.toFixed(2)],
    ];
    return rows.map((r) => r.join(',')).join('\n');
  }
}
