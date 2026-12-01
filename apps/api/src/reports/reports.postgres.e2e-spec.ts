import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';

/**
 * REAL POSTGRESQL 16 INTEGRATION SUITE (Phase H)
 * Verifies all 12 BI & reporting accuracy, concurrency/snapshot, isolation, pagination,
 * and UTF-8 BOM Arabic CSV export requirements against real PostgreSQL.
 */
describe('Phase H: Advanced BI & Reporting Engine (Real PostgreSQL Suite)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  const ts = Date.now();
  let storeAId: string;
  let storeBId: string;
  let adminAId: string;
  let cashier2AId: string;
  let adminBId: string;

  let adminAToken: string;
  let cashier2AToken: string;
  let adminBToken: string;

  let categoryAId: string;
  let categoryBId: string;
  let brandAId: string;
  let brandBId: string;

  const createdProductIds: string[] = [];
  const createdCustomerIds: string[] = [];
  let supplierId: string | undefined;
  let expCatId: string;
  let revCatId: string;

  let prod1Id: string;
  let var1Id: string;
  let prod2Id: string;
  let var2Id: string;
  let varDeadId: string;
  let varSlowId: string;
  let varZeroId: string;

  let shiftAId: string;
  let vipCustomerId: string;
  let singleCustomerId: string;
  let storeBCustomerId: string;

  let cashInvId: string;
  let cashInvItemId: string;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });

    const storeA = await prisma.store.create({
      data: {
        code: `PG-H-A-${ts}`,
        name: 'BI Store A',
        nameAr: 'متجر التحليلات أ',
        settings: {
          create: {
            defaultCurrency: 'EGP',
            defaultLanguage: 'ar',
            defaultTaxRate: 0.14,
            allowNegativeStock: false,
          },
        },
        cashRegisters: { create: [{ name: 'BI Reg A', nameAr: 'صندوق أ' }] },
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        code: `PG-H-B-${ts}`,
        name: 'BI Store B',
        nameAr: 'متجر التحليلات ب',
        settings: {
          create: {
            defaultCurrency: 'EGP',
            defaultLanguage: 'ar',
            defaultTaxRate: 0.14,
            allowNegativeStock: false,
          },
        },
        cashRegisters: { create: [{ name: 'BI Reg B', nameAr: 'صندوق ب' }] },
      },
    });
    storeBId = storeB.id;

    const pwHash = await argon2.hash('PhaseHTest@2026!', { type: argon2.argon2id });

    const adminA = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `h-admin-a-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'H Admin A',
        fullNameAr: 'مدير أ',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    adminAId = adminA.id;

    const cashier2A = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `h-cashier2-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'H Stylist 2',
        fullNameAr: 'بائع ٢',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    cashier2AId = cashier2A.id;

    const adminB = await prisma.user.create({
      data: {
        storeId: storeBId,
        email: `h-admin-b-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'H Admin B',
        fullNameAr: 'مدير ب',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    adminBId = adminB.id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = async (email: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'PhaseHTest@2026!' })
        .expect(200);
      return r.body.accessToken as string;
    };

    adminAToken = await login(adminA.email);
    cashier2AToken = await login(cashier2A.email);
    adminBToken = await login(adminB.email);

    // Categories & Brands
    const catA = await prisma.category.create({
      data: { code: `H-CAT-A-${ts}`, name: 'Luxury Watches H', nameAr: 'ساعات فاخرة' },
    });
    categoryAId = catA.id;
    const catB = await prisma.category.create({
      data: { code: `H-CAT-B-${ts}`, name: 'Fine Silk H', nameAr: 'حرير فاخر' },
    });
    categoryBId = catB.id;

    const bA = await prisma.brand.create({
      data: { name: `Maison Aurelia ${ts}`, nameAr: `دار أوريليا` },
    });
    brandAId = bA.id;
    const bB = await prisma.brand.create({
      data: { name: `Maison Lumiere ${ts}`, nameAr: `دار لوميير` },
    });
    brandBId = bB.id;

    const ec = await prisma.expenseCategory.create({
      data: { name: `H Ops Expense ${ts}`, nameAr: `تشغيل ${ts}` },
    });
    expCatId = ec.id;

    const rc = await prisma.revenueCategory.create({
      data: { name: `H Atelier Fee ${ts}`, nameAr: `رسوم أتيليه ${ts}` },
    });
    revCatId = rc.id;

    // Customers
    const cVip = await prisma.customer.create({
      data: {
        name: 'Sara Mahmoud VIP',
        nameAr: 'سارة محمود',
        phone: `+2010${String(ts).slice(-8)}`,
        tier: 'vip',
      },
    });
    vipCustomerId = cVip.id;
    createdCustomerIds.push(vipCustomerId);

    const cSingle = await prisma.customer.create({
      data: {
        name: 'Karim Adel',
        nameAr: 'كريم عادل',
        phone: `+2011${String(ts).slice(-8)}`,
        tier: 'silver',
      },
    });
    singleCustomerId = cSingle.id;
    createdCustomerIds.push(singleCustomerId);

    const cStoreB = await prisma.customer.create({
      data: {
        name: 'Store B VIP',
        nameAr: 'عميل ب',
        phone: `+2012${String(ts).slice(-8)}`,
        tier: 'gold',
      },
    });
    storeBCustomerId = cStoreB.id;
    createdCustomerIds.push(storeBCustomerId);

    // Core Store A Products
    const createProd = async (
      token: string,
      name: string,
      nameAr: string,
      sku: string,
      catId: string,
      brandId: string,
      cost: number,
      price: number,
      qty: number,
      reorderPoint = 3
    ) => {
      const p = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name,
          nameAr,
          sku,
          barcode: `622${sku.replace(/[^0-9]/g, '').slice(0, 8)}${Math.floor(100 + Math.random() * 899)}`,
          categoryId: catId,
          brandId,
          purchaseCost: cost,
          sellingPrice: price,
          minSellingPrice: Math.floor(price * 0.8),
          reorderPoint,
          isTaxable: false,
          taxRate: 0,
        })
        .expect(201);
      createdProductIds.push(p.body.id);
      const vId = p.body.variants[0].id as string;
      if (qty > 0) {
        await request(app.getHttpServer())
          .post('/api/v1/inventory/opening-stock')
          .set('Authorization', `Bearer ${token}`)
          .send({ variantId: vId, quantity: qty, unitCost: cost })
          .expect(201);
      } else {
        await prisma.inventoryBalance.upsert({
          where: { storeId_variantId: { storeId: token === adminAToken ? storeAId : storeBId, variantId: vId } },
          update: { quantity: 0 },
          create: {
            storeId: token === adminAToken ? storeAId : storeBId,
            variantId: vId,
            quantity: 0,
            averageCost: cost,
          },
        });
      }
      return { productId: p.body.id as string, variantId: vId };
    };

    const p1 = await createProd(adminAToken, 'Diamond Chrono', 'سوار ماسي', `H1-${ts}`, categoryAId, brandAId, 50, 200, 20, 5);
    prod1Id = p1.productId;
    var1Id = p1.variantId;

    const p2 = await createProd(adminAToken, 'Silk Scarf Royale', 'وشاح حرير ملكي', `H2-${ts}`, categoryBId, brandBId, 100, 300, 10, 5);
    prod2Id = p2.productId;
    var2Id = p2.variantId;

    const pDead = await createProd(adminAToken, 'Legacy Cufflinks', 'أزرار أكمام قديمة', `HDEAD-${ts}`, categoryAId, brandAId, 80, 150, 4, 2);
    varDeadId = pDead.variantId;

    const pSlow = await createProd(adminAToken, 'Vintage Brooch', 'بروش كلاسيك', `HSLOW-${ts}`, categoryBId, brandBId, 60, 140, 2, 5);
    varSlowId = pSlow.variantId;

    const pZero = await createProd(adminAToken, 'Sold Out Ring', 'خاتم منتهي', `HZERO-${ts}`, categoryAId, brandAId, 40, 100, 0, 3);
    varZeroId = pZero.variantId;

    // Seed old SALE movement (40 days ago) for SLOW_MOVING classification check
    await prisma.inventoryMovement.create({
      data: {
        storeId: storeAId,
        variantId: varSlowId,
        type: 'SALE',
        quantityDelta: -1,
        unitCost: 60,
        previousBalance: 3,
        newBalance: 2,
        balanceAfter: 2,
        createdAt: new Date(Date.now() - 40 * 86_400_000),
      },
    });

    // Seed 22 extra SKUs for pagination testing (total > 25 SKUs in Store A)
    for (let i = 1; i <= 22; i++) {
      await createProd(
        adminAToken,
        `Catalog Item ${i}`,
        `صنف كتالوج ${i}`,
        `HPAG-${i}-${ts}`,
        categoryAId,
        brandAId,
        10,
        25,
        2,
        1
      );
    }

    // Open Store A shift with 1,000 EGP
    const sh = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ openingCash: 1000 })
      .expect(201);
    shiftAId = sh.body.id;

    // Store B setup (isolated store)
    await createProd(adminBToken, 'Store B Watch', 'ساعة ب', `HB-${ts}`, categoryAId, brandAId, 500, 900, 5, 2);
    const invB = await prisma.salesInvoice.create({
      data: {
        storeId: storeBId,
        cashierId: adminBId,
        customerId: storeBCustomerId,
        invoiceNumber: `INV-HB-${ts}`,
        idempotencyKey: `hb-inv-${ts}`,
        subtotal: 900,
        discountTotal: 0,
        taxTotal: 0,
        grandTotal: 900,
      },
    });
    expect(invB.id).toBeTruthy();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) {
      const stores = [storeAId, storeBId];
      await prisma.auditLog.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.financialMovement.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.expensePayment.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.expense.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.recurringExpense.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.revenueEntry.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.salesReturn.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.salesInvoice.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.cashShift.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.cashRegister.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.purchaseReturn.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.supplierPayment.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.purchaseInvoice.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.goodsReceipt.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.purchaseOrder.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.inventoryMovement.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.stockCount.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.stockAdjustment.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.inventoryBalance.deleteMany({ where: { storeId: { in: stores } } });
      if (createdProductIds.length > 0) {
        await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
      }
      if (createdCustomerIds.length > 0) {
        await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
      }
      if (supplierId) {
        await prisma.supplier.deleteMany({ where: { id: supplierId } });
      }
      await prisma.expenseCategory.deleteMany({ where: { id: expCatId } });
      await prisma.revenueCategory.deleteMany({ where: { id: revCatId } });
      await prisma.category.deleteMany({ where: { id: { in: [categoryAId, categoryBId] } } });
      await prisma.brand.deleteMany({ where: { id: { in: [brandAId, brandBId] } } });
      await prisma.user.deleteMany({ where: { id: { in: [adminAId, cashier2AId, adminBId] } } });
      await prisma.store.deleteMany({ where: { id: { in: stores } } });
      await prisma.$disconnect();
    }
  });

  it('1 & 2. Reconciles sales totals vs source invoices and net sales after partial returns across dimensions', async () => {
    // Checkout 1: Admin A sells 4 * var1 (4*200 = 800 EGP, CASH, VIP customer)
    const inv1 = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        idempotencyKey: `h-c1-${ts}`,
        cashShiftId: shiftAId,
        customerId: vipCustomerId,
        items: [{ variantId: var1Id, quantity: 4 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 800 }],
      })
      .expect(201);
    cashInvId = inv1.body.id;
    cashInvItemId = inv1.body.items[0].id;

    // Checkout 2: Cashier 2 sells 2 * var2 (2*300 = 600 EGP, 10% invoice discount = 60 EGP -> 540 EGP CARD, VIP customer)
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier2AToken}`)
      .send({
        idempotencyKey: `h-c2-${ts}`,
        cashShiftId: shiftAId,
        customerId: vipCustomerId,
        discountPercent: 10,
        items: [{ variantId: var2Id, quantity: 2 }],
        payments: [{ paymentMethodCode: 'CARD', amount: 540, reference: 'CARD-H2' }],
      })
      .expect(201);

    // Checkout 3: Walk-in sells 1 * var1 (200 EGP CASH) -> plus later Single customer 1 * var1
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        idempotencyKey: `h-c3-${ts}`,
        cashShiftId: shiftAId,
        customerId: singleCustomerId,
        items: [{ variantId: var1Id, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 200 }],
      })
      .expect(201);

    // Return 1 unit of var1 from inv1 RESELLABLE (200 EGP CASH refund)
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        salesInvoiceId: cashInvId,
        idempotencyKey: `h-ret1-${ts}`,
        cashShiftId: shiftAId,
        refundMethodCode: 'CASH',
        reason: 'Size swap',
        items: [{ salesInvoiceItemId: cashInvItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);

    const salesRes = await request(app.getHttpServer())
      .get('/api/v1/reports/sales-analytics?groupBy=category')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    // Source invoices: Gross = 800 + 600 + 200 = 1600, Discounts = 60, Returns = 200 => Net = 1340
    expect(salesRes.body.summary.invoicesCount).toBe(3);
    expect(salesRes.body.summary.grossSales).toBe(1600);
    expect(salesRes.body.summary.discounts).toBe(60);
    expect(salesRes.body.summary.returnsExVat).toBe(200);
    expect(salesRes.body.summary.netSales).toBe(1340);

    // Breakdown dimensions
    const bySalesperson = await request(app.getHttpServer())
      .get('/api/v1/reports/sales-analytics?groupBy=salesperson')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(bySalesperson.body.breakdown.items.length).toBe(2);

    const byPayment = await request(app.getHttpServer())
      .get('/api/v1/reports/sales-analytics?groupBy=paymentMethod')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(byPayment.body.breakdown.items.find((x: any) => x.key === 'CARD')?.netSales).toBe(540);
  });

  it('3. Historical COGS snapshot does NOT change when current product/MWAC cost changes', async () => {
    // Net sales of var1 (4 + 1 - 1 returned = 4 net units) had unitCost = 50 (COGS = 200)
    // Net sales of var2 (2 units) had unitCost = 100 (COGS = 200) -> Total historical COGS = 400
    // Receive expensive new stock on var1 @ 500 EGP AND update product.purchaseCost = 500!
    await request(app.getHttpServer())
      .post('/api/v1/inventory/receive')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ variantId: var1Id, quantity: 10, unitCost: 500, notes: `COST-JUMP-${ts}` })
      .expect(201);

    await prisma.product.update({ where: { id: prod1Id }, data: { purchaseCost: 500 } });

    const profRes = await request(app.getHttpServer())
      .get('/api/v1/reports/profitability')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    expect(profRes.body.costBasis).toBe('HISTORICAL_SALE_SNAPSHOT_UNIT_COST');
    expect(profRes.body.statement.netSales).toBe(1340);
    expect(profRes.body.statement.cogs).toBe(400); // Strictly 4*50 + 2*100, NOT current 500!
    expect(profRes.body.statement.grossProfit).toBe(940); // 1340 - 400
    expect(profRes.body.statement.operatingResultLabel).toContain('Operating Result');
  });

  it('4. Inventory valuation (MWAC), stock classifications, and honest movement-based aging', async () => {
    // Damaged adjustment on var2 (1 unit added to DAMAGED bucket)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ variantId: var2Id, quantityDelta: 1, reason: 'Display scratch', bucket: 'DAMAGED' })
      .expect(201);

    const invRes = await request(app.getHttpServer())
      .get('/api/v1/reports/inventory?limit=100')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    expect(invRes.body.valuationMethod).toBe('MWAC');
    expect(invRes.body.agingBasis).toBe('MOVEMENT_TIMESTAMPS_ONLY_NO_FIFO_LOTS');

    // Verify MWAC sum across all returned variants equals summary.totalValuation
    const summed = invRes.body.items.reduce((s: number, i: any) => s + i.valuation, 0);
    expect(Number(summed.toFixed(2))).toBe(invRes.body.summary.totalValuation);
    expect(invRes.body.summary.outOfStockCount).toBeGreaterThanOrEqual(1);
    expect(invRes.body.summary.lowStockCount).toBeGreaterThanOrEqual(1);
    expect(invRes.body.summary.deadStockCount).toBeGreaterThanOrEqual(1);
    expect(invRes.body.summary.slowMovingCount).toBeGreaterThanOrEqual(1);

    const deadOnly = await request(app.getHttpServer())
      .get('/api/v1/reports/inventory?stockStatus=DEAD_STOCK')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(deadOnly.body.items.some((x: any) => x.variantId === varDeadId)).toBe(true);

    const slowOnly = await request(app.getHttpServer())
      .get('/api/v1/reports/inventory?stockStatus=SLOW_MOVING')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(slowOnly.body.items.some((x: any) => x.variantId === varSlowId)).toBe(true);

    const movRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/inventory-movements?productId=${prod1Id}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(movRes.body.items.length).toBeGreaterThanOrEqual(3);
  });

  it('5. Purchasing & supplier balances, receiving variance, payments, returns & cost trends', async () => {
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ name: `BI Swiss Maison ${ts}`, nameAr: `دار الساعات السويسرية` })
      .expect(201);
    supplierId = sup.body.id;

    const po = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        supplierId,
        items: [{ variantId: var2Id, orderedQty: 10, unitCost: 110 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po.body.id}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        purchaseOrderId: po.body.id,
        items: [{ purchaseOrderItemId: po.body.items[0].id, acceptedQty: 6 }],
      })
      .expect(201);

    const pInv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        supplierId,
        purchaseOrderId: po.body.id,
        invoiceNumber: `H-SUPINV-${ts}`,
        subtotal: 660,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        supplierId,
        purchaseInvoiceId: pInv.body.id,
        amount: 260,
        method: 'BANK_TRANSFER',
        idempotencyKey: `h-spay-${ts}`,
      })
      .expect(201);

    const supView = await request(app.getHttpServer())
      .get('/api/v1/reports/purchasing?purchasingView=suppliers')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(supView.body.summary.orderedQty).toBe(10);
    expect(supView.body.summary.receivedQty).toBe(6);
    expect(supView.body.summary.totalInvoiced).toBe(660);
    expect(supView.body.summary.totalPaid).toBe(260);
    expect(supView.body.summary.storePayableBalance).toBe(400);

    const varView = await request(app.getHttpServer())
      .get('/api/v1/reports/purchasing?purchasingView=receiving-variance')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(varView.body.items[0].varianceQty).toBe(4);
  });

  it('6 & 7. Reconciles expenses, manual revenue, operating result, and cash vs bank against Phase G', async () => {
    // Record & approve + pay 300 EGP CASH expense
    const exp = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ categoryId: expCatId, vendor: 'Boutique Security', amount: 300 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${exp.body.id}/pay`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        amount: 300,
        paymentMethodCode: 'CASH',
        channel: 'CASH',
        cashShiftId: shiftAId,
        idempotencyKey: `h-exp-pay-${ts}`,
      })
      .expect(201);

    // Unapproved DRAFT expense (should NEVER count in OpEx)
    await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ categoryId: expCatId, vendor: 'Unapproved Draft', amount: 999 })
      .expect(201);

    // Manual BANK revenue (150 EGP)
    await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        revenueCategoryId: revCatId,
        payerName: 'VIP Engraving',
        netAmount: 150,
        taxAmount: 0,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
      })
      .expect(201);

    const [profRes, finBiRes, phaseGRes] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/v1/reports/profitability')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/financial')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/financial-reports/summary')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
    ]);

    // Phase H Profitability matches Phase G Summary 1:1
    expect(profRes.body.statement.operatingExpenses).toBe(300);
    expect(profRes.body.statement.otherOperatingRevenue).toBe(150);
    expect(profRes.body.statement.grossProfit).toBe(940);
    expect(profRes.body.statement.operatingResult).toBe(790); // 940 + 150 - 300
    expect(profRes.body.statement.operatingResult).toBe(phaseGRes.body.metrics.operatingResult);

    // Cash vs Bank reconciled identically with Phase G
    // Physical Cash = 1000 open + 800 cashSale1 + 200 cashSale3 - 200 cashRet1 - 300 cashExp = 1500
    // Bank = 540 cardSale2 + 150 manualBankRev - 260 bankSupplierPay = 430
    expect(finBiRes.body.balances.physicalCashBalance).toBe(1500);
    expect(finBiRes.body.balances.bankBalance).toBe(430);
    expect(finBiRes.body.balances.physicalCashBalance).toBe(phaseGRes.body.metrics.physicalCashBalance);
    expect(finBiRes.body.balances.bankBalance).toBe(phaseGRes.body.metrics.bankBalance);
  });

  it('8. Customer analytics tracks returning customers, store-scoped net spend, and purchase history', async () => {
    const custRes = await request(app.getHttpServer())
      .get('/api/v1/reports/customers')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    // Store A has 2 customers (VIP Sara with 2 orders = returning; Single Karim with 1 order)
    // Store B customer MUST NOT leak into Store A!
    expect(custRes.body.summary.activeCustomers).toBe(2);
    expect(custRes.body.summary.returningCustomers).toBe(1);
    expect(custRes.body.items.some((c: any) => c.customerId === storeBCustomerId)).toBe(false);

    const sara = custRes.body.items.find((c: any) => c.customerId === vipCustomerId);
    expect(sara).toBeDefined();
    expect(sara.isReturning).toBe(true);
    // 800 + 540 - 200 returned = 1140 net spend
    expect(sara.netSpend).toBe(1140);

    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/customers?customerId=${vipCustomerId}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(detailRes.body.purchaseHistory.length).toBe(2);
  });

  it('9. Enforces inclusive UTC date-range boundaries consistently', async () => {
    // Backdate one Store A invoice to 2026-10-15T12:00:00Z to prove date isolation
    await prisma.salesInvoice.update({
      where: { id: cashInvId },
      data: { createdAt: new Date('2026-10-15T12:00:00.000Z') },
    });

    const octOnly = await request(app.getHttpServer())
      .get('/api/v1/reports/sales-analytics?from=2026-10-15&to=2026-10-15')
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(octOnly.body.summary.invoicesCount).toBe(1);
    expect(octOnly.body.summary.grossSales).toBe(800);

    // Restore date so store A reflects today if needed
    await prisma.salesInvoice.update({
      where: { id: cashInvId },
      data: { createdAt: new Date() },
    });
  });

  it('10. Enforces strict cross-store isolation across all BI domains', async () => {
    const [sbSales, sbInv, sbProf, sbPurch, sbCust, sbFin] = await Promise.all([
      request(app.getHttpServer()).get('/api/v1/reports/sales-analytics').set('Authorization', `Bearer ${adminBToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/reports/inventory').set('Authorization', `Bearer ${adminBToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/reports/profitability').set('Authorization', `Bearer ${adminBToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/reports/purchasing').set('Authorization', `Bearer ${adminBToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/reports/customers').set('Authorization', `Bearer ${adminBToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/reports/financial').set('Authorization', `Bearer ${adminBToken}`).expect(200),
    ]);

    expect(sbSales.body.summary.invoicesCount).toBe(0); // Only Store B seeded raw invoice without items
    expect(sbInv.body.summary.totalSkus).toBe(1); // Only Store B's single watch SKU
    expect(sbProf.body.statement.operatingExpenses).toBe(0);
    expect(sbPurch.body.summary.poCount).toBe(0);
    expect(sbCust.body.items.some((c: any) => c.customerId === vipCustomerId)).toBe(false);
    expect(sbFin.body.balances.physicalCashBalance).toBe(0);
    expect(sbFin.body.balances.bankBalance).toBe(0);
  });

  it('11. Exports Excel-compatible UTF-8 BOM CSV with intact Arabic text', async () => {
    const [prodCsv, custCsv] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/v1/reports/export?section=sales-breakdown')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/export?section=customers')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
    ]);

    expect(prodCsv.headers['content-type']).toContain('text/csv');
    expect(prodCsv.text.startsWith('\uFEFF')).toBe(true);
    expect(prodCsv.text).toContain('سوار ماسي');

    expect(custCsv.text.startsWith('\uFEFF')).toBe(true);
    expect(custCsv.text).toContain('سارة محمود');
  });

  it('12. Supports accurate server-side pagination without truncating summary totals', async () => {
    const [p1, p2, p3] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/v1/reports/inventory?page=1&limit=10')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/inventory?page=2&limit=10')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/inventory?page=3&limit=10')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
    ]);

    expect(p1.body.meta.total).toBeGreaterThanOrEqual(27);
    expect(p1.body.items.length).toBe(10);
    expect(p2.body.items.length).toBe(10);
    expect(p3.body.items.length).toBeGreaterThanOrEqual(7);

    // Ensure pages are disjoint
    const ids1 = new Set(p1.body.items.map((x: any) => x.variantId));
    for (const item of p2.body.items) {
      expect(ids1.has(item.variantId)).toBe(false);
    }

    // Summary totalValuation must remain identical regardless of active page!
    expect(p1.body.summary.totalValuation).toBe(p2.body.summary.totalValuation);
    expect(p2.body.summary.totalValuation).toBe(p3.body.summary.totalValuation);
  });
});

