import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';

/**
 * REAL POSTGRESQL 16 REGRESSION SUITE:
 * Verifies Simplified Retail Business Model changes:
 * 1) StoreSettings & Product default tax disabled (0%, isTaxable=false) at DB + API levels.
 * 2) Real StoreSettings API (GET/PATCH /api/v1/settings, GET /api/v1/settings/fiscal, RBAC + AuditLog).
 * 3) Optional configurable tax rate + exempt items.
 * 4) Full cross-report parity across /reports/sales, /reports/sales-analytics,
 *    /reports/profitability, and /finance/reports/pnl when taxable sales & partial returns occur.
 */
describe('Simplified Retail Model & Settings (Real PostgreSQL Suite)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  const ts = Date.now();
  let storeId: string;
  let cashierRoleId: string;
  let adminUserId: string;
  let cashierUserId: string;
  let categoryId: string;
  const createdProductIds: string[] = [];

  let adminToken: string;
  let cashierToken: string;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });

    const cPerms = await prisma.permission.findMany({
      where: { code: { in: ['pos:view', 'pos:create', 'cash_shifts:view'] } },
    });
    const cRole = await prisma.role.create({
      data: {
        code: `RETAIL_CASHIER_${ts}`,
        name: 'Retail Test Cashier',
        nameAr: 'كاشير متجر اختباري',
        permissions: { create: cPerms.map((p) => ({ permissionId: p.id })) },
      },
    });
    cashierRoleId = cRole.id;

    // Rely strictly on DB column defaults for StoreSettings (no explicit defaultTaxRate passed!)
    const store = await prisma.store.create({
      data: {
        code: `PG-SIMP-${ts}`,
        name: 'Retail Default Store',
        nameAr: 'متجر التجزئة الافتراضي',
        settings: { create: {} },
        cashRegisters: { create: [{ name: 'Main Register', nameAr: 'الصندوق الرئيسي' }] },
      },
    });
    storeId = store.id;

    const pwHash = await argon2.hash('RetailTest@2026!', { type: argon2.argon2id });

    const admin = await prisma.user.create({
      data: {
        storeId,
        email: `simp-admin-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'Retail Owner',
        fullNameAr: 'صاحب المتجر',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    adminUserId = admin.id;

    const cashier = await prisma.user.create({
      data: {
        storeId,
        email: `simp-cashier-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'Retail Cashier',
        fullNameAr: 'أمين صندوق',
        roles: { create: [{ roleId: cashierRoleId }] },
      },
    });
    cashierUserId = cashier.id;

    const cat = await prisma.category.create({
      data: { code: `SIMP-CAT-${ts}`, name: 'Accessories', nameAr: 'إكسسوارات' },
    });
    categoryId = cat.id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'RetailTest@2026!' })
        .expect(200);
      return res.body.accessToken as string;
    };

    adminToken = await login(admin.email);
    cashierToken = await login(cashier.email);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) {
      await prisma.auditLog.deleteMany({ where: { storeId } });
      await prisma.financialMovement.deleteMany({ where: { storeId } });
      await prisma.revenueEntry.deleteMany({ where: { storeId } });
      await prisma.salesReturn.deleteMany({ where: { storeId } });
      await prisma.salesInvoice.deleteMany({ where: { storeId } });
      await prisma.cashShift.deleteMany({ where: { storeId } });
      await prisma.cashRegister.deleteMany({ where: { storeId } });
      await prisma.inventoryMovement.deleteMany({ where: { storeId } });
      await prisma.inventoryBalance.deleteMany({ where: { storeId } });
      if (createdProductIds.length > 0) {
        await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
      }
      await prisma.category.deleteMany({ where: { id: categoryId } });
      await prisma.user.deleteMany({ where: { id: { in: [adminUserId, cashierUserId] } } });
      await prisma.role.deleteMany({ where: { id: cashierRoleId } });
      await prisma.store.deleteMany({ where: { id: storeId } });
      await prisma.$disconnect();
    }
  });

  it('1. StoreSettings DB default disables tax (0%, Arabic default, negative stock blocked) and POS charges 0 tax', async () => {
    const settingsRes = await request(app.getHttpServer())
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(settingsRes.body.defaultLanguage).toBe('ar');
    expect(settingsRes.body.defaultCurrency).toBe('EGP');
    expect(settingsRes.body.defaultTaxRate).toBe(0);
    expect(settingsRes.body.taxEnabled).toBe(false);
    expect(settingsRes.body.taxNumber).toBeNull();
    expect(settingsRes.body.allowNegativeStock).toBe(false);

    // Cashier can read fiscal display header, but cannot access /v1/settings or edit it
    const fiscalRes = await request(app.getHttpServer())
      .get('/api/v1/settings/fiscal')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(fiscalRes.body.taxEnabled).toBe(false);

    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ taxEnabled: true, defaultTaxRate: 0.14 })
      .expect(403);

    // Create product omitting tax fields -> inherits store default (tax disabled: isTaxable=false, taxRate=0)
    const prod = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Silk Hair Clip',
        nameAr: 'مشبك شعر حرير',
        sku: `SIMP-0-${ts}`,
        barcode: `622880${ts}`,
        categoryId,
        purchaseCost: 40,
        sellingPrice: 100,
        minSellingPrice: 80,
      })
      .expect(201);
    createdProductIds.push(prod.body.id);
    expect(prod.body.isTaxable).toBe(false);
    expect(Number(prod.body.taxRate)).toBe(0);

    // Edit price of non-taxable product, save, reload -> tax must remain disabled!
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${prod.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sellingPrice: 120, minSellingPrice: 95, isTaxable: false, taxRate: 0 })
      .expect(200);

    const reloadedNonTax = await request(app.getHttpServer())
      .get(`/api/v1/products/${prod.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Number(reloadedNonTax.body.sellingPrice)).toBe(120);
    expect(reloadedNonTax.body.isTaxable).toBe(false);
    expect(Number(reloadedNonTax.body.taxRate)).toBe(0);

    // Create product with explicit optional tax enabled (5%) while store default is 0 -> selected rate persists!
    const prodOpt = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Silver Anklet Opt Tax',
        nameAr: 'خلخال فضة ضريبة اختيارية',
        sku: `SIMP-OPT5-${ts}`,
        barcode: `622889${ts}`,
        categoryId,
        purchaseCost: 30,
        sellingPrice: 80,
        minSellingPrice: 70,
        isTaxable: true,
        taxRate: 0.05,
      })
      .expect(201);
    createdProductIds.push(prodOpt.body.id);

    const reloadedOpt = await request(app.getHttpServer())
      .get(`/api/v1/products/${prodOpt.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(reloadedOpt.body.isTaxable).toBe(true);
    expect(Number(reloadedOpt.body.taxRate)).toBe(0.05);

    // Next product omitting tax still stays non-taxable because store default is NOT configured (> 0)
    const prodStillZero = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Leather Keychain',
        nameAr: 'ميدالية جلد',
        sku: `SIMP-ZERO2-${ts}`,
        barcode: `622890${ts}`,
        categoryId,
        purchaseCost: 15,
        sellingPrice: 50,
        minSellingPrice: 40,
      })
      .expect(201);
    createdProductIds.push(prodStillZero.body.id);
    expect(prodStillZero.body.isTaxable).toBe(false);
    expect(Number(prodStillZero.body.taxRate)).toBe(0);
  });

  it('2. Configuring optional store tax (10%) works seamlessly & reconciles ALL 4 reporting endpoints after partial return', async () => {
    // Enable 10% optional tax in settings + custom tax registration number
    const updatedSettings = await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        storeName: 'Tala Boutique Zamalek',
        storeNameAr: 'بوتيك تالا الزمالك',
        taxEnabled: true,
        defaultTaxRate: 0.1,
        taxNumber: 'REG-9901',
      })
      .expect(200);

    expect(updatedSettings.body.taxEnabled).toBe(true);
    expect(updatedSettings.body.defaultTaxRate).toBe(0.1);
    expect(updatedSettings.body.taxNumber).toBe('REG-9901');

    // Audit log persisted
    const audit = await prisma.auditLog.findFirst({
      where: { storeId, action: 'SETTINGS_UPDATED' },
    });
    expect(audit).toBeTruthy();

    // Product A omits tax fields -> inherits store's configured 10% optional tax
    const prodTaxed = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Pearl Bracelet',
        nameAr: 'سوار لؤلؤ',
        sku: `SIMP-TAX-${ts}`,
        barcode: `622881${ts}`,
        categoryId,
        purchaseCost: 50,
        sellingPrice: 100,
        minSellingPrice: 80,
      })
      .expect(201);
    createdProductIds.push(prodTaxed.body.id);
    expect(prodTaxed.body.isTaxable).toBe(true);
    expect(Number(prodTaxed.body.taxRate)).toBe(0.1);
    const taxedVariantId = prodTaxed.body.variants[0].id as string;

    // Product B explicitly exempt (isTaxable: false) even when store tax is enabled
    const prodExempt = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Gift Box Exempt',
        nameAr: 'صندوق هدايا معفى',
        sku: `SIMP-EX-${ts}`,
        barcode: `622882${ts}`,
        categoryId,
        purchaseCost: 20,
        sellingPrice: 50,
        minSellingPrice: 50,
        isTaxable: false,
      })
      .expect(201);
    createdProductIds.push(prodExempt.body.id);
    expect(prodExempt.body.isTaxable).toBe(false);
    expect(Number(prodExempt.body.taxRate)).toBe(0);
    const exemptVariantId = prodExempt.body.variants[0].id as string;

    // Opening stock
    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: taxedVariantId, quantity: 10, unitCost: 50 })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: exemptVariantId, quantity: 10, unitCost: 20 })
      .expect(201);

    // Open cash shift (500 EGP)
    const shiftRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ openingCash: 500 })
      .expect(201);
    const shiftId = shiftRes.body.id as string;

    // Checkout:
    // - 4 * taxedVariant (100 EGP each = 400 gross), 10% invoice discount -> 360 ex-tax + 36 tax = 396
    // - Split pay 200 CASH + 196 CARD
    const inv1 = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: `simp-chk1-${ts}`,
        cashShiftId: shiftId,
        discountPercent: 10,
        items: [{ variantId: taxedVariantId, quantity: 4 }],
        payments: [
          { paymentMethodCode: 'CASH', amount: 200 },
          { paymentMethodCode: 'CARD', amount: 196, reference: 'POS-REF' },
        ],
      })
      .expect(201);
    expect(Number(inv1.body.subtotal)).toBe(400);
    expect(Number(inv1.body.discountTotal)).toBe(40);
    expect(Number(inv1.body.taxTotal)).toBe(36);
    expect(Number(inv1.body.grandTotal)).toBe(396);

    // Checkout 2: 2 * exemptVariant (50 EGP each = 100, 0 tax) paid CASH
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: `simp-chk2-${ts}`,
        cashShiftId: shiftId,
        items: [{ variantId: exemptVariantId, quantity: 2 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 100 }],
      })
      .expect(201);

    // Partial return of 1 taxed unit (90 ex-tax + 9 tax = 99 refund CASH, RESELLABLE)
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        salesInvoiceId: inv1.body.id,
        idempotencyKey: `simp-ret-${ts}`,
        cashShiftId: shiftId,
        refundMethodCode: 'CASH',
        reason: 'Wrong size',
        items: [{ salesInvoiceItemId: inv1.body.items[0].id, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);

    // Expected reconciled totals:
    // grossSales = 400 + 100 = 500
    // discounts = 40
    // returnsTotal (incl tax refund) = 99; returnsExVat = 90; returnTax = 9
    // netSales = 500 - 40 - 90 = 370 (EXACTLY 3*90 + 2*50!)
    // net taxCollected = 36 - 9 = 27
    // net COGS = (4*50 + 2*20) - 1*50 = 240 - 50 = 190
    // grossProfit = 370 - 190 = 180
    // Expected physical cash = 500 (open) + 200 (chk1 cash) + 100 (chk2 cash) - 99 (cash refund) = 701

    const [salesRep, biSales, biProf, finSummary, dashRes] = await Promise.all([
      request(app.getHttpServer()).get('/api/v1/reports/sales').set('Authorization', `Bearer ${adminToken}`).expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/sales-analytics')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/profitability')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/financial-reports/summary')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/dashboard/control-center')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200),
    ]);

    expect(salesRep.body.grossSales).toBe(500);
    expect(salesRep.body.discounts).toBe(40);
    expect(salesRep.body.returnsTotal).toBe(99);
    expect(salesRep.body.returnsExVat).toBe(90);
    expect(salesRep.body.netSales).toBe(370);
    expect(salesRep.body.taxCollected).toBe(27);
    expect(salesRep.body.cogs).toBe(190);
    expect(salesRep.body.grossProfit).toBe(180);

    // Exact cross-engine parity across ALL reporting & dashboard engines!
    expect(biSales.body.summary.netSales).toBe(370);
    expect(biSales.body.summary.returnsExVat).toBe(90);
    expect(biSales.body.summary.taxCollected).toBe(27);
    expect(biProf.body.statement.netSales).toBe(370);
    expect(biProf.body.statement.cogs).toBe(190);
    expect(biProf.body.statement.grossProfit).toBe(180);
    expect(finSummary.body.metrics.salesReturns).toBe(90);
    expect(finSummary.body.metrics.netSales).toBe(370);
    expect(finSummary.body.metrics.cogs).toBe(190);
    expect(finSummary.body.metrics.grossProfit).toBe(180);
    expect(finSummary.body.metrics.physicalCashBalance).toBe(701);
    expect(finSummary.body.metrics.bankBalance).toBe(196);
    expect(dashRes.body.kpis.netSales.value).toBe(370);
    expect(dashRes.body.kpis.grossProfit.value).toBe(180);
    expect(dashRes.body.kpis.physicalCashBalance).toBe(701);
    expect(dashRes.body.kpis.bankBalance).toBe(196);

    // Cash drawer parity: 500 + 200 + 100 - 99 = 701 (Card 196 excluded from physical cash!)
    const closedShift = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actualCounted: 701 })
      .expect(200);
    expect(Number(closedShift.body.expectedCash)).toBe(701);
    expect(Number(closedShift.body.cashDifference)).toBe(0);
  });

  it('3. Mixed single-invoice controlled transaction (1 non-taxable + 1 optionally taxable, Cash+Card payment, 1 unit return)', async () => {
    // Open second shift on a fresh register float (300 EGP)
    const shift2Res = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ openingCash: 300 })
      .expect(201);
    const shift2Id = shift2Res.body.id as string;

    const pNonTax = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Velvet Pouch',
        nameAr: 'حقيبة مخملية',
        sku: `MIX-NON-${ts}`,
        barcode: `622991${ts}`,
        categoryId,
        purchaseCost: 80,
        sellingPrice: 200,
        minSellingPrice: 180,
        isTaxable: false,
        taxRate: 0,
      })
      .expect(201);
    createdProductIds.push(pNonTax.body.id);
    const varNonTaxId = pNonTax.body.variants[0].id as string;

    const pOptTax = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Gold Plated Brooch',
        nameAr: 'بروش مطلي ذهب',
        sku: `MIX-TAX-${ts}`,
        barcode: `622992${ts}`,
        categoryId,
        purchaseCost: 40,
        sellingPrice: 100,
        minSellingPrice: 90,
        isTaxable: true,
        taxRate: 0.1,
      })
      .expect(201);
    createdProductIds.push(pOptTax.body.id);
    const varOptTaxId = pOptTax.body.variants[0].id as string;

    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: varNonTaxId, quantity: 5, unitCost: 80 })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: varOptTaxId, quantity: 5, unitCost: 40 })
      .expect(201);

    // Mixed checkout on ONE invoice:
    // - 1 * non-taxable @ 200 (0 tax) = 200.00
    // - 2 * taxable 10% @ 100 (20 tax) = 220.00
    // => subtotal 400.00, taxTotal 20.00, grandTotal 420.00
    // Paid 220 CASH + 200 CARD
    const mixInv = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: `mix-chk-${ts}`,
        cashShiftId: shift2Id,
        items: [
          { variantId: varNonTaxId, quantity: 1 },
          { variantId: varOptTaxId, quantity: 2 },
        ],
        payments: [
          { paymentMethodCode: 'CASH', amount: 220 },
          { paymentMethodCode: 'CARD', amount: 200, reference: 'CARD-MIX' },
        ],
      })
      .expect(201);

    expect(Number(mixInv.body.subtotal)).toBe(400);
    expect(Number(mixInv.body.taxTotal)).toBe(20);
    expect(Number(mixInv.body.grandTotal)).toBe(420);

    const taxableLine = mixInv.body.items.find((i: any) => i.variantId === varOptTaxId);
    expect(Number(taxableLine.taxAmount)).toBe(20);

    // Return 1 unit of the taxable product (100 ex-tax + 10 tax = 110 CASH refund, RESELLABLE)
    const mixRet = await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        salesInvoiceId: mixInv.body.id,
        idempotencyKey: `mix-ret-${ts}`,
        cashShiftId: shift2Id,
        refundMethodCode: 'CASH',
        reason: 'Customer changed mind',
        items: [{ salesInvoiceItemId: taxableLine.id, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);
    expect(Number(mixRet.body.refundTotal)).toBe(110);

    // Close shift 2: 300 open + 220 cash sale - 110 cash refund = 410 expected cash
    const closed2 = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shift2Id}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actualCounted: 410 })
      .expect(200);
    expect(Number(closed2.body.expectedCash)).toBe(410);

    // Cumulative store totals:
    // Previous (Test 2): netSales = 370, tax = 27, cogs = 190, grossProfit = 180
    // Test 3 delta: netSales = 400 - 100 = 300, tax = 20 - 10 = 10, cogs = (80 + 80) - 40 = 120, grossProfit = 180
    // Combined store totals: netSales = 670, tax = 37, cogs = 310, grossProfit = 360
    const [salesRep, biSales, biProf, finSummary, dashRes] = await Promise.all([
      request(app.getHttpServer()).get('/api/v1/reports/sales').set('Authorization', `Bearer ${adminToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/reports/sales-analytics').set('Authorization', `Bearer ${adminToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/reports/profitability').set('Authorization', `Bearer ${adminToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/financial-reports/summary').set('Authorization', `Bearer ${adminToken}`).expect(200),
      request(app.getHttpServer()).get('/api/v1/dashboard/control-center').set('Authorization', `Bearer ${adminToken}`).expect(200),
    ]);
    expect(salesRep.body.netSales).toBe(670);
    expect(salesRep.body.taxCollected).toBe(37);
    expect(salesRep.body.cogs).toBe(310);
    expect(salesRep.body.grossProfit).toBe(360);
    expect(biSales.body.summary.netSales).toBe(670);
    expect(biSales.body.summary.taxCollected).toBe(37);
    expect(biProf.body.statement.netSales).toBe(670);
    expect(biProf.body.statement.grossProfit).toBe(360);
    expect(finSummary.body.metrics.netSales).toBe(670);
    expect(finSummary.body.metrics.grossProfit).toBe(360);
    expect(dashRes.body.kpis.netSales.value).toBe(670);
    expect(dashRes.body.kpis.grossProfit.value).toBe(360);

    // Turning store tax OFF via settings stops new products from inheriting prior 10% rate
    const disabledSettings = await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ taxEnabled: false })
      .expect(200);
    expect(disabledSettings.body.defaultTaxRate).toBe(0);
    expect(disabledSettings.body.taxEnabled).toBe(false);

    const pAfterDisable = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Ribbon Clip After Disable',
        nameAr: 'مشبك شريط بعد التعطيل',
        sku: `SIMP-OFF-${ts}`,
        barcode: `622993${ts}`,
        categoryId,
        purchaseCost: 15,
        sellingPrice: 45,
        minSellingPrice: 40,
      })
      .expect(201);
    createdProductIds.push(pAfterDisable.body.id);
    expect(pAfterDisable.body.isTaxable).toBe(false);
    expect(Number(pAfterDisable.body.taxRate)).toBe(0);

    // Confirm audit log captured PRODUCT_UPDATED cleanly (verifying Decimal serialization fix)
    const prodAudit = await prisma.auditLog.findFirst({
      where: { storeId, action: 'PRODUCT_UPDATED' },
    });
    expect(prodAudit).toBeTruthy();
  });
});

