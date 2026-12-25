import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { BiFilterQueryDto, normalizeDateBounds } from './dto/reports.dto';

function n(v: unknown): number {
  if (v === null || v === undefined) return 0;
  return Number(v);
}

@Injectable()
export class BiInventoryPurchasingService {
  constructor(private readonly prisma: PrismaService) {}

  async getInventoryReport(actor: AuthenticatedUser, query: BiFilterQueryDto) {
    const slowDays = query.slowDays ?? 30;
    const deadDays = query.deadDays ?? 60;
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;
    const dir = query.sortDir === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const whereParts: Prisma.Sql[] = [
      Prisma.sql`ib."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`p."isArchived" = false`,
    ];
    if (query.productId) whereParts.push(Prisma.sql`p."id" = ${query.productId}::uuid`);
    if (query.categoryId) whereParts.push(Prisma.sql`p."categoryId" = ${query.categoryId}::uuid`);
    if (query.brandId) whereParts.push(Prisma.sql`p."brandId" = ${query.brandId}::uuid`);
    if (query.search?.trim()) {
      const like = `%${query.search.trim()}%`;
      whereParts.push(
        Prisma.sql`(pv."sku" ILIKE ${like} OR p."name" ILIKE ${like} OR p."nameAr" ILIKE ${like})`
      );
    }

    let statusFilterSql = Prisma.sql`TRUE`;
    if (query.stockStatus === 'LOW_STOCK') {
      statusFilterSql = Prisma.sql`e."quantity" > 0 AND e."quantity" <= e."reorderPoint"`;
    } else if (query.stockStatus === 'OUT_OF_STOCK') {
      statusFilterSql = Prisma.sql`e."quantity" <= 0`;
    } else if (query.stockStatus === 'DAMAGED_QUARANTINED') {
      statusFilterSql = Prisma.sql`(e."damagedQty" + e."quarantinedQty") > 0`;
    } else if (query.stockStatus === 'FAST_MOVING') {
      statusFilterSql = Prisma.sql`e."velocityClassification" = 'FAST_MOVING'`;
    } else if (query.stockStatus === 'SLOW_MOVING') {
      statusFilterSql = Prisma.sql`e."velocityClassification" = 'SLOW_MOVING'`;
    } else if (query.stockStatus === 'DEAD_STOCK') {
      statusFilterSql = Prisma.sql`e."velocityClassification" = 'DEAD_STOCK'`;
    }

    const sortCol =
      query.sortBy === 'quantity'
        ? Prisma.sql`"quantity"`
        : query.sortBy === 'daysSinceLastSale'
        ? Prisma.sql`COALESCE("daysSinceLastSale", 999999)`
        : query.sortBy === 'daysSinceLastInbound'
        ? Prisma.sql`COALESCE("daysSinceLastInbound", 999999)`
        : query.sortBy === 'unitsSoldWindow'
        ? Prisma.sql`"unitsSoldWindow"`
        : Prisma.sql`"valuation"`;

    const baseCte = Prisma.sql`
      WITH mov AS (
        SELECT
          im."variantId",
          MAX(im."createdAt") FILTER (
            WHERE im."type" IN (
              'OPENING_STOCK'::"InventoryMovementType",
              'PURCHASE_RECEIPT'::"InventoryMovementType",
              'ADJUSTMENT_IN'::"InventoryMovementType"
            )
          ) AS "lastInboundAt",
          MAX(im."createdAt") FILTER (
            WHERE im."type" = 'SALE'::"InventoryMovementType"
          ) AS "lastSaleAt",
          COALESCE(SUM(
            CASE
              WHEN im."type" = 'SALE'::"InventoryMovementType"
                AND im."createdAt" >= NOW() - (${slowDays}::int * INTERVAL '1 day')
              THEN ABS(im."quantityDelta") ELSE 0
            END
          ), 0)::int AS "unitsSoldWindow"
        FROM "inventory_movements" im
        WHERE im."storeId" = ${actor.storeId}::uuid
        GROUP BY im."variantId"
      ),
      enriched AS (
        SELECT
          ib."variantId"::text AS "variantId",
          pv."productId"::text AS "productId",
          pv."sku",
          p."name" AS "productName",
          p."nameAr" AS "productNameAr",
          cat."name" AS "categoryName",
          cat."nameAr" AS "categoryNameAr",
          b."name" AS "brandName",
          b."nameAr" AS "brandNameAr",
          ib."quantity"::int AS "quantity",
          ib."reservedQty"::int AS "reservedQty",
          ib."damagedQty"::int AS "damagedQty",
          ib."quarantinedQty"::int AS "quarantinedQty",
          pv."reorderPoint"::int AS "reorderPoint",
          ib."averageCost"::numeric(14,4) AS "averageCost",
          ROUND((ib."quantity" * ib."averageCost")::numeric, 2)::numeric(14,2) AS "valuation",
          m."lastInboundAt",
          m."lastSaleAt",
          COALESCE(m."unitsSoldWindow", 0)::int AS "unitsSoldWindow",
          CASE WHEN m."lastInboundAt" IS NOT NULL
            THEN FLOOR(EXTRACT(EPOCH FROM (NOW() - m."lastInboundAt")) / 86400)::int
            ELSE NULL END AS "daysSinceLastInbound",
          CASE WHEN m."lastSaleAt" IS NOT NULL
            THEN FLOOR(EXTRACT(EPOCH FROM (NOW() - m."lastSaleAt")) / 86400)::int
            ELSE NULL END AS "daysSinceLastSale",
          CASE
            WHEN ib."quantity" <= 0 THEN 'OUT_OF_STOCK'
            WHEN m."lastSaleAt" IS NULL OR FLOOR(EXTRACT(EPOCH FROM (NOW() - m."lastSaleAt")) / 86400) >= ${deadDays} THEN 'DEAD_STOCK'
            WHEN FLOOR(EXTRACT(EPOCH FROM (NOW() - m."lastSaleAt")) / 86400) >= ${slowDays} THEN 'SLOW_MOVING'
            WHEN COALESCE(m."unitsSoldWindow", 0) > 0 THEN 'FAST_MOVING'
            ELSE 'SLOW_MOVING'
          END AS "velocityClassification"
        FROM "inventory_balances" ib
        JOIN "product_variants" pv ON pv."id" = ib."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        JOIN "categories" cat ON cat."id" = p."categoryId"
        LEFT JOIN "brands" b ON b."id" = p."brandId"
        LEFT JOIN mov m ON m."variantId" = ib."variantId"
        WHERE ${Prisma.join(whereParts, ' AND ')}
      )
    `;

    const [summaryRows, itemRows] = await Promise.all([
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        ${baseCte}
        SELECT
          COUNT(*)::int AS "totalSkus",
          COALESCE(SUM("quantity"), 0)::int AS "totalOnHand",
          COALESCE(SUM("reservedQty"), 0)::int AS "totalReserved",
          COALESCE(SUM("damagedQty"), 0)::int AS "totalDamaged",
          COALESCE(SUM("quarantinedQty"), 0)::int AS "totalQuarantined",
          COALESCE(SUM("valuation"), 0)::numeric(14,2) AS "totalValuation",
          COUNT(*) FILTER (WHERE "quantity" > 0 AND "quantity" <= "reorderPoint")::int AS "lowStockCount",
          COUNT(*) FILTER (WHERE "quantity" <= 0)::int AS "outOfStockCount",
          COUNT(*) FILTER (WHERE "damagedQty" + "quarantinedQty" > 0)::int AS "damagedQuarantinedSkus",
          COUNT(*) FILTER (WHERE "velocityClassification" = 'FAST_MOVING')::int AS "fastMovingCount",
          COUNT(*) FILTER (WHERE "velocityClassification" = 'SLOW_MOVING')::int AS "slowMovingCount",
          COUNT(*) FILTER (WHERE "velocityClassification" = 'DEAD_STOCK')::int AS "deadStockCount"
        FROM enriched
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        ${baseCte},
        filtered AS (
          SELECT * FROM enriched e WHERE ${statusFilterSql}
        )
        SELECT *, COUNT(*) OVER()::int AS "totalRows"
        FROM filtered
        ORDER BY ${sortCol} ${dir}, "variantId" ASC
        LIMIT ${limit} OFFSET ${offset}
      `),
    ]);

    const s = summaryRows[0] ?? {};
    const total = itemRows[0]?.totalRows ?? 0;

    return {
      currency: 'EGP',
      valuationMethod: 'MWAC',
      agingBasis: 'MOVEMENT_TIMESTAMPS_ONLY_NO_FIFO_LOTS',
      summary: {
        totalSkus: n(s.totalSkus),
        totalOnHand: n(s.totalOnHand),
        totalReserved: n(s.totalReserved),
        totalDamaged: n(s.totalDamaged),
        totalQuarantined: n(s.totalQuarantined),
        totalValuation: n(s.totalValuation),
        lowStockCount: n(s.lowStockCount),
        outOfStockCount: n(s.outOfStockCount),
        damagedQuarantinedSkus: n(s.damagedQuarantinedSkus),
        fastMovingCount: n(s.fastMovingCount),
        slowMovingCount: n(s.slowMovingCount),
        deadStockCount: n(s.deadStockCount),
      },
      items: itemRows.map((r) => ({
        variantId: r.variantId,
        productId: r.productId,
        sku: r.sku,
        productName: r.productName,
        productNameAr: r.productNameAr,
        categoryName: r.categoryName,
        categoryNameAr: r.categoryNameAr,
        brandName: r.brandName,
        brandNameAr: r.brandNameAr,
        quantity: n(r.quantity),
        reservedQty: n(r.reservedQty),
        damagedQty: n(r.damagedQty),
        quarantinedQty: n(r.quarantinedQty),
        reorderPoint: n(r.reorderPoint),
        averageCost: n(r.averageCost),
        valuation: n(r.valuation),
        lastInboundAt: r.lastInboundAt,
        lastSaleAt: r.lastSaleAt,
        daysSinceLastInbound: r.daysSinceLastInbound !== null ? n(r.daysSinceLastInbound) : null,
        daysSinceLastSale: r.daysSinceLastSale !== null ? n(r.daysSinceLastSale) : null,
        unitsSoldWindow: n(r.unitsSoldWindow),
        velocityClassification: r.velocityClassification,
      })),
      meta: { page, limit, total },
    };
  }

  async getInventoryMovementsReport(actor: AuthenticatedUser, query: BiFilterQueryDto) {
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const whereParts: Prisma.Sql[] = [Prisma.sql`im."storeId" = ${actor.storeId}::uuid`];
    if (fromDate) whereParts.push(Prisma.sql`im."createdAt" >= ${fromDate}`);
    if (toDate) whereParts.push(Prisma.sql`im."createdAt" <= ${toDate}`);
    if (query.productId) whereParts.push(Prisma.sql`p."id" = ${query.productId}::uuid`);
    if (query.categoryId) whereParts.push(Prisma.sql`p."categoryId" = ${query.categoryId}::uuid`);
    if (query.brandId) whereParts.push(Prisma.sql`p."brandId" = ${query.brandId}::uuid`);
    if (query.userId) whereParts.push(Prisma.sql`im."responsibleUserId" = ${query.userId}::uuid`);
    if (query.search?.trim()) {
      const like = `%${query.search.trim()}%`;
      whereParts.push(
        Prisma.sql`(pv."sku" ILIKE ${like} OR p."name" ILIKE ${like} OR im."referenceType" ILIKE ${like})`
      );
    }

    const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
      SELECT
        im."id"::text AS "id",
        im."createdAt",
        im."type"::text AS "type",
        pv."sku",
        p."name" AS "productName",
        p."nameAr" AS "productNameAr",
        im."quantityDelta"::int AS "quantityDelta",
        im."unitCost"::numeric(14,4) AS "unitCost",
        im."previousBalance"::int AS "previousBalance",
        im."newBalance"::int AS "newBalance",
        im."referenceType",
        im."notes",
        u."fullName" AS "performedBy",
        u."fullNameAr" AS "performedByAr",
        COUNT(*) OVER()::int AS "totalRows"
      FROM "inventory_movements" im
      JOIN "product_variants" pv ON pv."id" = im."variantId"
      JOIN "products" p ON p."id" = pv."productId"
      LEFT JOIN "users" u ON u."id" = im."responsibleUserId"
      WHERE ${Prisma.join(whereParts, ' AND ')}
      ORDER BY im."createdAt" DESC
      LIMIT ${limit} OFFSET ${offset}
    `);

    const total = rows[0]?.totalRows ?? 0;
    return {
      items: rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        type: r.type,
        sku: r.sku,
        productName: r.productName,
        productNameAr: r.productNameAr,
        quantityDelta: n(r.quantityDelta),
        unitCost: n(r.unitCost),
        previousBalance: n(r.previousBalance),
        newBalance: n(r.newBalance),
        referenceType: r.referenceType,
        notes: r.notes,
        performedBy: r.performedBy,
        performedByAr: r.performedByAr,
      })),
      meta: { page, limit, total },
    };
  }

  async getPurchasingReport(actor: AuthenticatedUser, query: BiFilterQueryDto) {
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;
    const view = query.purchasingView ?? 'suppliers';

    const poParts: Prisma.Sql[] = [
      Prisma.sql`po."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`po."status" <> 'CANCELLED'::"PurchaseOrderStatus"`,
    ];
    if (fromDate) poParts.push(Prisma.sql`po."createdAt" >= ${fromDate}`);
    if (toDate) poParts.push(Prisma.sql`po."createdAt" <= ${toDate}`);
    if (query.supplierId) poParts.push(Prisma.sql`po."supplierId" = ${query.supplierId}::uuid`);

    const invParts: Prisma.Sql[] = [Prisma.sql`pi."storeId" = ${actor.storeId}::uuid`];
    if (fromDate) invParts.push(Prisma.sql`pi."invoiceDate" >= ${fromDate}`);
    if (toDate) invParts.push(Prisma.sql`pi."invoiceDate" <= ${toDate}`);
    if (query.supplierId) invParts.push(Prisma.sql`pi."supplierId" = ${query.supplierId}::uuid`);

    const payParts: Prisma.Sql[] = [Prisma.sql`sp."storeId" = ${actor.storeId}::uuid`];
    if (fromDate) payParts.push(Prisma.sql`sp."paidAt" >= ${fromDate}`);
    if (toDate) payParts.push(Prisma.sql`sp."paidAt" <= ${toDate}`);
    if (query.supplierId) payParts.push(Prisma.sql`sp."supplierId" = ${query.supplierId}::uuid`);
    if (query.paymentMethodCode) {
      payParts.push(Prisma.sql`UPPER(sp."method") = ${query.paymentMethodCode.trim().toUpperCase()}`);
    }

    const retParts: Prisma.Sql[] = [Prisma.sql`pr."storeId" = ${actor.storeId}::uuid`];
    if (fromDate) retParts.push(Prisma.sql`pr."createdAt" >= ${fromDate}`);
    if (toDate) retParts.push(Prisma.sql`pr."createdAt" <= ${toDate}`);
    if (query.supplierId) retParts.push(Prisma.sql`pr."supplierId" = ${query.supplierId}::uuid`);

    const isAllTime = !fromDate && !toDate;
    const [poSummary, invSummary, paySummary, retSummary, openingBalSummary] = await Promise.all([
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          COUNT(DISTINCT po."id")::int AS "poCount",
          COALESCE(SUM(poi."orderedQty"), 0)::int AS "orderedQty",
          COALESCE(SUM(poi."receivedQty"), 0)::int AS "receivedQty",
          COALESCE(SUM(poi."orderedQty" * poi."unitCost"), 0)::numeric(14,2) AS "orderedValue"
        FROM "purchase_orders" po
        JOIN "purchase_order_items" poi ON poi."purchaseOrderId" = po."id"
        JOIN "product_variants" pv ON pv."id" = poi."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        WHERE ${Prisma.join(poParts, ' AND ')}
          ${query.productId ? Prisma.sql`AND p."id" = ${query.productId}::uuid` : Prisma.sql``}
          ${query.categoryId ? Prisma.sql`AND p."categoryId" = ${query.categoryId}::uuid` : Prisma.sql``}
          ${query.brandId ? Prisma.sql`AND p."brandId" = ${query.brandId}::uuid` : Prisma.sql``}
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT COALESCE(SUM(pi."totalAmount"), 0)::numeric(14,2) AS "totalInvoiced"
        FROM "purchase_invoices" pi
        WHERE ${Prisma.join(invParts, ' AND ')}
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT COALESCE(SUM(sp."amount"), 0)::numeric(14,2) AS "totalPaid"
        FROM "supplier_payments" sp
        WHERE ${Prisma.join(payParts, ' AND ')}
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT COALESCE(SUM(pr."totalCredit"), 0)::numeric(14,2) AS "totalReturned"
        FROM "purchase_returns" pr
        WHERE ${Prisma.join(retParts, ' AND ')}
      `),
      isAllTime
        ? this.prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT COALESCE(SUM(sup."openingBalance"), 0)::numeric(14,2) AS "totalOpening"
            FROM "suppliers" sup
            WHERE sup."isArchived" = false
              ${query.supplierId ? Prisma.sql`AND sup."id" = ${query.supplierId}::uuid` : Prisma.sql``}
          `)
        : Promise.resolve([{ totalOpening: 0 }]),
    ]);

    const poS = poSummary[0] ?? {};
    const orderedQty = n(poS.orderedQty);
    const receivedQty = n(poS.receivedQty);
    const totalInvoiced = n(invSummary[0]?.totalInvoiced);
    const totalPaid = n(paySummary[0]?.totalPaid);
    const totalReturned = n(retSummary[0]?.totalReturned);
    const totalOpeningBalance = n(openingBalSummary[0]?.totalOpening);

    let items: any[] = [];
    let total = 0;

    if (view === 'suppliers') {
      const supFilter = query.supplierId ? Prisma.sql`sup."id" = ${query.supplierId}::uuid` : Prisma.sql`TRUE`;
      const searchFilter = query.search?.trim()
        ? Prisma.sql`(sup."name" ILIKE ${'%' + query.search.trim() + '%'} OR sup."nameAr" ILIKE ${'%' + query.search.trim() + '%'})`
        : Prisma.sql`TRUE`;
      const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH po_agg AS (
          SELECT po."supplierId", COUNT(*)::int AS "poCount", COALESCE(SUM(po."totalCost"), 0)::numeric(14,2) AS "orderedTotal", MAX(po."createdAt") AS "lastPoAt"
          FROM "purchase_orders" po
          WHERE ${Prisma.join(poParts, ' AND ')}
          GROUP BY po."supplierId"
        ),
        inv_agg AS (
          SELECT pi."supplierId", COUNT(*)::int AS "invoiceCount", COALESCE(SUM(pi."totalAmount"), 0)::numeric(14,2) AS "invoicedTotal"
          FROM "purchase_invoices" pi
          WHERE ${Prisma.join(invParts, ' AND ')}
          GROUP BY pi."supplierId"
        ),
        pay_agg AS (
          SELECT sp."supplierId", COUNT(*)::int AS "paymentCount", COALESCE(SUM(sp."amount"), 0)::numeric(14,2) AS "paidTotal"
          FROM "supplier_payments" sp
          WHERE ${Prisma.join(payParts, ' AND ')}
          GROUP BY sp."supplierId"
        ),
        ret_agg AS (
          SELECT pr."supplierId", COALESCE(SUM(pr."totalCredit"), 0)::numeric(14,2) AS "returnedTotal"
          FROM "purchase_returns" pr
          WHERE ${Prisma.join(retParts, ' AND ')}
          GROUP BY pr."supplierId"
        ),
        scoped AS (
          SELECT
            sup."id"::text AS "supplierId",
            sup."name",
            sup."nameAr",
            sup."isArchived",
            COALESCE(pa."poCount", 0)::int AS "poCount",
            COALESCE(pa."orderedTotal", 0)::numeric(14,2) AS "orderedTotal",
            COALESCE(ia."invoicedTotal", 0)::numeric(14,2) AS "invoicedTotal",
            COALESCE(py."paidTotal", 0)::numeric(14,2) AS "paidTotal",
            COALESCE(ra."returnedTotal", 0)::numeric(14,2) AS "returnedTotal",
            (${isAllTime ? Prisma.sql`COALESCE(sup."openingBalance", 0) + ` : Prisma.sql``}COALESCE(ia."invoicedTotal", 0) - COALESCE(py."paidTotal", 0) - COALESCE(ra."returnedTotal", 0))::numeric(14,2) AS "storeOutstanding",
            sup."balance"::numeric(14,2) AS "directoryBalance",
            pa."lastPoAt"
          FROM "suppliers" sup
          LEFT JOIN po_agg pa ON pa."supplierId" = sup."id"
          LEFT JOIN inv_agg ia ON ia."supplierId" = sup."id"
          LEFT JOIN pay_agg py ON py."supplierId" = sup."id"
          LEFT JOIN ret_agg ra ON ra."supplierId" = sup."id"
          WHERE ${supFilter} AND ${searchFilter}
            AND (${isAllTime ? Prisma.sql`COALESCE(sup."openingBalance", 0) <> 0 OR ` : Prisma.sql``}pa."supplierId" IS NOT NULL OR ia."supplierId" IS NOT NULL OR py."supplierId" IS NOT NULL OR ra."supplierId" IS NOT NULL)
        )
        SELECT *, COUNT(*) OVER()::int AS "totalRows"
        FROM scoped
        ORDER BY "invoicedTotal" DESC, "orderedTotal" DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
      total = rows[0]?.totalRows ?? 0;
      items = rows.map((r) => ({
        supplierId: r.supplierId,
        name: r.name,
        nameAr: r.nameAr,
        poCount: n(r.poCount),
        orderedTotal: n(r.orderedTotal),
        invoicedTotal: n(r.invoicedTotal),
        paidTotal: n(r.paidTotal),
        returnedTotal: n(r.returnedTotal),
        storeOutstanding: n(r.storeOutstanding),
        directoryBalance: n(r.directoryBalance),
        lastPoAt: r.lastPoAt,
      }));
    } else if (view === 'products') {
      const prodParts: Prisma.Sql[] = [
        Prisma.sql`gr."storeId" = ${actor.storeId}::uuid`,
      ];
      if (fromDate) prodParts.push(Prisma.sql`gr."receivedAt" >= ${fromDate}`);
      if (toDate) prodParts.push(Prisma.sql`gr."receivedAt" <= ${toDate}`);
      if (query.supplierId) prodParts.push(Prisma.sql`po."supplierId" = ${query.supplierId}::uuid`);
      if (query.productId) prodParts.push(Prisma.sql`p."id" = ${query.productId}::uuid`);
      if (query.categoryId) prodParts.push(Prisma.sql`p."categoryId" = ${query.categoryId}::uuid`);
      if (query.brandId) prodParts.push(Prisma.sql`p."brandId" = ${query.brandId}::uuid`);
      const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          pv."id"::text AS "variantId",
          pv."sku",
          p."name" AS "productName",
          p."nameAr" AS "productNameAr",
          COALESCE(SUM(gri."receivedQty"), 0)::int AS "receivedQty",
          COALESCE(SUM(gri."acceptedQty"), 0)::int AS "acceptedQty",
          COALESCE(SUM(gri."damagedQty"), 0)::int AS "damagedQty",
          COALESCE(SUM(gri."rejectedQty"), 0)::int AS "rejectedQty",
          ROUND(AVG(COALESCE(NULLIF(gri."landedUnitCost", 0), gri."unitCost"))::numeric, 4)::numeric(14,4) AS "avgUnitCost",
          COALESCE(SUM(gri."acceptedQty" * COALESCE(NULLIF(gri."landedUnitCost", 0), gri."unitCost")), 0)::numeric(14,2) AS "totalPurchasedCost",
          COUNT(*) OVER()::int AS "totalRows"
        FROM "goods_receipt_items" gri
        JOIN "goods_receipts" gr ON gr."id" = gri."goodsReceiptId"
        JOIN "purchase_orders" po ON po."id" = gr."purchaseOrderId"
        JOIN "product_variants" pv ON pv."id" = gri."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        WHERE ${Prisma.join(prodParts, ' AND ')}
        GROUP BY pv."id", pv."sku", p."name", p."nameAr"
        ORDER BY "totalPurchasedCost" DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
      total = rows[0]?.totalRows ?? 0;
      items = rows.map((r) => ({
        variantId: r.variantId,
        sku: r.sku,
        productName: r.productName,
        productNameAr: r.productNameAr,
        receivedQty: n(r.receivedQty),
        acceptedQty: n(r.acceptedQty),
        damagedQty: n(r.damagedQty),
        rejectedQty: n(r.rejectedQty),
        avgUnitCost: n(r.avgUnitCost),
        totalPurchasedCost: n(r.totalPurchasedCost),
      }));
    } else if (view === 'payments') {
      const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          sp."id"::text AS "id",
          sp."paidAt",
          sup."name" AS "supplierName",
          sup."nameAr" AS "supplierNameAr",
          pi."invoiceNumber",
          sp."amount"::numeric(14,2) AS "amount",
          sp."method",
          sp."reference",
          COUNT(*) OVER()::int AS "totalRows"
        FROM "supplier_payments" sp
        JOIN "suppliers" sup ON sup."id" = sp."supplierId"
        LEFT JOIN "purchase_invoices" pi ON pi."id" = sp."purchaseInvoiceId"
        WHERE ${Prisma.join(payParts, ' AND ')}
        ORDER BY sp."paidAt" DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
      total = rows[0]?.totalRows ?? 0;
      items = rows.map((r) => ({
        id: r.id,
        paidAt: r.paidAt,
        supplierName: r.supplierName,
        supplierNameAr: r.supplierNameAr,
        invoiceNumber: r.invoiceNumber,
        amount: n(r.amount),
        method: r.method,
        reference: r.reference,
      }));
    } else if (view === 'returns') {
      const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          pr."id"::text AS "id",
          pr."returnNumber",
          pr."createdAt",
          sup."name" AS "supplierName",
          sup."nameAr" AS "supplierNameAr",
          pr."condition"::text AS "condition",
          pr."totalCredit"::numeric(14,2) AS "totalCredit",
          pr."reason",
          COUNT(*) OVER()::int AS "totalRows"
        FROM "purchase_returns" pr
        JOIN "suppliers" sup ON sup."id" = pr."supplierId"
        WHERE ${Prisma.join(retParts, ' AND ')}
        ORDER BY pr."createdAt" DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
      total = rows[0]?.totalRows ?? 0;
      items = rows.map((r) => ({
        id: r.id,
        returnNumber: r.returnNumber,
        createdAt: r.createdAt,
        supplierName: r.supplierName,
        supplierNameAr: r.supplierNameAr,
        condition: r.condition,
        totalCredit: n(r.totalCredit),
        reason: r.reason,
      }));
    } else if (view === 'receiving-variance') {
      const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          po."id"::text AS "poId",
          po."poNumber",
          po."status"::text AS "status",
          sup."name" AS "supplierName",
          sup."nameAr" AS "supplierNameAr",
          COALESCE(SUM(poi."orderedQty"), 0)::int AS "orderedQty",
          COALESCE(SUM(poi."receivedQty"), 0)::int AS "receivedQty",
          (COALESCE(SUM(poi."orderedQty"), 0) - COALESCE(SUM(poi."receivedQty"), 0))::int AS "varianceQty",
          po."createdAt",
          COUNT(*) OVER()::int AS "totalRows"
        FROM "purchase_orders" po
        JOIN "suppliers" sup ON sup."id" = po."supplierId"
        JOIN "purchase_order_items" poi ON poi."purchaseOrderId" = po."id"
        WHERE ${Prisma.join(poParts, ' AND ')}
        GROUP BY po."id", po."poNumber", po."status", sup."name", sup."nameAr", po."createdAt"
        ORDER BY po."createdAt" DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
      total = rows[0]?.totalRows ?? 0;
      items = rows.map((r) => ({
        poId: r.poId,
        poNumber: r.poNumber,
        status: r.status,
        supplierName: r.supplierName,
        supplierNameAr: r.supplierNameAr,
        orderedQty: n(r.orderedQty),
        receivedQty: n(r.receivedQty),
        varianceQty: n(r.varianceQty),
        createdAt: r.createdAt,
      }));
    } else {
      // cost-trends
      const ctParts: Prisma.Sql[] = [Prisma.sql`gr."storeId" = ${actor.storeId}::uuid`];
      if (fromDate) ctParts.push(Prisma.sql`gr."receivedAt" >= ${fromDate}`);
      if (toDate) ctParts.push(Prisma.sql`gr."receivedAt" <= ${toDate}`);
      if (query.productId) ctParts.push(Prisma.sql`p."id" = ${query.productId}::uuid`);
      const rows = await this.prisma.$queryRaw<any[]>(Prisma.sql`
        SELECT
          DATE_TRUNC('month', gr."receivedAt" AT TIME ZONE 'UTC') AS "periodDate",
          pv."sku",
          p."name" AS "productName",
          p."nameAr" AS "productNameAr",
          ROUND(AVG(COALESCE(NULLIF(gri."landedUnitCost", 0), gri."unitCost"))::numeric, 4)::numeric(14,4) AS "avgUnitCost",
          MIN(COALESCE(NULLIF(gri."landedUnitCost", 0), gri."unitCost"))::numeric(14,4) AS "minUnitCost",
          MAX(COALESCE(NULLIF(gri."landedUnitCost", 0), gri."unitCost"))::numeric(14,4) AS "maxUnitCost",
          SUM(gri."acceptedQty")::int AS "acceptedQty",
          COUNT(*) OVER()::int AS "totalRows"
        FROM "goods_receipt_items" gri
        JOIN "goods_receipts" gr ON gr."id" = gri."goodsReceiptId"
        JOIN "product_variants" pv ON pv."id" = gri."variantId"
        JOIN "products" p ON p."id" = pv."productId"
        WHERE ${Prisma.join(ctParts, ' AND ')}
        GROUP BY 1, pv."sku", p."name", p."nameAr"
        ORDER BY 1 DESC, pv."sku" ASC
        LIMIT ${limit} OFFSET ${offset}
      `);
      total = rows[0]?.totalRows ?? 0;
      items = rows.map((r) => ({
        period: new Date(r.periodDate).toISOString().slice(0, 7),
        sku: r.sku,
        productName: r.productName,
        productNameAr: r.productNameAr,
        avgUnitCost: n(r.avgUnitCost),
        minUnitCost: n(r.minUnitCost),
        maxUnitCost: n(r.maxUnitCost),
        acceptedQty: n(r.acceptedQty),
      }));
    }

    return {
      currency: 'EGP',
      view,
      summary: {
        poCount: n(poS.poCount),
        orderedQty,
        receivedQty,
        fulfillmentRatePct:
          orderedQty > 0
            ? new Decimal(receivedQty).div(orderedQty).mul(100).toDecimalPlaces(2).toNumber()
            : 0,
        orderedValue: n(poS.orderedValue),
        totalInvoiced,
        totalPaid,
        totalReturnedCredit: totalReturned,
        storePayableBalance: dMoney(
          new Decimal(totalOpeningBalance)
            .plus(totalInvoiced)
            .minus(totalPaid)
            .minus(totalReturned)
        ).toNumber(),
      },
      items,
      meta: { page, limit, total },
    };
  }

  async getCustomerReport(actor: AuthenticatedUser, query: BiFilterQueryDto) {
    const { fromDate, toDate } = normalizeDateBounds(query.from, query.to);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;
    const dir = query.sortDir === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const invParts: Prisma.Sql[] = [
      Prisma.sql`si."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`si."status" <> 'CANCELLED'::"InvoiceStatus"`,
    ];
    if (fromDate) invParts.push(Prisma.sql`si."createdAt" >= ${fromDate}`);
    if (toDate) invParts.push(Prisma.sql`si."createdAt" <= ${toDate}`);
    if (query.customerId) invParts.push(Prisma.sql`si."customerId" = ${query.customerId}::uuid`);

    const retParts: Prisma.Sql[] = [
      Prisma.sql`sr."storeId" = ${actor.storeId}::uuid`,
      Prisma.sql`si."status" <> 'CANCELLED'::"InvoiceStatus"`,
    ];
    if (fromDate) retParts.push(Prisma.sql`sr."createdAt" >= ${fromDate}`);
    if (toDate) retParts.push(Prisma.sql`sr."createdAt" <= ${toDate}`);
    if (query.customerId) retParts.push(Prisma.sql`sr."customerId" = ${query.customerId}::uuid`);

    const searchFilter = query.search?.trim()
      ? Prisma.sql`AND (c."name" ILIKE ${'%' + query.search.trim() + '%'} OR c."nameAr" ILIKE ${'%' + query.search.trim() + '%'} OR c."phone" ILIKE ${'%' + query.search.trim() + '%'})`
      : Prisma.sql``;

    const [summaryRows, walkInRows, topCustomers, historyRows] = await Promise.all([
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH store_cust_inv AS (
          SELECT
            si."customerId",
            COUNT(*)::int AS "invoicesCount",
            COALESCE(SUM(si."subtotal" - si."discountTotal"), 0)::numeric(14,2) AS "netBeforeReturns"
          FROM "sales_invoices" si
          WHERE ${Prisma.join(invParts, ' AND ')} AND si."customerId" IS NOT NULL
          GROUP BY si."customerId"
        ),
        store_cust_ret AS (
          SELECT
            sr."customerId",
            COALESCE(SUM(
              sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)
            ), 0)::numeric(14,2) AS "returnsExVat"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
          JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
          WHERE ${Prisma.join(retParts, ' AND ')} AND sr."customerId" IS NOT NULL
          GROUP BY sr."customerId"
        ),
        store_lifetime AS (
          SELECT
            si."customerId",
            COUNT(*)::int AS "totalStoreOrders"
          FROM "sales_invoices" si
          WHERE si."storeId" = ${actor.storeId}::uuid
            AND si."status" <> 'CANCELLED'::"InvoiceStatus"
            AND si."customerId" IS NOT NULL
          GROUP BY si."customerId"
        )
        SELECT
          COUNT(*)::int AS "activeCustomers",
          COUNT(*) FILTER (WHERE COALESCE(sl."totalStoreOrders", 0) >= 2)::int AS "returningCustomers",
          COALESCE(SUM(sci."invoicesCount"), 0)::int AS "customerInvoicesCount",
          COALESCE(SUM(sci."netBeforeReturns" - COALESCE(scr."returnsExVat", 0)), 0)::numeric(14,2) AS "customerNetRevenue"
        FROM store_cust_inv sci
        LEFT JOIN store_cust_ret scr ON scr."customerId" = sci."customerId"
        LEFT JOIN store_lifetime sl ON sl."customerId" = sci."customerId"
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH wi_inv AS (
          SELECT
            COUNT(*)::int AS "walkInInvoices",
            COALESCE(SUM(si."subtotal" - si."discountTotal"), 0)::numeric(14,2) AS "walkInBeforeRet"
          FROM "sales_invoices" si
          WHERE ${Prisma.join(invParts, ' AND ')} AND si."customerId" IS NULL
        ),
        wi_ret AS (
          SELECT
            COALESCE(SUM(
              sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)
            ), 0)::numeric(14,2) AS "walkInRetExVat"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
          JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
          WHERE ${Prisma.join(retParts, ' AND ')} AND sr."customerId" IS NULL
        )
        SELECT
          wi_inv."walkInInvoices",
          (wi_inv."walkInBeforeRet" - wi_ret."walkInRetExVat")::numeric(14,2) AS "walkInGross"
        FROM wi_inv, wi_ret
      `),
      this.prisma.$queryRaw<any[]>(Prisma.sql`
        WITH period_inv AS (
          SELECT
            si."customerId",
            COUNT(*)::int AS "invoicesCount",
            COALESCE(SUM(si."subtotal" - si."discountTotal"), 0)::numeric(14,2) AS "grossSpend",
            MAX(si."createdAt") AS "lastPurchaseAt"
          FROM "sales_invoices" si
          WHERE ${Prisma.join(invParts, ' AND ')} AND si."customerId" IS NOT NULL
          GROUP BY si."customerId"
        ),
        period_ret AS (
          SELECT
            sr."customerId",
            COALESCE(SUM(
              sri."refundAmount" - ROUND((sii."taxAmount" / NULLIF(sii."quantity", 0)) * sri."quantity", 2)
            ), 0)::numeric(14,2) AS "returnsExVat"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          JOIN "sales_return_items" sri ON sri."salesReturnId" = sr."id"
          JOIN "sales_invoice_items" sii ON sii."id" = sri."salesInvoiceItemId"
          WHERE ${Prisma.join(retParts, ' AND ')} AND sr."customerId" IS NOT NULL
          GROUP BY sr."customerId"
        ),
        store_all_time_inv AS (
          SELECT
            si."customerId",
            COUNT(*)::int AS "storeLifetimeOrders",
            COALESCE(SUM(si."grandTotal"), 0)::numeric(14,2) AS "storeLifetimeGross"
          FROM "sales_invoices" si
          WHERE si."storeId" = ${actor.storeId}::uuid
            AND si."status" <> 'CANCELLED'::"InvoiceStatus"
            AND si."customerId" IS NOT NULL
          GROUP BY si."customerId"
        ),
        store_all_time_ret AS (
          SELECT
            sr."customerId",
            COALESCE(SUM(sr."refundTotal"), 0)::numeric(14,2) AS "storeLifetimeRefunded"
          FROM "sales_returns" sr
          JOIN "sales_invoices" si ON si."id" = sr."salesInvoiceId"
          WHERE sr."storeId" = ${actor.storeId}::uuid
            AND si."status" <> 'CANCELLED'::"InvoiceStatus"
            AND sr."customerId" IS NOT NULL
          GROUP BY sr."customerId"
        ),
        store_all_time AS (
          SELECT
            sati."customerId",
            sati."storeLifetimeOrders",
            GREATEST(0, sati."storeLifetimeGross" - COALESCE(satr."storeLifetimeRefunded", 0))::numeric(14,2) AS "storeLifetimeSpend"
          FROM store_all_time_inv sati
          LEFT JOIN store_all_time_ret satr ON satr."customerId" = sati."customerId"
        )
        SELECT
          c."id"::text AS "customerId",
          c."name",
          c."nameAr",
          c."phone",
          c."tier",
          pi."invoicesCount",
          pi."grossSpend",
          COALESCE(pr."returnsExVat", 0)::numeric(14,2) AS "returnsExVat",
          (pi."grossSpend" - COALESCE(pr."returnsExVat", 0))::numeric(14,2) AS "netSpend",
          CASE WHEN pi."invoicesCount" > 0
            THEN ROUND(((pi."grossSpend" - COALESCE(pr."returnsExVat", 0)) / pi."invoicesCount")::numeric, 2)
            ELSE 0 END::numeric(14,2) AS "avgPurchaseValue",
          COALESCE(sat."storeLifetimeOrders", 0)::int AS "storeLifetimeOrders",
          COALESCE(sat."storeLifetimeSpend", 0)::numeric(14,2) AS "storeLifetimeSpend",
          (COALESCE(sat."storeLifetimeOrders", 0) >= 2) AS "isReturning",
          pi."lastPurchaseAt",
          COUNT(*) OVER()::int AS "totalRows"
        FROM period_inv pi
        JOIN "customers" c ON c."id" = pi."customerId"
        LEFT JOIN period_ret pr ON pr."customerId" = pi."customerId"
        LEFT JOIN store_all_time sat ON sat."customerId" = pi."customerId"
        WHERE c."isActive" = true ${searchFilter}
        ORDER BY ${
          query.sortBy === 'invoicesCount'
            ? Prisma.sql`"invoicesCount"`
            : query.sortBy === 'avgPurchaseValue'
            ? Prisma.sql`"avgPurchaseValue"`
            : Prisma.sql`"netSpend"`
        } ${dir}
        LIMIT ${limit} OFFSET ${offset}
      `),
      query.customerId
        ? this.prisma.$queryRaw<any[]>(Prisma.sql`
            SELECT
              si."id"::text AS "invoiceId",
              si."invoiceNumber",
              si."createdAt",
              si."subtotal"::numeric(14,2) AS "subtotal",
              si."discountTotal"::numeric(14,2) AS "discountTotal",
              si."taxTotal"::numeric(14,2) AS "taxTotal",
              si."grandTotal"::numeric(14,2) AS "grandTotal",
              si."status"::text AS "status"
            FROM "sales_invoices" si
            WHERE ${Prisma.join(invParts, ' AND ')}
            ORDER BY si."createdAt" DESC
            LIMIT 50
          `)
        : Promise.resolve([]),
    ]);

    const s = summaryRows[0] ?? {};
    const wi = walkInRows[0] ?? {};
    const custOrders = n(s.customerInvoicesCount);
    const custRev = n(s.customerNetRevenue);
    const total = topCustomers[0]?.totalRows ?? 0;

    return {
      currency: 'EGP',
      summary: {
        activeCustomers: n(s.activeCustomers),
        returningCustomers: n(s.returningCustomers),
        customerInvoicesCount: custOrders,
        customerNetRevenue: custRev,
        avgPurchaseValue:
          custOrders > 0 ? dMoney(new Decimal(custRev).div(custOrders)).toNumber() : 0,
        walkInInvoices: n(wi.walkInInvoices),
        walkInGross: n(wi.walkInGross),
      },
      items: topCustomers.map((r) => ({
        customerId: r.customerId,
        name: r.name,
        nameAr: r.nameAr,
        phone: r.phone,
        tier: r.tier,
        invoicesCount: n(r.invoicesCount),
        grossSpend: n(r.grossSpend),
        returnsExVat: n(r.returnsExVat),
        netSpend: n(r.netSpend),
        avgPurchaseValue: n(r.avgPurchaseValue),
        storeLifetimeOrders: n(r.storeLifetimeOrders),
        storeLifetimeSpend: n(r.storeLifetimeSpend),
        isReturning: Boolean(r.isReturning),
        lastPurchaseAt: r.lastPurchaseAt,
      })),
      purchaseHistory: historyRows.map((h) => ({
        invoiceId: h.invoiceId,
        invoiceNumber: h.invoiceNumber,
        createdAt: h.createdAt,
        subtotal: n(h.subtotal),
        discountTotal: n(h.discountTotal),
        taxTotal: n(h.taxTotal),
        grandTotal: n(h.grandTotal),
        status: h.status,
      })),
      meta: { page, limit, total },
    };
  }
}
