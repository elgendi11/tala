import { ForbiddenException, Injectable } from '@nestjs/common';
import { ExpenseStatus, InvoiceStatus, PaymentStatus, PurchaseOrderStatus, ShiftStatus } from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { BiSalesProfitService } from '../reports/bi-sales-profit.service';
import { BiInventoryPurchasingService } from '../reports/bi-inventory-purchasing.service';
import { BiFinancialService } from '../reports/bi-financial.service';
import {
  buildKpiComparison,
  DashboardQueryDto,
  resolveDashboardWindows,
} from './dto/dashboard.dto';

export interface ActionCenterAlert {
  id: string;
  type:
    | 'LOW_STOCK'
    | 'OUT_OF_STOCK'
    | 'PENDING_PURCHASE_APPROVAL'
    | 'PENDING_EXPENSE_APPROVAL'
    | 'UNCLOSED_CASH_SHIFTS'
    | 'SUPPLIER_PAYMENT_REMINDER'
    | 'UNUSUAL_SALES_RETURNS'
    | 'SHIFT_VARIANCE_WARNING';
  severity: 'info' | 'warning' | 'danger';
  count: number;
  amount?: number;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  targetModule: 'inventory' | 'purchases' | 'expenses' | 'pos' | 'suppliers' | 'revenue' | 'reports';
  canNavigate: boolean;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly biSalesProfit: BiSalesProfitService,
    private readonly biInvPurchasing: BiInventoryPurchasingService,
    private readonly biFinancial: BiFinancialService
  ) {}

  private hasAnyPerm(actor: AuthenticatedUser, required: string[]): boolean {
    if (actor.roles.includes('SUPER_ADMIN')) return true;
    const normSet = new Set(actor.permissions.map((p) => p.replace(/\./g, ':')));
    return required.some((r) => normSet.has(r.replace(/\./g, ':')));
  }

  async getControlCenter(actor: AuthenticatedUser, query: DashboardQueryDto) {
    if (query.storeId && query.storeId !== actor.storeId) {
      throw new ForbiddenException('Cross-store dashboard access is denied');
    }

    const visibility = {
      sales: this.hasAnyPerm(actor, ['pos:view', 'invoices:view', 'reports:view', 'revenue:view', 'revenues:view']),
      inventory: this.hasAnyPerm(actor, ['inventory:view', 'products:view', 'reports:view']),
      finance: this.hasAnyPerm(actor, ['financial_reports:view', 'expenses:view', 'cash_balances:view', 'reports:view']),
      purchasing: this.hasAnyPerm(actor, ['purchases:view', 'suppliers:view', 'reports:view']),
      profitability: this.hasAnyPerm(actor, ['financial_reports:view', 'reports:view']),
      cashShifts: this.hasAnyPerm(actor, ['cash_shifts:view', 'pos:view']),
      returns: this.hasAnyPerm(actor, ['sales_returns:view', 'invoices:view', 'reports:view']),
    };

    const window = resolveDashboardWindows(query);
    const hasPrev = Boolean(window.prevFromIso && window.prevToIso);

    const store = await this.prisma.store.findUnique({
      where: { id: actor.storeId },
      include: { settings: true },
    });

    const [
      salesCurrent,
      salesPrev,
      salesTrend,
      bestSellers,
      profitCurrent,
      profitPrev,
      inventoryData,
      outOfStockList,
      deadStockList,
      financialBalancesAndSummary,
      financialPeriodFlow,
      financialMonthFlow,
      recentInvoices,
      actionCenter,
    ] = await Promise.all([
      visibility.sales
        ? this.biSalesProfit.getSalesAnalytics(actor, {
            from: window.fromIso,
            to: window.toIso,
            granularity: query.trendGranularity ?? 'daily',
            groupBy: 'category',
            page: 1,
            limit: 6,
          })
        : Promise.resolve(null),
      visibility.sales && hasPrev
        ? this.biSalesProfit.getSalesAnalytics(actor, {
            from: window.prevFromIso!,
            to: window.prevToIso!,
            groupBy: 'category',
            page: 1,
            limit: 1,
          })
        : Promise.resolve(null),
      visibility.sales
        ? this.biSalesProfit.getSalesAnalytics(actor, {
            from: window.trendFromIso,
            to: window.trendToIso,
            granularity: query.trendGranularity ?? 'daily',
            groupBy: 'category',
            page: 1,
            limit: 1,
          })
        : Promise.resolve(null),
      visibility.sales
        ? this.biSalesProfit.getSalesAnalytics(actor, {
            from: window.fromIso,
            to: window.toIso,
            groupBy: 'product',
            sortBy: 'netSales',
            sortDir: 'desc',
            page: 1,
            limit: 5,
          })
        : Promise.resolve(null),
      visibility.profitability
        ? this.biSalesProfit.getProfitabilityReport(actor, {
            from: window.fromIso,
            to: window.toIso,
            page: 1,
            limit: 1,
          })
        : Promise.resolve(null),
      visibility.profitability && hasPrev
        ? this.biSalesProfit.getProfitabilityReport(actor, {
            from: window.prevFromIso!,
            to: window.prevToIso!,
            page: 1,
            limit: 1,
          })
        : Promise.resolve(null),
      visibility.inventory
        ? this.biInvPurchasing.getInventoryReport(actor, {
            page: 1,
            limit: 6,
            stockStatus: 'LOW_STOCK',
            sortBy: 'quantity',
            sortDir: 'asc',
          })
        : Promise.resolve(null),
      visibility.inventory
        ? this.biInvPurchasing.getInventoryReport(actor, {
            page: 1,
            limit: 5,
            stockStatus: 'OUT_OF_STOCK',
          })
        : Promise.resolve(null),
      visibility.inventory
        ? this.biInvPurchasing.getInventoryReport(actor, {
            page: 1,
            limit: 5,
            stockStatus: 'DEAD_STOCK',
            sortBy: 'valuation',
            sortDir: 'desc',
          })
        : Promise.resolve(null),
      // Unrestricted financial query for accurate point-in-time Cash, Bank & Supplier Liabilities + daily cash flow + monthly trend
      visibility.finance || visibility.purchasing
        ? this.biFinancial.getFinancialBiReport(actor, {
            page: 1,
            limit: 10,
          })
        : Promise.resolve(null),
      // Selected period financial flow for operating expenses when finance permission is granted without full profitability
      visibility.finance && !visibility.profitability
        ? this.biFinancial.getFinancialBiReport(actor, {
            from: window.fromIso,
            to: window.toIso,
            page: 1,
            limit: 1,
          })
        : Promise.resolve(null),
      // Monthly / selected period expense & financial flow when finance is permitted
      visibility.finance
        ? this.biFinancial.getFinancialBiReport(actor, {
            from: new Date(
              Date.UTC(
                new Date(window.toIso).getUTCFullYear(),
                new Date(window.toIso).getUTCMonth(),
                1,
                0,
                0,
                0,
                0
              )
            ).toISOString(),
            to: window.toIso,
            page: 1,
            limit: 1,
          })
        : Promise.resolve(null),
      visibility.sales
        ? this.prisma.salesInvoice.findMany({
            where: {
              storeId: actor.storeId,
              status: { not: InvoiceStatus.CANCELLED },
            },
            orderBy: { createdAt: 'desc' },
            take: 6,
            select: {
              id: true,
              invoiceNumber: true,
              grandTotal: true,
              status: true,
              createdAt: true,
              customer: { select: { name: true, nameAr: true } },
              returns: { select: { refundTotal: true } },
            },
          })
        : Promise.resolve([]),
      this.buildActionCenter(actor, visibility),
    ]);

    // Calculate store payables cleanly from Phase H financial supplierLiabilities (store-scoped)
    const supplierLiabilitiesList = financialBalancesAndSummary?.supplierLiabilities ?? [];
    const totalSupplierLiabilities = dMoney(
      supplierLiabilitiesList.reduce(
        (acc, item) => acc.plus(item.storeBalance ?? 0),
        new Decimal(0)
      )
    ).toNumber();

    // Daily cash inflows/outflows summary for the selected target day
    const targetDay = window.toIso.slice(0, 10);
    const todayCashRow = financialBalancesAndSummary?.dailyCashSummary.find(
      (d) => d.date === targetDay
    ) ?? {
      date: targetDay,
      openingFloats: 0,
      addedOpeningFloats: 0,
      cashSales: 0,
      cashIn: 0,
      cashRefunds: 0,
      cashOut: 0,
      netChange: 0,
    };

    const dailyCashInflows = dMoney(
      new Decimal(todayCashRow.cashSales)
        .plus(todayCashRow.cashIn)
        .plus(todayCashRow.addedOpeningFloats ?? 0)
    ).toNumber();
    const dailyCashOutflows = dMoney(
      new Decimal(todayCashRow.cashRefunds).plus(todayCashRow.cashOut)
    ).toNumber();

    const monthlyExpensesTotal = dMoney(
      (financialMonthFlow?.expenseCategories ?? []).reduce(
        (sum, c) => sum.plus(c.totalAmount ?? 0),
        new Decimal(0)
      )
    ).toNumber();

    const periodExpensesForFinanceOnly = dMoney(
      (financialPeriodFlow?.expenseCategories ?? []).reduce(
        (sum, c) => sum.plus(c.totalAmount ?? 0),
        new Decimal(0)
      )
    ).toNumber();

    return {
      store: {
        id: actor.storeId,
        code: store?.code ?? 'CAI-01',
        name: store?.name ?? 'TALA Main — Hay Al-Gamea, Fayoum',
        nameAr: store?.nameAr ?? 'تلا الرئيسي — حي الجامعة، الفيوم',
        address: store?.address ?? 'حي الجامعة، الفيوم',
        currency: store?.settings?.defaultCurrency ?? 'EGP',
        defaultLanguage: store?.settings?.defaultLanguage ?? 'ar',
      },
      period: {
        from: window.fromIso,
        to: window.toIso,
        compareMode: query.compareMode ?? 'previous_period',
        prevFrom: window.prevFromIso,
        prevTo: window.prevToIso,
        trendGranularity: query.trendGranularity ?? 'daily',
      },
      visibility,
      kpis: {
        grossSales: visibility.sales
          ? buildKpiComparison(
              salesCurrent?.summary.grossSales ?? 0,
              salesPrev ? salesPrev.summary.grossSales : null
            )
          : null,
        discounts: visibility.sales
          ? buildKpiComparison(
              salesCurrent?.summary.discounts ?? 0,
              salesPrev ? salesPrev.summary.discounts : null
            )
          : null,
        netSales: visibility.sales
          ? buildKpiComparison(
              salesCurrent?.summary.netSales ?? 0,
              salesPrev ? salesPrev.summary.netSales : null
            )
          : null,
        invoicesCount: visibility.sales
          ? buildKpiComparison(
              salesCurrent?.summary.invoicesCount ?? 0,
              salesPrev ? salesPrev.summary.invoicesCount : null
            )
          : null,
        grossProfit: visibility.profitability
          ? buildKpiComparison(
              profitCurrent?.statement.grossProfit ?? 0,
              profitPrev ? profitPrev.statement.grossProfit : null
            )
          : null,
        operatingExpenses: visibility.profitability
          ? buildKpiComparison(
              profitCurrent?.statement.operatingExpenses ?? 0,
              profitPrev ? profitPrev.statement.operatingExpenses : null
            )
          : visibility.finance
          ? buildKpiComparison(periodExpensesForFinanceOnly, null)
          : null,
        operatingResult: visibility.profitability
          ? buildKpiComparison(
              profitCurrent?.statement.operatingResult ?? 0,
              profitPrev ? profitPrev.statement.operatingResult : null
            )
          : null,
        physicalCashBalance: visibility.finance
          ? financialBalancesAndSummary?.balances.physicalCashBalance ?? 0
          : null,
        bankBalance: visibility.finance
          ? financialBalancesAndSummary?.balances.bankBalance ?? 0
          : null,
        inventoryValuation: visibility.inventory
          ? inventoryData?.summary.totalValuation ?? 0
          : null,
        outstandingSupplierLiabilities:
          visibility.purchasing || visibility.finance ? totalSupplierLiabilities : null,
      },
      salesPerformance: visibility.sales
        ? {
            averageInvoiceValue: buildKpiComparison(
              salesCurrent?.summary.averageInvoiceValue ?? 0,
              salesPrev ? salesPrev.summary.averageInvoiceValue : null
            ),
            discounts: salesCurrent?.summary.discounts ?? 0,
            discountRatePct: salesCurrent?.summary.discountRatePct ?? 0,
            discountedInvoicesCount: salesCurrent?.summary.discountedInvoicesCount ?? 0,
            returnsExVat: salesCurrent?.summary.returnsExVat ?? 0,
            refundsTotal: salesCurrent?.summary.refundsTotal ?? 0,
            returnRatePct: salesCurrent?.summary.returnRatePct ?? 0,
            returnsCount: salesCurrent?.summary.returnsCount ?? 0,
            trend: salesTrend?.timeSeries ?? [],
            byCategory: salesCurrent?.breakdown.items ?? [],
            bestSellingProducts: bestSellers?.breakdown.items ?? [],
            recentInvoices: recentInvoices.map((inv: any) => {
              const grandTotal = Number(inv.grandTotal);
              const returnedTotal = dMoney(
                (inv.returns ?? []).reduce(
                  (sum: Decimal, r: { refundTotal: any }) => sum.plus(r.refundTotal.toString()),
                  new Decimal(0)
                )
              ).toNumber();
              const netGrandTotal = dMoney(
                Decimal.max(0, new Decimal(grandTotal).minus(returnedTotal))
              ).toNumber();
              return {
                id: inv.id,
                invoiceNumber: inv.invoiceNumber,
                grandTotal,
                returnedTotal,
                netGrandTotal,
                status: inv.status,
                createdAt: inv.createdAt,
                customer: inv.customer,
              };
            }),
          }
        : null,
      inventoryIntelligence: visibility.inventory
        ? {
            summary: inventoryData?.summary ?? null,
            lowStockItems: inventoryData?.items ?? [],
            outOfStockItems: outOfStockList?.items ?? [],
            deadStockItems: deadStockList?.items ?? [],
            topSellingProducts: visibility.sales ? bestSellers?.breakdown.items ?? [] : [],
          }
        : null,
      financialPosition:
        visibility.finance || visibility.purchasing
          ? {
              physicalCashBalance: visibility.finance
                ? financialBalancesAndSummary?.balances.physicalCashBalance ?? 0
                : null,
              bankBalance: visibility.finance
                ? financialBalancesAndSummary?.balances.bankBalance ?? 0
                : null,
              dailyCashInflows: visibility.finance ? dailyCashInflows : null,
              dailyCashOutflows: visibility.finance ? dailyCashOutflows : null,
              dailyCashNetChange: visibility.finance ? todayCashRow.netChange : null,
              monthlyOperatingExpenses: visibility.finance ? monthlyExpensesTotal : null,
              outstandingSupplierLiabilities: totalSupplierLiabilities,
              supplierBalances: supplierLiabilitiesList.slice(0, 6),
              performanceTrend: visibility.profitability
                ? (financialBalancesAndSummary?.monthlySummary ?? []).slice(0, 6).reverse()
                : [],
            }
          : null,
      actionCenter,
    };
  }

  private async buildActionCenter(
    actor: AuthenticatedUser,
    visibility: {
      sales: boolean;
      inventory: boolean;
      finance: boolean;
      purchasing: boolean;
      cashShifts: boolean;
      returns: boolean;
    }
  ): Promise<ActionCenterAlert[]> {
    const alerts: ActionCenterAlert[] = [];
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000);
    const nextSevenDays = new Date(now.getTime() + 7 * 86_400_000);

    const canApprovePo = this.hasAnyPerm(actor, ['purchases:approve', 'purchases:view']);
    const canApproveExp = this.hasAnyPerm(actor, ['expenses:approve', 'expenses:view']);
    const canPaySuppliers = this.hasAnyPerm(actor, ['supplier_payments:create', 'suppliers:view', 'purchases:view']);

    const [
      invAlerts,
      pendingPoCount,
      pendingExpAgg,
      openShifts,
      unpaidPurchaseInvs,
      recentReturns,
      varianceShifts,
    ] = await Promise.all([
      visibility.inventory
        ? this.biInvPurchasing.getInventoryReport(actor, { page: 1, limit: 1 })
        : Promise.resolve(null),
      canApprovePo
        ? this.prisma.purchaseOrder.count({
            where: { storeId: actor.storeId, status: PurchaseOrderStatus.PENDING_APPROVAL },
          })
        : Promise.resolve(0),
      canApproveExp
        ? this.prisma.expense.aggregate({
            where: { storeId: actor.storeId, status: ExpenseStatus.PENDING_APPROVAL },
            _count: { id: true },
            _sum: { amount: true },
          })
        : Promise.resolve({ _count: { id: 0 }, _sum: { amount: null } }),
      visibility.cashShifts
        ? this.prisma.cashShift.findMany({
            where: { storeId: actor.storeId, status: ShiftStatus.OPEN },
            select: { id: true, openedAt: true },
          })
        : Promise.resolve([]),
      canPaySuppliers
        ? this.prisma.purchaseInvoice.findMany({
            where: {
              storeId: actor.storeId,
              paymentStatus: { in: [PaymentStatus.UNPAID, PaymentStatus.PARTIAL] },
            },
            select: { id: true, totalAmount: true, paidAmount: true, dueDate: true },
          })
        : Promise.resolve([]),
      visibility.returns
        ? this.prisma.salesReturn.findMany({
            where: { storeId: actor.storeId, createdAt: { gte: sevenDaysAgo } },
            select: {
              id: true,
              refundTotal: true,
              salesInvoice: { select: { grandTotal: true } },
              items: { select: { disposition: true } },
            },
          })
        : Promise.resolve([]),
      visibility.cashShifts
        ? this.prisma.cashShift.findMany({
            where: {
              storeId: actor.storeId,
              status: ShiftStatus.CLOSED,
              closedAt: { gte: sevenDaysAgo },
              cashDifference: { not: 0 },
            },
            select: { id: true, cashDifference: true },
          })
        : Promise.resolve([]),
    ]);

    if (invAlerts) {
      if (invAlerts.summary.outOfStockCount > 0) {
        alerts.push({
          id: 'out-of-stock',
          type: 'OUT_OF_STOCK',
          severity: 'danger',
          count: invAlerts.summary.outOfStockCount,
          title: 'Out-of-Stock Products',
          titleAr: 'منتجات نفد مخزونها',
          description: `${invAlerts.summary.outOfStockCount} SKUs have zero sellable units.`,
          descriptionAr: `${invAlerts.summary.outOfStockCount} أصناف رصيدها صفر وتحتاج إعادة تزويد.`,
          targetModule: 'inventory',
          canNavigate: this.hasAnyPerm(actor, ['inventory:view']),
        });
      }
      if (invAlerts.summary.lowStockCount > 0) {
        alerts.push({
          id: 'low-stock',
          type: 'LOW_STOCK',
          severity: 'warning',
          count: invAlerts.summary.lowStockCount,
          title: 'Low-Stock Alerts',
          titleAr: 'تنبيهات انخفاض المخزون',
          description: `${invAlerts.summary.lowStockCount} SKUs are at or below reorder threshold.`,
          descriptionAr: `${invAlerts.summary.lowStockCount} أصناف وصلت لحد إعادة الطلب.`,
          targetModule: 'inventory',
          canNavigate: this.hasAnyPerm(actor, ['inventory:view']),
        });
      }
    }

    if (pendingPoCount > 0) {
      alerts.push({
        id: 'pending-po-approvals',
        type: 'PENDING_PURCHASE_APPROVAL',
        severity: 'warning',
        count: pendingPoCount,
        title: 'Pending Purchase Approvals',
        titleAr: 'أوامر شراء بانتظار الاعتماد',
        description: `${pendingPoCount} purchase order(s) awaiting management approval.`,
        descriptionAr: `${pendingPoCount} أمر شراء بانتظار المراجعة والاعتماد.`,
        targetModule: 'purchases',
        canNavigate: this.hasAnyPerm(actor, ['purchases:view']),
      });
    }

    const expCount = pendingExpAgg._count?.id ?? 0;
    if (expCount > 0) {
      const expAmt = Number(pendingExpAgg._sum?.amount ?? 0);
      alerts.push({
        id: 'pending-expense-approvals',
        type: 'PENDING_EXPENSE_APPROVAL',
        severity: 'warning',
        count: expCount,
        amount: expAmt,
        title: 'Pending Expense Approvals',
        titleAr: 'مصروفات بانتظار الاعتماد',
        description: `${expCount} expense(s) awaiting financial approval.`,
        descriptionAr: `${expCount} مصروف تشغيلي بانتظار الاعتماد المالي.`,
        targetModule: 'expenses',
        canNavigate: this.hasAnyPerm(actor, ['expenses:view']),
      });
    }

    if (openShifts.length > 0) {
      const stale = openShifts.some(
        (s) => now.getTime() - new Date(s.openedAt).getTime() > 12 * 3_600_000
      );
      alerts.push({
        id: 'unclosed-cash-shifts',
        type: 'UNCLOSED_CASH_SHIFTS',
        severity: stale ? 'danger' : 'info',
        count: openShifts.length,
        title: stale ? 'Overdue Unclosed Cash Shifts' : 'Active Open Cash Shifts',
        titleAr: stale ? 'ورديات خزينة مفتوحة متأخرة' : 'ورديات خزينة مفتوحة',
        description: `${openShifts.length} cash shift(s) currently open in this branch.`,
        descriptionAr: `${openShifts.length} وردية خزينة مفتوحة حالياً وتحتاج إغلاقاً عند انتهاء الدوام.`,
        targetModule: 'pos',
        canNavigate: this.hasAnyPerm(actor, ['pos:view', 'cash_shifts:view']),
      });
    }

    if (unpaidPurchaseInvs.length > 0) {
      let remainingPayable = new Decimal(0);
      let overdueCount = 0;
      let dueSoonCount = 0;
      for (const inv of unpaidPurchaseInvs) {
        const rem = new Decimal(inv.totalAmount.toString()).minus(inv.paidAmount.toString());
        if (rem.gt(0)) {
          remainingPayable = remainingPayable.plus(rem);
          if (inv.dueDate && inv.dueDate < now) overdueCount++;
          else if (inv.dueDate && inv.dueDate <= nextSevenDays) dueSoonCount++;
        }
      }
      if (remainingPayable.gt(0)) {
        alerts.push({
          id: 'supplier-payment-reminders',
          type: 'SUPPLIER_PAYMENT_REMINDER',
          severity: overdueCount > 0 ? 'danger' : dueSoonCount > 0 ? 'warning' : 'info',
          count: unpaidPurchaseInvs.length,
          amount: dMoney(remainingPayable).toNumber(),
          title: 'Supplier Payment Reminders',
          titleAr: 'تذكيرات سداد الموردين',
          description: `${unpaidPurchaseInvs.length} open invoice(s) (${overdueCount} overdue).`,
          descriptionAr: `${unpaidPurchaseInvs.length} فاتورة مورد غير مسددة بالكامل (${overdueCount} متأخرة).`,
          targetModule: 'suppliers',
          canNavigate: this.hasAnyPerm(actor, ['suppliers:view']),
        });
      }
    }

    const unusualReturns = recentReturns.filter((r) => {
      const invGrand = Number(r.salesInvoice?.grandTotal ?? 0);
      const isLargeRatio = invGrand > 0 && Number(r.refundTotal) >= invGrand * 0.5;
      const hasDamaged = r.items.some((i) => i.disposition !== 'RESELLABLE');
      return isLargeRatio || hasDamaged;
    });
    if (unusualReturns.length > 0) {
      const unusualAmt = dMoney(
        unusualReturns.reduce((s, r) => s.plus(r.refundTotal.toString()), new Decimal(0))
      ).toNumber();
      alerts.push({
        id: 'unusual-sales-returns',
        type: 'UNUSUAL_SALES_RETURNS',
        severity: 'warning',
        count: unusualReturns.length,
        amount: unusualAmt,
        title: 'Unusual / High-Value Sales Returns (7d)',
        titleAr: 'مرتجعات مبيعات غير اعتيادية (٧ أيام)',
        description: `${unusualReturns.length} recent return(s) exceeded 50% of invoice value or were marked damaged/quarantined.`,
        descriptionAr: `${unusualReturns.length} مرتجعاً خلال ٧ أيام تتجاوز ٥٠٪ من الفاتورة أو سجلت تالفة/محجوزة.`,
        targetModule: 'revenue',
        canNavigate: this.hasAnyPerm(actor, ['revenue:view', 'revenues:view']),
      });
    }

    if (varianceShifts.length > 0) {
      alerts.push({
        id: 'cash-shift-variances',
        type: 'SHIFT_VARIANCE_WARNING',
        severity: 'danger',
        count: varianceShifts.length,
        title: 'Recent Cash Shift Variances (7d)',
        titleAr: 'فروقات إغلاق الخزينة (٧ أيام)',
        description: `${varianceShifts.length} closed cash shift(s) recorded non-zero cash count variance.`,
        descriptionAr: `${varianceShifts.length} وردية مغلقة سجلت فرق عجز أو زيادة في الجرد النقدي.`,
        targetModule: 'reports',
        canNavigate: this.hasAnyPerm(actor, ['reports:view']),
      });
    }

    return alerts;
  }
}
