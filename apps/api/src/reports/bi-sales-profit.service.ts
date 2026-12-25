import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  BiFilterQueryDto,
  computeProfitabilityStatement,
  normalizeDateBounds,
} from './dto/reports.dto';

function n(v: unknown): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

@Injectable()
export class BiSalesProfitService {
  constructor(private readonly prisma: PrismaService) {}

  private buildSalesWhereClauses(
    actor: AuthenticatedUser,
    query: BiFilterQueryDto
  ): {
    invoiceWhere: Prisma.Sql;
    itemWhere: Prisma.Sql;
    returnWhere: Prisma.Sql;
    returnItemWhere: Prisma.Sql;
    hasItemFilter: boolean;
  } {
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
    const invParts: Prisma.Sql[] = [
      Prisma.sql`si."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`si."status" <> 'CANCELLED'::"InvoiceStatus"`,
    ];
    if (fromDate) invParts.push(Prisma.sql`si."createdAt" >= ${fromDate}`);
    if (toDate) invParts.push(Prisma.sql`si."createdAt" <= ${toDate}`);
    if (query.customerId) invParts.push(Prisma.sql`si."customerId" = ${query.customerId}::uuid`);
    if (query.userId) invParts.push(Prisma.sql`si."cashierId" = ${query.userId}::uuid`);
    if (query.paymentMethodCode) {
      const code = query.paymentMethodCode.trim().toUpperCase();
      invParts.push(
        Prisma.sql`EXISTS (
          SELECT 1 FROM "payments" pay
          JOIN "payment_methods" pm ON pm."id" = pay."paymentMethodId"
          WHERE pay."salesInvoiceId" = si."id" AND pay."isRefund" = false AND pm."code" = ${code}
        )`
      );
    }

    const itemParts: Prisma.Sql[] = [];
    if (query.productId) itemParts.push(Prisma.sql`p."id" = ${query.productId}::uuid`);
    if (query.categoryId) itemParts.push(Prisma.sql`p."categoryId" = ${query.categoryId}::uuid`);
    if (query.brandId) itemParts.push(Prisma.sql`p."brandId" = ${query.brandId}::uuid`);
    if (query.search?.trim()) {
      const like = `%${query.search.trim()}%`;
      itemParts.push(
        Prisma.sql`(p."name" ILIKE ${like} OR p."nameAr" ILIKE ${like} OR pv."sku" ILIKE ${like})`
      );
    }

    const hasItemFilter = itemParts.length > 0;
    if (hasItemFilter) {
      invParts.push(
        Prisma.sql`EXISTS (
          SELECT 1 FROM "sales_invoice_items" sii_f
          JOIN "product_variants" pv ON pv."id" = sii_f."variantId"
          JOIN "products" p ON p."id" = pv."productId"
          WHERE sii_f."salesInvoiceId" = si."id" AND ${Prisma.join(itemParts, ' AND ')}
        )`
      );
    }

    const retParts: Prisma.Sql[] = [
      Prisma.sql`sr."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`si."status" <> 'CANCELLED'::"InvoiceStatus"`,
    ];
    if (fromDate) retParts.push(Prisma.sql`sr."createdAt" >= ${fromDate}`);
    if (toDate) retParts.push(Prisma.sql`sr."createdAt" <= ${toDate}`);
    if (query.customerId) retParts.push(Prisma.sql`sr."customerId" = ${query.customerId}::uuid`);
    if (query.userId) retParts.push(Prisma.sql`si."cashierId" = ${query.userId}::uuid`);
    if (query.paymentMethodCode) {
      const code = query.paymentMethodCode.trim().toUpperCase();
      retParts.push(Prisma.sql`sr."refundMethodCode" = ${code}`);
    }
    if (hasItemFilter) {
      retParts.push(
        Prisma.sql`EXISTS (
          SELECT 1 FROM "sales_return_items" sri_f
          JOIN "product_variants" pv ON pv."id" = sri_f."variantId"
          JOIN "products" p ON p."id" = pv."productId"
          WHERE sri_f."salesReturnId" = sr."id" AND ${Prisma.join(itemParts, ' AND ')}
        )`
      );
    }

    return {
      invoiceWhere: Prisma.join(invParts, ' AND '),
      itemWhere: itemParts.length > 0 ? Prisma.join(itemParts, ' AND ') : Prisma.sql`TRUE`,
      returnWhere: Prisma.join(retParts, ' AND '),
      returnItemWhere: itemParts.length > 0 ? Prisma.join(itemParts, ' AND ') : Prisma.sql`TRUE`,
      hasItemFilter,
    };
  }

  async getSalesAnalytics(actor: AuthenticatedUser, query: BiFilterQueryDto) {
    const { invoiceWhere, itemWhere, returnWhere, returnItemWhere, hasItemFilter } =
      this.buildSalesWhereClauses(actor, query);

    const truncUnit =
      query.granularity === 'monthly'
        ? Prisma.sql`'month'`
        : query.granularity === 'weekly'
        ? Prisma.sql`'week'`
        : Prisma.sql`'day'`;

    // 1. Line-accurate Summary KPIs (handles invoice vs product/category/brand filters consistently)
    const [salesAggRows, returnAggRows, timeSeriesRows, returnMethodRows, dispositionRows] =
      await Promise.all([
        this.prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT
            COUNT(DISTINCT si."id")::int AS "invoicesCount",
            COUNT(DISTINCT CASE WHEN sii."discountAmount" > 0 THEN si."id" END)::int AS "discountedInvoicesCount",
            COALESCE(SUM(sii."quantity" * sii."unitPrice"), 0)::numeric(14,2) AS "grossSales",
            COALESCE(SUM(sii."discountAmount"), 0)::numeric(14,2) AS "discounts",
            COALESCE(SUM(sii."taxAmount"), 0)::numeric(14,2) AS "taxCollected",
            COALESCE(SUM(sii."lineTotal" - sii."taxAmount"), 0)::numeric(14,2) AS "netBeforeReturns",
            COALESCE(SUM(sii."quantity" * sii."unitCost"), 0)::numeric(14,4) AS "grossCogs"
          FROM "sales_invoices" si
          JOIN "sales_invoice_items" sii ON sii."salesInvoiceId" = si."id"
          JOIN "product_variants" pv ON pv."id" = sii."variantId"
          JOIN "products" p ON p."id" = pv."productId"
          WHERE ${invoiceWhere} AND ${itemWhere}
        `),
        this.prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT
            COUNT(DISTINCT sr."id")::int AS "returnsCount",
            COALESCE(SUM(sri."refundAmount"), 0)::numeric(14,2) AS "refundsTotal",
            COALESCE(SUM(ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)), 0)::numeric(14,2) AS "returnTax",
            COALESCE(SUM(
              sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)
            ), 0)::numeric(14,2) AS "returnsExVat",
            COALESCE(SUM(
              CASE WHEN sri."disposition" = 'RESELLABLE'::"ReturnDisposition"
                THEN sri."quantity" * sii."unitCost" ELSE 0 END
            ), 0)::numeric(14,4) AS "returnedResellableCogs"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
          JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
          JOIN "product_variants" pv ON pv."id" = sri."variantId"
          JOIN "products" p ON p."id" = pv."productId"
          WHERE ${returnWhere} AND ${returnItemWhere}
        `),
        this.prisma.$queryRaw<any[]>(Prisma.sql`
          WITH inv_periods AS (
            SELECT
              DATE_TRUNC(${truncUnit}, si."createdAt" AT TIME ZONE 'UTC') AS "periodDate",
              COUNT(DISTINCT si."id")::int AS "invoicesCount",
              COALESCE(SUM(sii."quantity" * sii."unitPrice"), 0)::numeric(14,2) AS "grossSales",
              COALESCE(SUM(sii."discountAmount"), 0)::numeric(14,2) AS "discounts",
              COALESCE(SUM(sii."taxAmount"), 0)::numeric(14,2) AS "taxCollected"
            FROM "sales_invoices" si
            JOIN "sales_invoice_items" sii ON sii."salesInvoiceId" = si."id"
            JOIN "product_variants" pv ON pv."id" = sii."variantId"
            JOIN "products" p ON p."id" = pv."productId"
            WHERE ${invoiceWhere} AND ${itemWhere}
            GROUP BY 1
          ),
          ret_periods AS (
            SELECT
              DATE_TRUNC(${truncUnit}, sr."createdAt" AT TIME ZONE 'UTC') AS "periodDate",
              COUNT(DISTINCT sr."id")::int AS "returnsCount",
              COALESCE(SUM(ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)), 0)::numeric(14,2) AS "returnTax",
              COALESCE(SUM(
                sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)
              ), 0)::numeric(14,2) AS "returnsExVat",
              COALESCE(SUM(sri."refundAmount"), 0)::numeric(14,2) AS "refundsTotal"
            FROM "sales_returns" sr
            JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
            JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
            JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
            JOIN "product_variants" pv ON pv."id" = sri."variantId"
            JOIN "products" p ON p."id" = pv."productId"
            WHERE ${returnWhere} AND ${returnItemWhere}
            GROUP BY 1
          )
          SELECT
            COALESCE(i."periodDate", r."periodDate") AS "periodDate",
            COALESCE(i."invoicesCount", 0)::int AS "invoicesCount",
            COALESCE(r."returnsCount", 0)::int AS "returnsCount",
            COALESCE(i."grossSales", 0)::numeric(14,2) AS "grossSales",
            COALESCE(i."discounts", 0)::numeric(14,2) AS "discounts",
            COALESCE(r."returnsExVat", 0)::numeric(14,2) AS "returnsExVat",
            COALESCE(r."refundsTotal", 0)::numeric(14,2) AS "refundsTotal",
            (COALESCE(i."taxCollected", 0) - COALESCE(r."returnTax", 0))::numeric(14,2) AS "taxCollected",
            (COALESCE(i."grossSales", 0) - COALESCE(i."discounts", 0) - COALESCE(r."returnsExVat", 0))::numeric(14,2) AS "netSales"
          FROM inv_periods i
          FULL OUTER JOIN ret_periods r ON r."periodDate" = i."periodDate"
          ORDER BY 1 ASC
        `),
        this.prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT
            sr."refundMethodCode" AS "refundMethodCode",
            COUNT(*)::int AS "returnsCount",
            COALESCE(SUM(sr."refundTotal"), 0)::numeric(14,2) AS "refundTotal"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          WHERE ${returnWhere}
          GROUP BY sr."refundMethodCode"
          ORDER BY "refundTotal" DESC
        `),
        this.prisma.$queryRaw<any[]>(Prisma.sql`
          SELECT
            sri."disposition"::text AS "disposition",
            COALESCE(SUM(sri."quantity"), 0)::int AS "quantity",
            COALESCE(SUM(sri."refundAmount"), 0)::numeric(14,2) AS "refundAmount"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
          JOIN "product_variants" pv ON pv."id" = sri."variantId"
          JOIN "products" p ON p."id" = pv."productId"
          WHERE ${returnWhere} AND ${returnItemWhere}
          GROUP BY sri."disposition"
        `),
      ]);

    const sa = salesAggRows[0] ?? {};
    const ra = returnAggRows[0] ?? {};

    const invoicesCount = n(sa.invoicesCount);
    const grossSales = dMoney(n(sa.grossSales));
    const discounts = dMoney(n(sa.discounts));
    const returnsExVat = dMoney(n(ra.returnsExVat));
    const returnTax = dMoney(n(ra.returnTax ?? 0));
    const netSales = dMoney(grossSales.minus(discounts).minus(returnsExVat));
    const taxCollected = dMoney(n(sa.taxCollected)).minus(returnTax);
    const avgInvoiceValue = invoicesCount > 0 ? dMoney(netSales.div(invoicesCount)).toNumber() : 0;
    const discountRatePct = grossSales.gt(0)
      ? discounts.div(grossSales).mul(100).toDecimalPlaces(2).toNumber()
      : 0;
    const returnRatePct = grossSales.minus(discounts).gt(0)
      ? returnsExVat
          .div(grossSales.minus(discounts))
          .mul(100)
          .toDecimalPlaces(2)
          .toNumber()
      : 0;

    // 2. Paginated breakdown dimension
    const breakdown = await this.getSalesBreakdown(actor, query, {
      invoiceWhere,
      itemWhere,
      returnWhere,
      returnItemWhere,
      hasItemFilter,
    });

    return {
      currency: 'EGP',
      granularity: query.granularity ?? 'daily',
      summary: {
        invoicesCount,
        discountedInvoicesCount: n(sa.discountedInvoicesCount),
        returnsCount: n(ra.returnsCount),
        grossSales: grossSales.toNumber(),
        discounts: discounts.toNumber(),
        discountRatePct,
        returnsExVat: returnsExVat.toNumber(),
        refundsTotal: dMoney(n(ra.refundsTotal)).toNumber(),
        returnRatePct,
        netSales: netSales.toNumber(),
        taxCollected: taxCollected.toNumber(),
        averageInvoiceValue: avgInvoiceValue,
      },
      timeSeries: timeSeriesRows.map((row) => {
        const cnt = n(row.invoicesCount);
        const net = n(row.netSales);
        return {
          period: row.periodDate ? new Date(row.periodDate).toISOString().slice(0, 10) : '',
          invoicesCount: cnt,
          returnsCount: n(row.returnsCount),
          grossSales: n(row.grossSales),
          discounts: n(row.discounts),
          returnsExVat: n(row.returnsExVat),
          refundsTotal: n(row.refundsTotal),
          taxCollected: n(row.taxCollected),
          netSales: net,
          averageInvoiceValue: cnt > 0 ? dMoney(new Decimal(net).div(cnt)).toNumber() : 0,
        };
      }),
      refundAnalysis: {
        byMethod: returnMethodRows.map((r) => ({
          methodCode: r.refundMethodCode,
          returnsCount: n(r.returnsCount),
          refundTotal: n(r.refundTotal),
        })),
        byDisposition: dispositionRows.map((r) => ({
          disposition: r.disposition,
          quantity: n(r.quantity),
          refundAmount: n(r.refundAmount),
        })),
      },
      breakdown,
    };
  }

  private async getSalesBreakdown(
    _actor: AuthenticatedUser,
    query: BiFilterQueryDto,
    clauses: {
      invoiceWhere: Prisma.Sql;
      itemWhere: Prisma.Sql;
      returnWhere: Prisma.Sql;
      returnItemWhere: Prisma.Sql;
      hasItemFilter: boolean;
    }
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;
    const dir = query.sortDir === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const groupBy = query.groupBy ?? 'product';

    if (groupBy === 'paymentMethod') {
      const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
      const payParts: Prisma.Sql[] = [
        Prisma.sql`si."storeId" = ${_actor.storeId}::uuid`,
        Prisma.sql`si."status" <> 'CANCELLED'::"InvoiceStatus"`,
      ];
      if (fromDate) payParts.push(Prisma.sql`pay."createdAt" >= ${fromDate}`);
      if (toDate) payParts.push(Prisma.sql`pay."createdAt" <= ${toDate}`);
      if (query.customerId) payParts.push(Prisma.sql`si."customerId" = ${query.customerId}::uuid`);
      if (query.userId) payParts.push(Prisma.sql`si."cashierId" = ${query.userId}::uuid`);
      if (query.paymentMethodCode) {
        payParts.push(Prisma.sql`pm."code" = ${query.paymentMethodCode.trim().toUpperCase()}`);
      }
      if (clauses.hasItemFilter) {
        payParts.push(
          Prisma.sql`EXISTS (
            SELECT 1 FROM "sales_invoice_items" sii_f
            JOIN "product_variants" pv ON pv."id" = sii_f."variantId"
            JOIN "products" p ON p."id" = pv."productId"
            WHERE sii_f."salesInvoiceId" = si."id" AND ${clauses.itemWhere}
          )`
        );
      }
      const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          pm."code" AS "key",
          pm."name" AS "label",
          pm."nameAr" AS "labelAr",
          COUNT(DISTINCT si."id")::int AS "invoicesCount",
          COALESCE(SUM(CASE WHEN pay."isRefund" = false THEN pay."amount" ELSE 0 END), 0)::numeric(14,2) AS "collectedTotal",
          COALESCE(SUM(CASE WHEN pay."isRefund" = true THEN pay."amount" ELSE 0 END), 0)::numeric(14,2) AS "refundedTotal",
          COALESCE(SUM(CASE WHEN pay."isRefund" = false THEN pay."amount" ELSE -pay."amount" END), 0)::numeric(14,2) AS "netSales",
          COUNT(*) OVER()::int AS "totalRows"
        FROM "payments" pay
        JOIN "payment_methods" pm ON pm."id" = pay."paymentMethodId"
        JOIN "sales_invoices" si ON si."id" = pay."salesInvoiceId"
        WHERE ${Prisma.join(payParts, ' AND ')}
        GROUP BY pm."code", pm."name", pm."nameAr"
        ORDER BY "netSales" ${dir}
        LIMIT ${limit} OFFSET ${offset}
      `);
      const total = rows[0]?.totalRows ?? 0;
      return {
        groupBy,
        items: rows.map((r) => ({
          key: r.key,
          label: r.label,
          labelAr: r.labelAr,
          invoicesCount: n(r.invoicesCount),
          unitsSold: 0,
          unitsReturned: 0,
          grossSales: n(r.collectedTotal),
          discounts: 0,
          returnsExVat: n(r.refundedTotal),
          netSales: n(r.netSales),
          cogs: 0,
          grossProfit: 0,
          grossMarginPct: 0,
        })),
        meta: { page, limit, total },
      };
    }

    // Shared group dimension mapping
    let keyCol: Prisma.Sql;
    let labelCol: Prisma.Sql;
    let labelArCol: Prisma.Sql;
    let extraJoinInv = Prisma.sql``;
    let extraJoinRet = Prisma.sql``;

    if (groupBy === 'category') {
      keyCol = Prisma.sql`cat."id"`;
      labelCol = Prisma.sql`cat."name"`;
      labelArCol = Prisma.sql`cat."nameAr"`;
      extraJoinInv = Prisma.sql`JOIN "categories" cat ON cat."id" = p."categoryId"`;
      extraJoinRet = extraJoinInv;
    } else if (groupBy === 'brand') {
      keyCol = Prisma.sql`COALESCE(b."id"::text, 'UNBRANDED')`;
      labelCol = Prisma.sql`COALESCE(b."name", 'Unbranded')`;
      labelArCol = Prisma.sql`COALESCE(b."nameAr", 'بدون علامة')`;
      extraJoinInv = Prisma.sql`LEFT JOIN "brands" b ON b."id" = p."brandId"`;
      extraJoinRet = extraJoinInv;
    } else if (groupBy === 'salesperson') {
      keyCol = Prisma.sql`u."id"`;
      labelCol = Prisma.sql`u."fullName"`;
      labelArCol = Prisma.sql`u."fullNameAr"`;
      extraJoinInv = Prisma.sql`JOIN "users" u ON u."id" = si."cashierId"`;
      extraJoinRet = extraJoinInv;
    } else {
      // product
      keyCol = Prisma.sql`p."id"`;
      labelCol = Prisma.sql`p."name"`;
      labelArCol = Prisma.sql`p."nameAr"`;
    }

    const orderCol =
      query.sortBy === 'unitsSold'
        ? Prisma.sql`"unitsSold"`
        : query.sortBy === 'grossProfit'
        ? Prisma.sql`"grossProfit"`
        : query.sortBy === 'discounts'
        ? Prisma.sql`"discounts"`
        : Prisma.sql`"netSales"`;

    const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
      WITH sold AS (
        SELECT
          ${keyCol}::text AS "key",
          ${labelCol} AS "label",
          ${labelArCol} AS "labelAr",
          COUNT(DISTINCT si."id")::int AS "invoicesCount",
          COALESCE(SUM(sii."quantity"), 0)::int AS "unitsSold",
          COALESCE(SUM(sii."quantity" * sii."unitPrice"), 0)::numeric(14,2) AS "grossSales",
          COALESCE(SUM(sii."discountAmount"), 0)::numeric(14,2) AS "discounts",
          COALESCE(SUM(sii."quantity" * sii."unitCost"), 0)::numeric(14,4) AS "grossCogs"
        FROM "sales_invoices" si
        JOIN "sales_invoice_items" sii ON sii."salesInvoiceId" = si."id"
        JOIN "product_variants" pv ON pv."id" = sii."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        ${extraJoinInv}
        WHERE ${clauses.invoiceWhere} AND ${clauses.itemWhere}
        GROUP BY 1, 2, 3
      ),
      ret AS (
        SELECT
          ${keyCol}::text AS "key",
          ${labelCol} AS "label",
          ${labelArCol} AS "labelAr",
          COALESCE(SUM(sri."quantity"), 0)::int AS "unitsReturned",
          COALESCE(SUM(
            sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)
          ), 0)::numeric(14,2) AS "returnsExVat",
          COALESCE(SUM(
            CASE WHEN sri."disposition" = 'RESELLABLE'::"ReturnDisposition"
              THEN sri."quantity" * sii."unitCost" ELSE 0 END
          ), 0)::numeric(14,4) AS "retCogs"
        FROM "sales_returns" sr
        JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
        JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
        JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
        JOIN "product_variants" pv ON pv."id" = sri."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        ${extraJoinRet}
        WHERE ${clauses.returnWhere} AND ${clauses.returnItemWhere}
        GROUP BY 1, 2, 3
      ),
      combined AS (
        SELECT
          COALESCE(s."key", r."key") AS "key",
          COALESCE(s."label", r."label") AS "label",
          COALESCE(s."labelAr", r."labelAr") AS "labelAr",
          COALESCE(s."invoicesCount", 0)::int AS "invoicesCount",
          COALESCE(s."unitsSold", 0)::int AS "unitsSold",
          COALESCE(r."unitsReturned", 0)::int AS "unitsReturned",
          COALESCE(s."grossSales", 0)::numeric(14,2) AS "grossSales",
          COALESCE(s."discounts", 0)::numeric(14,2) AS "discounts",
          COALESCE(r."returnsExVat", 0)::numeric(14,2) AS "returnsExVat",
          (COALESCE(s."grossSales", 0) - COALESCE(s."discounts", 0) - COALESCE(r."returnsExVat", 0))::numeric(14,2) AS "netSales",
          ROUND((COALESCE(s."grossCogs", 0) - COALESCE(r."retCogs", 0))::numeric, 2)::numeric(14,2) AS "cogs",
          ((COALESCE(s."grossSales", 0) - COALESCE(s."discounts", 0) - COALESCE(r."returnsExVat", 0))
            - ROUND((COALESCE(s."grossCogs", 0) - COALESCE(r."retCogs", 0))::numeric, 2))::numeric(14,2) AS "grossProfit"
        FROM sold s
        FULL OUTER JOIN ret r ON r."key" = s."key"
      )
      SELECT *, COUNT(*) OVER()::int AS "totalRows"
      FROM combined
      ORDER BY ${orderCol} ${dir}
      LIMIT ${limit} OFFSET ${offset}
    `);

    const total = rows[0]?.totalRows ?? 0;
    return {
      groupBy,
      items: rows.map((r) => {
        const net = n(r.netSales);
        const gp = n(r.grossProfit);
        return {
          key: r.key,
          label: r.label,
          labelAr: r.labelAr,
          invoicesCount: n(r.invoicesCount),
          unitsSold: n(r.unitsSold),
          unitsReturned: n(r.unitsReturned),
          grossSales: n(r.grossSales),
          discounts: n(r.discounts),
          returnsExVat: n(r.returnsExVat),
          netSales: net,
          cogs: n(r.cogs),
          grossProfit: gp,
          grossMarginPct:
            net > 0
              ? new Decimal(gp).div(net).mul(100).toDecimalPlaces(2).toNumber()
              : 0,
        };
      }),
      meta: { page, limit, total },
    };
  }

  async getProfitabilityReport(actor: AuthenticatedUser, query: BiFilterQueryDto) {
    const { invoiceWhere, itemWhere, returnWhere, returnItemWhere, hasItemFilter } =
      this.buildSalesWhereClauses(actor, query);
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);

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
      Prisma.sql`re."sourceType" NOT IN ('SALES_INVOICE', 'SALES_RETURN')`,
    ];
    if (fromDate) revParts.push(Prisma.sql`re."recognizedAt" >= ${fromDate}`);
    if (toDate) revParts.push(Prisma.sql`re."recognizedAt" <= ${toDate}`);
    if (query.customerId) revParts.push(Prisma.sql`re."customerId" = ${query.customerId}::uuid`);

    const [salesRows, returnRows, expRows, revRows, breakdown] = await Promise.all([
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COALESCE(SUM(sii."quantity" * sii."unitPrice"), 0)::numeric(14,2) AS "grossSales",
          COALESCE(SUM(sii."discountAmount"), 0)::numeric(14,2) AS "discounts",
          COALESCE(SUM(sii."quantity" * sii."unitCost"), 0)::numeric(14,4) AS "grossCogs"
        FROM "sales_invoices" si
        JOIN "sales_invoice_items" sii ON sii."salesInvoiceId" = si."id"
        JOIN "product_variants" pv ON pv."id" = sii."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        WHERE ${invoiceWhere} AND ${itemWhere}
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COALESCE(SUM(
            sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)
          ), 0)::numeric(14,2) AS "salesReturnsExVat",
          COALESCE(SUM(
            CASE WHEN sri."disposition" = 'RESELLABLE'::"ReturnDisposition"
              THEN sri."quantity" * sii."unitCost" ELSE 0 END
          ), 0)::numeric(14,4) AS "returnedResellableCogs"
        FROM "sales_returns" sr
        JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
        JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
        JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
        JOIN "product_variants" pv ON pv."id" = sri."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        WHERE ${returnWhere} AND ${returnItemWhere}
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT COALESCE(SUM(e."amount"), 0)::numeric(14,2) AS "operatingExpenses"
        FROM "expenses" e
        WHERE ${Prisma.join(expParts, ' AND ')}
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT COALESCE(SUM(re."netAmount"), 0)::numeric(14,2) AS "otherOperatingRevenue"
        FROM "revenue_entries" re
        WHERE ${Prisma.join(revParts, ' AND ')}
      `),
      this.getSalesBreakdown(
        actor,
        { ...query, groupBy: query.groupBy ?? 'product', sortBy: query.sortBy ?? 'grossProfit' },
        { invoiceWhere, itemWhere, returnWhere, returnItemWhere, hasItemFilter }
      ),
    ]);

    const s = salesRows[0] ?? {};
    const r = returnRows[0] ?? {};
    const e = expRows[0] ?? {};
    const rv = revRows[0] ?? {};

    const statement = computeProfitabilityStatement({
      grossSales: n(s.grossSales),
      discounts: n(s.discounts),
      salesReturnsExVat: n(r.salesReturnsExVat),
      grossCogs: n(s.grossCogs),
      returnedResellableCogs: n(r.returnedResellableCogs),
      otherOperatingRevenue: n(rv.otherOperatingRevenue),
      operatingExpenses: n(e.operatingExpenses),
    });

    return {
      currency: 'EGP',
      costBasis: 'HISTORICAL_SALE_SNAPSHOT_UNIT_COST',
      statement,
      breakdown,
    };
  }
}
