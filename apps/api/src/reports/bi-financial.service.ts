import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { FinancialReportsService } from '../finance/financial-reports.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  BiFilterQueryDto,
  ExportBiQueryDto,
  formatCsvWithBom,
  normalizeDateBounds,
} from './dto/reports.dto';
import { BiSalesProfitService } from './bi-sales-profit.service';
import { BiInventoryPurchasingService } from './bi-inventory-purchasing.service';

function n(v: unknown): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

@Injectable()
export class BiFinancialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phaseGFinanceReports: FinancialReportsService,
    private readonly salesProfitService: BiSalesProfitService,
    private readonly invPurchasingService: BiInventoryPurchasingService
  ) {}

  async getFinancialBiReport(actor: AuthenticatedUser, query: BiFilterQueryDto) {
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const cmParts: Prisma.Sql[] = [Prisma.sql`cs."storeId" = ${actor.storeId}::uuid`];
    if (fromDate) cmParts.push(Prisma.sql`cm."createdAt" >= ${fromDate}`);
    if (toDate) cmParts.push(Prisma.sql`cm."createdAt" <= ${toDate}`);
    if (query.userId) cmParts.push(Prisma.sql`cm."performedById" = ${query.userId}::uuid`);
    if (query.search?.trim()) {
      cmParts.push(Prisma.sql`cm."reason" ILIKE ${'%' + query.search.trim() + '%'}`);
    }

    const fmCashParts: Prisma.Sql[] = [
      Prisma.sql`fm."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`fm."channel" = 'CASH'::"FinancialChannel"`,
      Prisma.sql`fm."cashMovementId" IS NULL`,
    ];
    if (fromDate) fmCashParts.push(Prisma.sql`fm."occurredAt" >= ${fromDate}`);
    if (toDate) fmCashParts.push(Prisma.sql`fm."occurredAt" <= ${toDate}`);
    if (query.userId) fmCashParts.push(Prisma.sql`fm."performedById" = ${query.userId}::uuid`);
    if (query.search?.trim()) {
      fmCashParts.push(Prisma.sql`fm."notes" ILIKE ${'%' + query.search.trim() + '%'}`);
    }

    const expParts: Prisma.Sql[] = [
      Prisma.sql`e."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`(
        e."status" IN ('APPROVED'::"ExpenseStatus", 'PARTIALLY_PAID'::"ExpenseStatus", 'PAID'::"ExpenseStatus")
        OR (
          e."status" = 'CANCELLED'::"ExpenseStatus"
          AND (
            e."reversalOfId" IS NOT NULL
            OR EXISTS (SELECT 1 FROM "expenses" rev WHERE rev."reversalOfId" = e."id")
          )
        )
      )`,
    ];
    if (fromDate) expParts.push(Prisma.sql`e."expenseDate" >= ${fromDate}`);
    if (toDate) expParts.push(Prisma.sql`e."expenseDate" <= ${toDate}`);
    if (query.supplierId) expParts.push(Prisma.sql`e."supplierId" = ${query.supplierId}::uuid`);

    const revParts: Prisma.Sql[] = [
      Prisma.sql`re."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`re."status" IN ('APPROVED'::"RevenueStatus", 'REVERSED'::"RevenueStatus")`,
    ];
    if (fromDate) revParts.push(Prisma.sql`re."recognizedAt" >= ${fromDate}`);
    if (toDate) revParts.push(Prisma.sql`re."recognizedAt" <= ${toDate}`);
    if (query.customerId) revParts.push(Prisma.sql`re."customerId" = ${query.customerId}::uuid`);
    if (query.paymentMethodCode) {
      revParts.push(
        Prisma.sql`(re."paymentMethodCode" = ${query.paymentMethodCode.trim().toUpperCase()} OR re."sourceType" IN ('SALES_INVOICE', 'SALES_RETURN'))`
      );
    }

    const [
      balances,
      dailyCashRows,
      cashMovementRows,
      expenseCatRows,
      revenueCatRows,
      monthlySummaryRows,
      supplierLiabilityRows,
      refundRows,
    ] = await Promise.all([
      this.phaseGFinanceReports.getCashAndBankBalances(actor),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH all_cash AS (
          SELECT
            cm."createdAt" AS "ts",
            cm."type"::text AS "type",
            cm."amount" AS "amount",
            (cm."type" = 'OPENING_FLOAT'::"CashMovementType" AND cm."referenceId" IS NOT NULL AND cm."referenceId" = cm."cashShiftId") AS "isAddedOpening"
          FROM "cash_movements" cm
          JOIN "cash_shifts" cs ON cs."id" = cm."cashShiftId"
          WHERE ${Prisma.join(cmParts, ' AND ')}
          UNION ALL
          SELECT
            fm."occurredAt" AS "ts",
            CASE WHEN fm."direction" = 'IN'::"MovementDirection" THEN 'CASH_IN' ELSE 'CASH_OUT' END AS "type",
            fm."amount" AS "amount",
            false AS "isAddedOpening"
          FROM "financial_movements" fm
          WHERE ${Prisma.join(fmCashParts, ' AND ')}
        )
        SELECT
          DATE_TRUNC('day', ac."ts" AT TIME ZONE 'UTC') AS "dayDate",
          COALESCE(SUM(CASE WHEN ac."type" = 'OPENING_FLOAT' THEN ac."amount" ELSE 0 END), 0)::numeric(14,2) AS "openingFloats",
          COALESCE(SUM(CASE WHEN ac."isAddedOpening" THEN ac."amount" ELSE 0 END), 0)::numeric(14,2) AS "addedOpeningFloats",
          COALESCE(SUM(CASE WHEN ac."type" = 'CASH_SALE' THEN ac."amount" ELSE 0 END), 0)::numeric(14,2) AS "cashSales",
          COALESCE(SUM(CASE WHEN ac."type" = 'CASH_IN' THEN ac."amount" ELSE 0 END), 0)::numeric(14,2) AS "cashIn",
          COALESCE(SUM(CASE WHEN ac."type" = 'CASH_REFUND' THEN ac."amount" ELSE 0 END), 0)::numeric(14,2) AS "cashRefunds",
          COALESCE(SUM(CASE WHEN ac."type" = 'CASH_OUT' THEN ac."amount" ELSE 0 END), 0)::numeric(14,2) AS "cashOut"
        FROM all_cash ac
        GROUP BY 1
        ORDER BY 1 DESC
        LIMIT 60
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH all_cash_rows AS (
          SELECT
            cm."id"::text AS "id",
            cm."createdAt" AS "createdAt",
            cm."type"::text AS "type",
            cm."amount"::numeric(14,2) AS "amount",
            cm."reason" AS "reason",
            cm."performedById" AS "performedById"
          FROM "cash_movements" cm
          JOIN "cash_shifts" cs ON cs."id" = cm."cashShiftId"
          WHERE ${Prisma.join(cmParts, ' AND ')}
          UNION ALL
          SELECT
            fm."id"::text AS "id",
            fm."occurredAt" AS "createdAt",
            CASE WHEN fm."direction" = 'IN'::"MovementDirection" THEN 'CASH_IN' ELSE 'CASH_OUT' END AS "type",
            fm."amount"::numeric(14,2) AS "amount",
            fm."notes" AS "reason",
            fm."performedById" AS "performedById"
          FROM "financial_movements" fm
          WHERE ${Prisma.join(fmCashParts, ' AND ')}
        )
        SELECT
          acr."id",
          acr."createdAt",
          acr."type",
          acr."amount",
          acr."reason",
          u."fullName" AS "performedBy",
          u."fullNameAr" AS "performedByAr",
          COUNT(*) OVER()::int AS "totalRows"
        FROM all_cash_rows acr
        LEFT JOIN "users" u ON u."id" = acr."performedById"
        ORDER BY acr."createdAt" DESC
        LIMIT ${limit} OFFSET ${offset}
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          ec."id"::text AS "categoryId",
          ec."name",
          ec."nameAr",
          COUNT(e."id") FILTER (WHERE e."reversalOfId" IS NULL)::int AS "expenseCount",
          COALESCE(SUM(e."amount"), 0)::numeric(14,2) AS "totalAmount",
          COALESCE(SUM(e."paidAmount"), 0)::numeric(14,2) AS "paidAmount"
        FROM "expenses" e
        JOIN "expense_categories" ec ON ec."id" = e."categoryId"
        WHERE ${Prisma.join(expParts, ' AND ')}
        GROUP BY ec."id", ec."name", ec."nameAr"
        ORDER BY "totalAmount" DESC
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COALESCE(rc."id"::text, re."sourceType") AS "categoryKey",
          COALESCE(rc."name", re."sourceType") AS "name",
          COALESCE(rc."nameAr",
            CASE re."sourceType"
              WHEN 'SALES_INVOICE' THEN 'مبيعات نقاط البيع'
              WHEN 'SALES_RETURN' THEN 'مرتجعات نقاط البيع'
              ELSE re."sourceType"
            END
          ) AS "nameAr",
          re."sourceType",
          COUNT(*)::int AS "entryCount",
          COALESCE(SUM(re."netAmount"), 0)::numeric(14,2) AS "netAmount",
          COALESCE(SUM(re."taxAmount"), 0)::numeric(14,2) AS "taxAmount",
          COALESCE(SUM(re."grossAmount"), 0)::numeric(14,2) AS "grossAmount"
        FROM "revenue_entries" re
        LEFT JOIN "revenue_categories" rc ON rc."id" = re."revenueCategoryId"
        WHERE ${Prisma.join(revParts, ' AND ')}
        GROUP BY 1, 2, 3, re."sourceType"
        ORDER BY "netAmount" DESC
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH m_sales AS (
          SELECT
            DATE_TRUNC('month', si."createdAt" AT TIME ZONE 'UTC') AS "m",
            COALESCE(SUM(si."subtotal" - si."discountTotal"), 0)::numeric(14,2) AS "netSalesBeforeRet"
          FROM "sales_invoices" si
          WHERE si."storeId" = ${actor.storeId}::uuid AND si."status" <> 'CANCELLED'::"InvoiceStatus"
            ${fromDate ? Prisma.sql`AND si."createdAt" >= ${fromDate}` : Prisma.sql``}
            ${toDate ? Prisma.sql`AND si."createdAt" <= ${toDate}` : Prisma.sql``}
          GROUP BY 1
        ),
        m_cogs AS (
          SELECT
            DATE_TRUNC('month', si."createdAt" AT TIME ZONE 'UTC') AS "m",
            COALESCE(SUM(sii."quantity" * sii."unitCost"), 0)::numeric(14,4) AS "grossCogs"
          FROM "sales_invoice_items" sii
          JOIN "sales_invoices" si ON si."id" = sii."salesInvoiceId"
          WHERE si."storeId" = ${actor.storeId}::uuid AND si."status" <> 'CANCELLED'::"InvoiceStatus"
            ${fromDate ? Prisma.sql`AND si."createdAt" >= ${fromDate}` : Prisma.sql``}
            ${toDate ? Prisma.sql`AND si."createdAt" <= ${toDate}` : Prisma.sql``}
          GROUP BY 1
        ),
        m_ret AS (
          SELECT
            DATE_TRUNC('month', sr."createdAt" AT TIME ZONE 'UTC') AS "m",
            COALESCE(SUM(sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)), 0)::numeric(14,2) AS "retExVat",
            COALESCE(SUM(CASE WHEN sri."disposition" = 'RESELLABLE'::"ReturnDisposition" THEN sri."quantity" * sii."unitCost" ELSE 0 END), 0)::numeric(14,4) AS "retCogs"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
          JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
          WHERE sr."storeId" = ${actor.storeId}::uuid
            AND si."status" <> 'CANCELLED'::"InvoiceStatus"
            ${fromDate ? Prisma.sql`AND sr."createdAt" >= ${fromDate}` : Prisma.sql``}
            ${toDate ? Prisma.sql`AND sr."createdAt" <= ${toDate}` : Prisma.sql``}
          GROUP BY 1
        ),
        m_other_rev AS (
          SELECT
            DATE_TRUNC('month', re."recognizedAt" AT TIME ZONE 'UTC') AS "m",
            COALESCE(SUM(re."netAmount"), 0)::numeric(14,2) AS "otherRev"
          FROM "revenue_entries" re
          WHERE re."storeId" = ${actor.storeId}::uuid
            AND re."status" IN ('APPROVED'::"RevenueStatus", 'REVERSED'::"RevenueStatus")
            AND re."sourceType" NOT IN ('SALES_INVOICE', 'SALES_RETURN')
            ${fromDate ? Prisma.sql`AND re."recognizedAt" >= ${fromDate}` : Prisma.sql``}
            ${toDate ? Prisma.sql`AND re."recognizedAt" <= ${toDate}` : Prisma.sql``}
          GROUP BY 1
        ),
        m_exp AS (
          SELECT
            DATE_TRUNC('month', e."expenseDate" AT TIME ZONE 'UTC') AS "m",
            COALESCE(SUM(e."amount"), 0)::numeric(14,2) AS "opEx"
          FROM "expenses" e
          WHERE e."storeId" = ${actor.storeId}::uuid
            AND (
              e."status" IN ('APPROVED'::"ExpenseStatus", 'PARTIALLY_PAID'::"ExpenseStatus", 'PAID'::"ExpenseStatus")
              OR (
                e."status" = 'CANCELLED'::"ExpenseStatus"
                AND (
                  e."reversalOfId" IS NOT NULL
                  OR EXISTS (SELECT 1 FROM "expenses" rev WHERE rev."reversalOfId" = e."id")
                )
              )
            )
            ${fromDate ? Prisma.sql`AND e."expenseDate" >= ${fromDate}` : Prisma.sql``}
            ${toDate ? Prisma.sql`AND e."expenseDate" <= ${toDate}` : Prisma.sql``}
          GROUP BY 1
        ),
        months AS (
          SELECT "m" FROM m_sales
          UNION SELECT "m" FROM m_ret
          UNION SELECT "m" FROM m_other_rev
          UNION SELECT "m" FROM m_exp
        )
        SELECT
          mo."m" AS "monthDate",
          (COALESCE(ms."netSalesBeforeRet", 0) - COALESCE(mr."retExVat", 0))::numeric(14,2) AS "netSales",
          ROUND((COALESCE(mc."grossCogs", 0) - COALESCE(mr."retCogs", 0))::numeric, 2)::numeric(14,2) AS "cogs",
          COALESCE(mor."otherRev", 0)::numeric(14,2) AS "otherOperatingRevenue",
          COALESCE(me."opEx", 0)::numeric(14,2) AS "operatingExpenses"
        FROM months mo
        LEFT JOIN m_sales ms ON ms."m" = mo."m"
        LEFT JOIN m_cogs mc ON mc."m" = mo."m"
        LEFT JOIN m_ret mr ON mr."m" = mo."m"
        LEFT JOIN m_other_rev mor ON mor."m" = mo."m"
        LEFT JOIN m_exp me ON me."m" = mo."m"
        ORDER BY mo."m" DESC
        LIMIT 24
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH inv AS (
          SELECT pi."supplierId", COALESCE(SUM(pi."totalAmount"), 0)::numeric(14,2) AS "invoiced"
          FROM "purchase_invoices" pi
          WHERE pi."storeId" = ${actor.storeId}::uuid
          GROUP BY pi."supplierId"
        ),
        pay AS (
          SELECT sp."supplierId", COALESCE(SUM(sp."amount"), 0)::numeric(14,2) AS "paid"
          FROM "supplier_payments" sp
          WHERE sp."storeId" = ${actor.storeId}::uuid
          GROUP BY sp."supplierId"
        ),
        ret AS (
          SELECT pr."supplierId", COALESCE(SUM(pr."totalCredit"), 0)::numeric(14,2) AS "returned"
          FROM "purchase_returns" pr
          WHERE pr."storeId" = ${actor.storeId}::uuid
          GROUP BY pr."supplierId"
        )
        SELECT
          sup."id"::text AS "supplierId",
          sup."name",
          sup."nameAr",
          COALESCE(i."invoiced", 0)::numeric(14,2) AS "invoiced",
          COALESCE(p."paid", 0)::numeric(14,2) AS "paid",
          COALESCE(r."returned", 0)::numeric(14,2) AS "returned",
          (COALESCE(sup."openingBalance", 0) + COALESCE(i."invoiced", 0) - COALESCE(p."paid", 0) - COALESCE(r."returned", 0))::numeric(14,2) AS "storeBalance",
          sup."balance"::numeric(14,2) AS "directoryBalance"
        FROM "suppliers" sup
        LEFT JOIN inv i ON i."supplierId" = sup."id"
        LEFT JOIN pay p ON p."supplierId" = sup."id"
        LEFT JOIN ret r ON r."supplierId" = sup."id"
        WHERE sup."isArchived" = false
          AND (COALESCE(sup."openingBalance", 0) <> 0 OR i."supplierId" IS NOT NULL OR p."supplierId" IS NOT NULL OR r."supplierId" IS NOT NULL)
        ORDER BY "storeBalance" DESC
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          sr."refundMethodCode",
          COUNT(*)::int AS "returnsCount",
          COALESCE(SUM(sr."refundTotal"), 0)::numeric(14,2) AS "refundTotal"
        FROM "sales_returns" sr
        JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
        WHERE sr."storeId" = ${actor.storeId}::uuid
          AND si."status" <> 'CANCELLED'::"InvoiceStatus"
          ${fromDate ? Prisma.sql`AND sr."createdAt" >= ${fromDate}` : Prisma.sql``}
          ${toDate ? Prisma.sql`AND sr."createdAt" <= ${toDate}` : Prisma.sql``}
        GROUP BY sr."refundMethodCode"
        ORDER BY "refundTotal" DESC
      `),
    ]);

    const cmTotal = cashMovementRows[0]?.totalRows ?? 0;

    return {
      currency: 'EGP',
      balances: {
        physicalCashBalance: balances.physicalCashBalance,
        bankBalance: balances.bankBalance,
        bankInflows: balances.bankInflows,
        bankOutflows: balances.bankOutflows,
      },
      dailyCashSummary: dailyCashRows.map((d) => {
        // Include freshly deposited opening floats (referenceId === cashShiftId) in netChange,
        // while excluding carryover opening floats so carried-over drawer cash is not counted as new daily inflow.
        const addedOpening = n(d.addedOpeningFloats);
        const netChange = dMoney(
          new Decimal(addedOpening)
            .plus(n(d.cashSales))
            .plus(n(d.cashIn))
            .minus(n(d.cashRefunds))
            .minus(n(d.cashOut))
        ).toNumber();
        return {
          date: new Date(d.dayDate).toISOString().slice(0, 10),
          openingFloats: n(d.openingFloats),
          addedOpeningFloats: addedOpening,
          cashSales: n(d.cashSales),
          cashIn: n(d.cashIn),
          cashRefunds: n(d.cashRefunds),
          cashOut: n(d.cashOut),
          netChange,
        };
      }),
      cashMovements: {
        items: cashMovementRows.map((c) => ({
          id: c.id,
          createdAt: c.createdAt,
          type: c.type,
          amount: n(c.amount),
          reason: c.reason,
          performedBy: c.performedBy,
          performedByAr: c.performedByAr,
        })),
        meta: { page, limit, total: cmTotal },
      },
      expenseCategories: expenseCatRows.map((ec) => ({
        categoryId: ec.categoryId,
        name: ec.name,
        nameAr: ec.nameAr,
        expenseCount: n(ec.expenseCount),
        totalAmount: n(ec.totalAmount),
        paidAmount: n(ec.paidAmount),
      })),
      revenueCategories: revenueCatRows.map((rc) => ({
        categoryKey: rc.categoryKey,
        name: rc.name,
        nameAr: rc.nameAr,
        sourceType: rc.sourceType,
        entryCount: n(rc.entryCount),
        netAmount: n(rc.netAmount),
        taxAmount: n(rc.taxAmount),
        grossAmount: n(rc.grossAmount),
      })),
      monthlySummary: monthlySummaryRows.map((m) => {
        const netSales = n(m.netSales);
        const cogs = n(m.cogs);
        const grossProfit = dMoney(new Decimal(netSales).minus(cogs)).toNumber();
        const otherOp = n(m.otherOperatingRevenue);
        const opEx = n(m.operatingExpenses);
        const operatingResult = dMoney(new Decimal(grossProfit).plus(otherOp).minus(opEx)).toNumber();
        return {
          month: new Date(m.monthDate).toISOString().slice(0, 7),
          netSales,
          cogs,
          grossProfit,
          otherOperatingRevenue: otherOp,
          operatingExpenses: opEx,
          operatingResult,
        };
      }),
      supplierLiabilities: supplierLiabilityRows.map((sl) => ({
        supplierId: sl.supplierId,
        name: sl.name,
        nameAr: sl.nameAr,
        invoiced: n(sl.invoiced),
        paid: n(sl.paid),
        returned: n(sl.returned),
        storeBalance: n(sl.storeBalance),
        directoryBalance: n(sl.directoryBalance),
      })),
      refundAnalysis: refundRows.map((r) => ({
        methodCode: r.refundMethodCode,
        returnsCount: n(r.returnsCount),
        refundTotal: n(r.refundTotal),
      })),
    };
  }

  async getFilterOptions(actor: AuthenticatedUser) {
    const [categories, brands, products, suppliers, customers, paymentMethods, users] =
      await Promise.all([
        this.prisma.category.findMany({
          where: { isActive: true },
          select: { id: true, code: true, name: true, nameAr: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.brand.findMany({
          where: { isActive: true },
          select: { id: true, name: true, nameAr: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.product.findMany({
          where: { isArchived: false },
          select: { id: true, name: true, nameAr: true },
          orderBy: { name: 'asc' },
          take: 250,
        }),
        this.prisma.supplier.findMany({
          where: { isArchived: false },
          select: { id: true, name: true, nameAr: true },
          orderBy: { name: 'asc' },
          take: 200,
        }),
        this.prisma.customer.findMany({
          where: { isActive: true },
          select: { id: true, name: true, nameAr: true, phone: true },
          orderBy: { name: 'asc' },
          take: 200,
        }),
        this.prisma.paymentMethod.findMany({
          where: { isActive: true },
          select: { code: true, name: true, nameAr: true },
          orderBy: { code: 'asc' },
        }),
        this.prisma.user.findMany({
          where: { storeId: actor.storeId, isActive: true },
          select: { id: true, fullName: true, fullNameAr: true },
          orderBy: { fullName: 'asc' },
        }),
      ]);

    return {
      categories,
      brands,
      products,
      suppliers,
      customers,
      paymentMethods,
      users,
    };
  }

  async exportBiCsv(actor: AuthenticatedUser, query: ExportBiQueryDto): Promise<string> {
    const section = query.section ?? 'sales-breakdown';
    const exportQuery = { ...query, page: 1, limit: 100 };

    if (section === 'sales-series') {
      const data = await this.salesProfitService.getSalesAnalytics(actor, exportQuery);
      return formatCsvWithBom(
        ['Period', 'Invoices', 'Returns', 'Gross Sales (EGP)', 'Discounts (EGP)', 'Returns Ex-VAT (EGP)', 'Net Sales (EGP)', 'VAT (EGP)', 'Avg Invoice (EGP)'],
        data.timeSeries.map((r) => [
          r.period,
          r.invoicesCount,
          r.returnsCount,
          r.grossSales,
          r.discounts,
          r.returnsExVat,
          r.netSales,
          r.taxCollected,
          r.averageInvoiceValue,
        ])
      );
    }

    if (section === 'sales-breakdown' || section === 'profitability') {
      const data = await this.salesProfitService.getProfitabilityReport(actor, exportQuery);
      return formatCsvWithBom(
        ['Name (EN)', 'الاسم (AR)', 'Invoices', 'Units Sold', 'Units Returned', 'Gross Sales (EGP)', 'Discounts (EGP)', 'Returns Ex-VAT (EGP)', 'Net Sales (EGP)', 'Historical COGS (EGP)', 'Gross Profit (EGP)', 'Margin (%)'],
        data.breakdown.items.map((r) => [
          r.label,
          r.labelAr,
          r.invoicesCount,
          r.unitsSold,
          r.unitsReturned,
          r.grossSales,
          r.discounts,
          r.returnsExVat,
          r.netSales,
          r.cogs,
          r.grossProfit,
          r.grossMarginPct,
        ])
      );
    }

    if (section === 'inventory') {
      const data = await this.invPurchasingService.getInventoryReport(actor, exportQuery);
      return formatCsvWithBom(
        ['SKU', 'Product (EN)', 'المنتج (AR)', 'Category', 'On Hand', 'Reserved', 'Damaged', 'Quarantined', 'MWAC (EGP)', 'Valuation (EGP)', 'Days Since Last Sale', 'Days Since Last Inbound', 'Velocity'],
        data.items.map((r) => [
          r.sku,
          r.productName,
          r.productNameAr,
          r.categoryName,
          r.quantity,
          r.reservedQty,
          r.damagedQty,
          r.quarantinedQty,
          r.averageCost,
          r.valuation,
          r.daysSinceLastSale ?? '',
          r.daysSinceLastInbound ?? '',
          r.velocityClassification,
        ])
      );
    }

    if (section === 'inventory-movements') {
      const data = await this.invPurchasingService.getInventoryMovementsReport(actor, exportQuery);
      return formatCsvWithBom(
        ['Date', 'Type', 'SKU', 'Product (EN)', 'المنتج (AR)', 'Qty Delta', 'Unit Cost (EGP)', 'Prev Balance', 'New Balance', 'Notes'],
        data.items.map((r) => [
          new Date(r.createdAt).toISOString(),
          r.type,
          r.sku,
          r.productName,
          r.productNameAr,
          r.quantityDelta,
          r.unitCost,
          r.previousBalance,
          r.newBalance,
          r.notes ?? '',
        ])
      );
    }

    if (section === 'purchasing') {
      const data = await this.invPurchasingService.getPurchasingReport(actor, exportQuery);
      const rows = data.items.map((r) => Object.values(r) as (string | number | null)[]);
      const headers = data.items[0] ? Object.keys(data.items[0]) : ['Record'];
      return formatCsvWithBom(headers, rows);
    }

    if (section === 'customers') {
      const data = await this.invPurchasingService.getCustomerReport(actor, exportQuery);
      return formatCsvWithBom(
        ['Customer (EN)', 'العميل (AR)', 'Phone', 'Tier', 'Invoices', 'Net Spend (EGP)', 'Avg Purchase (EGP)', 'Returning'],
        data.items.map((r) => [
          r.name,
          r.nameAr,
          r.phone,
          r.tier,
          r.invoicesCount,
          r.netSpend,
          r.avgPurchaseValue,
          r.isReturning ? 'YES' : 'NO',
        ])
      );
    }

    const fin = await this.getFinancialBiReport(actor, exportQuery);
    if (section === 'financial-expenses') {
      return formatCsvWithBom(
        ['Category (EN)', 'الفئة (AR)', 'Count', 'Total Approved (EGP)', 'Paid Amount (EGP)'],
        fin.expenseCategories.map((r) => [r.name, r.nameAr, r.expenseCount, r.totalAmount, r.paidAmount])
      );
    }
    if (section === 'financial-revenues') {
      return formatCsvWithBom(
        ['Category (EN)', 'الفئة (AR)', 'Source Type', 'Count', 'Net (EGP)', 'VAT (EGP)', 'Gross (EGP)'],
        fin.revenueCategories.map((r) => [
          r.name,
          r.nameAr,
          r.sourceType,
          r.entryCount,
          r.netAmount,
          r.taxAmount,
          r.grossAmount,
        ])
      );
    }
    if (section === 'cash-movements') {
      return formatCsvWithBom(
        ['Date', 'Type', 'Amount (EGP)', 'Reason', 'User'],
        fin.cashMovements.items.map((r) => [
          new Date(r.createdAt).toISOString(),
          r.type,
          r.amount,
          r.reason ?? '',
          r.performedBy ?? '',
        ])
      );
    }

    return formatCsvWithBom(
      ['Refund Method', 'Returns Count', 'Refund Total (EGP)'],
      fin.refundAnalysis.map((r) => [r.methodCode, r.returnsCount, r.refundTotal])
    );
  }
}
