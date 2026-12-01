import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';

/**
 * REAL POSTGRESQL 16 INTEGRATION SUITE (Phase I)
 * Verifies Executive Control Center reconciliation against Phase H APIs,
 * period comparisons, Action Center alerts backed by PostgreSQL rows,
 * role-based section masking, and cross-store isolation.
 */
describe('Phase I: Executive Dashboard & Control Center (Real PostgreSQL Suite)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  const ts = Date.now();
  let storeAId: string;
  let storeBId: string;
  let cashierRoleId: string;

  let adminAId: string;
  let cashierAId: string;
  let adminBId: string;

  let adminAToken: string;
  let cashierAToken: string;
  let adminBToken: string;

  let categoryId: string;
  let expCatId: string;
  let revCatId: string;
  let supplierId: string;
  const createdProductIds: string[] = [];

  let varLowId: string;
  let varZeroId: string;
  let shiftAId: string;
  let closedShiftVarianceId: string;

  const todayStr = new Date().toISOString().slice(0, 10);
  const yesterdayDate = new Date(Date.now() - 86_400_000);
  const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });

    const cPerms = await prisma.permission.findMany({
      where: { code: { in: ['dashboard:view', 'pos:view', 'pos:create', 'cash_shifts:view', 'inventory:view'] } },
    });
    const cRole = await prisma.role.create({
      data: {
        code: `I_CASHIER_${ts}`,
        name: 'Phase I Cashier',
        nameAr: 'كاشير اختباري',
        permissions: { create: cPerms.map((p) => ({ permissionId: p.id })) },
      },
    });
    cashierRoleId = cRole.id;

    const storeA = await prisma.store.create({
      data: {
        code: `PG-I-A-${ts}`,
        name: 'Boutique I Alpha',
        nameAr: 'بوتيك ألفا',
        settings: {
          create: { defaultCurrency: 'EGP', defaultLanguage: 'ar', defaultTaxRate: 0.14, allowNegativeStock: false },
        },
        cashRegisters: { create: [{ name: 'Reg I-A', nameAr: 'صندوق أ' }] },
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        code: `PG-I-B-${ts}`,
        name: 'Boutique I Beta',
        nameAr: 'بوتيك بيتا',
        settings: {
          create: { defaultCurrency: 'EGP', defaultLanguage: 'ar', defaultTaxRate: 0.14, allowNegativeStock: false },
        },
        cashRegisters: { create: [{ name: 'Reg I-B', nameAr: 'صندوق ب' }] },
      },
    });
    storeBId = storeB.id;

    const pwHash = await argon2.hash('PhaseITest@2026!', { type: argon2.argon2id });

    const adminA = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `i-admin-a-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'I Admin A',
        fullNameAr: 'مدير أ',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    adminAId = adminA.id;

    const cashierA = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `i-cashier-a-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'I Cashier A',
        fullNameAr: 'كاشير أ',
        roles: { create: [{ roleId: cashierRoleId }] },
      },
    });
    cashierAId = cashierA.id;

    const adminB = await prisma.user.create({
      data: {
        storeId: storeBId,
        email: `i-admin-b-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'I Admin B',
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
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'PhaseITest@2026!' })
        .expect(200);
      return res.body.accessToken as string;
    };

    adminAToken = await login(adminA.email);
    cashierAToken = await login(cashierA.email);
    adminBToken = await login(adminB.email);

    const cat = await prisma.category.create({
      data: { code: `I-CAT-${ts}`, name: 'Atelier Watches I', nameAr: 'ساعات تالا' },
    });
    categoryId = cat.id;

    const ec = await prisma.expenseCategory.create({
      data: { name: `I Concierge ${ts}`, nameAr: `ضيافة ${ts}` },
    });
    expCatId = ec.id;

    const rc = await prisma.revenueCategory.create({
      data: { name: `I Styling ${ts}`, nameAr: `تنسيق ${ts}` },
    });
    revCatId = rc.id;

    // Create 2 Store A products: one low stock after sales, one zero stock
    const p1 = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        name: 'Royal Chrono I',
        nameAr: 'ساعة ملكية',
        sku: `I-LOW-${ts}`,
        barcode: `622910${ts}`,
        categoryId,
        purchaseCost: 100,
        sellingPrice: 250,
        minSellingPrice: 200,
        reorderPoint: 4,
        isTaxable: false,
        taxRate: 0,
      })
      .expect(201);
    createdProductIds.push(p1.body.id);
    varLowId = p1.body.variants[0].id;

    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ variantId: varLowId, quantity: 10, unitCost: 100 })
      .expect(201);

    const p2 = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        name: 'Sold Out Clutch I',
        nameAr: 'حقيبة منتهية',
        sku: `I-ZERO-${ts}`,
        barcode: `622911${ts}`,
        categoryId,
        purchaseCost: 50,
        sellingPrice: 120,
        minSellingPrice: 100,
        reorderPoint: 2,
        isTaxable: false,
        taxRate: 0,
      })
      .expect(201);
    createdProductIds.push(p2.body.id);
    varZeroId = p2.body.variants[0].id;

    await prisma.inventoryBalance.upsert({
      where: { storeId_variantId: { storeId: storeAId, variantId: varZeroId } },
      update: { quantity: 0, averageCost: 50 },
      create: { storeId: storeAId, variantId: varZeroId, quantity: 0, averageCost: 50 },
    });

    // Open CashShift A (1,000 EGP float)
    const sh = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ openingCash: 1000 })
      .expect(201);
    shiftAId = sh.body.id;

    // Also insert a historical closed shift with cash variance for Action Center warning
    const reg = await prisma.cashRegister.findFirstOrThrow({ where: { storeId: storeAId } });
    const varShift = await prisma.cashShift.create({
      data: {
        storeId: storeAId,
        cashRegisterId: reg.id,
        openedById: adminAId,
        closedById: adminAId,
        status: 'CLOSED',
        openingCash: 500,
        expectedCash: 500,
        actualCounted: 480,
        cashDifference: -20,
        openedAt: yesterdayDate,
        closedAt: new Date(),
      },
    });
    closedShiftVarianceId = varShift.id;

    // Yesterday's sale (2 * 250 = 500 EGP, COGS = 200 EGP, Gross Profit = 300 EGP, CARD)
    const invYesterday = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        idempotencyKey: `i-yest-${ts}`,
        cashShiftId: shiftAId,
        items: [{ variantId: varLowId, quantity: 2 }],
        payments: [{ paymentMethodCode: 'CARD', amount: 500, reference: 'YEST-CARD' }],
      })
      .expect(201);
    await prisma.salesInvoice.update({
      where: { id: invYesterday.body.id },
      data: { createdAt: yesterdayDate },
    });

    // Today's sale 1: 4 * 250 = 1,000 EGP CASH
    const invTodayCash = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        idempotencyKey: `i-tod-c-${ts}`,
        cashShiftId: shiftAId,
        items: [{ variantId: varLowId, quantity: 4 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 1000 }],
      })
      .expect(201);

    // Today's sale 2: 2 * 250 = 500 EGP CARD (after this, 10 - 2 - 4 - 2 = 2 remaining <= reorderPoint 4 -> LOW_STOCK alert!)
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        idempotencyKey: `i-tod-k-${ts}`,
        cashShiftId: shiftAId,
        items: [{ variantId: varLowId, quantity: 2 }],
        payments: [{ paymentMethodCode: 'CARD', amount: 500, reference: 'TOD-CARD' }],
      })
      .expect(201);

    // Today's DAMAGED return on invTodayCash (1 * 250 EGP CASH -> triggers UNUSUAL_SALES_RETURNS because DAMAGED!)
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        salesInvoiceId: invTodayCash.body.id,
        idempotencyKey: `i-ret-${ts}`,
        cashShiftId: shiftAId,
        refundMethodCode: 'CASH',
        reason: 'Strap damaged',
        items: [{ salesInvoiceItemId: invTodayCash.body.items[0].id, quantity: 1, disposition: 'DAMAGED' }],
      })
      .expect(201);

    // Approved Today Cash Expense (150 EGP) + Pending Expense (400 EGP)
    const expApp = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ categoryId: expCatId, vendor: 'Espresso Bar', amount: 150 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${expApp.body.id}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${expApp.body.id}/pay`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ amount: 150, paymentMethodCode: 'CASH', channel: 'CASH', cashShiftId: shiftAId, idempotencyKey: `i-ep-${ts}` })
      .expect(201);

    const expPend = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ categoryId: expCatId, vendor: 'Pending Rent', amount: 400 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${expPend.body.id}/submit`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    // Manual Bank Revenue Today (100 EGP)
    await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        revenueCategoryId: revCatId,
        payerName: 'Custom Gift Box',
        netAmount: 100,
        taxAmount: 0,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
      })
      .expect(201);

    // Supplier + Pending PO Approval + Overdue Purchase Invoice (800 EGP unpaid)
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ name: `Supplier I ${ts}`, nameAr: `مورد أ ${ts}` })
      .expect(201);
    supplierId = sup.body.id;

    const po = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ supplierId, items: [{ variantId: varLowId, orderedQty: 5, unitCost: 100 }] })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po.body.id}/submit`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        supplierId,
        invoiceNumber: `I-OVD-${ts}`,
        subtotal: 800,
        dueDate: yesterdayDate.toISOString(),
      })
      .expect(201);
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
      if (supplierId) {
        await prisma.supplier.deleteMany({ where: { id: supplierId } });
      }
      await prisma.expenseCategory.deleteMany({ where: { id: expCatId } });
      await prisma.revenueCategory.deleteMany({ where: { id: revCatId } });
      await prisma.category.deleteMany({ where: { id: categoryId } });
      await prisma.user.deleteMany({ where: { id: { in: [adminAId, cashierAId, adminBId] } } });
      await prisma.role.deleteMany({ where: { id: cashierRoleId } });
      await prisma.store.deleteMany({ where: { id: { in: stores } } });
      await prisma.$disconnect();
    }
  });

  it('1. Reconciles Today KPIs 1:1 against Phase H reports & maintains cash/bank separation', async () => {
    const [dashRes, hSales, hProfit, hInv, hFin] = await Promise.all([
      request(app.getHttpServer())
        .get(`/api/v1/dashboard/control-center?from=${todayStr}&to=${todayStr}`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get(`/api/v1/reports/sales-analytics?from=${todayStr}&to=${todayStr}`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get(`/api/v1/reports/profitability?from=${todayStr}&to=${todayStr}`)
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/inventory')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/reports/financial')
        .set('Authorization', `Bearer ${adminAToken}`)
        .expect(200),
    ]);

    const k = dashRes.body.kpis;
    expect(k.grossSales.value).toBe(hSales.body.summary.grossSales); // 1500
    expect(k.netSales.value).toBe(hSales.body.summary.netSales); // 1250
    expect(k.invoicesCount.value).toBe(hSales.body.summary.invoicesCount); // 2
    expect(k.grossProfit.value).toBe(hProfit.body.statement.grossProfit); // 1250 - 600 = 650 (damaged return keeps COGS)
    expect(k.operatingExpenses.value).toBe(hProfit.body.statement.operatingExpenses); // 150
    expect(k.operatingResult.value).toBe(hProfit.body.statement.operatingResult); // 650 + 100 - 150 = 600

    // Cash = 1000 open + 1000 cashSale - 250 cashRet - 150 cashExp = 1600
    // Bank = 500 yestCard + 500 todayCard + 100 bankManualRev = 1100
    expect(k.physicalCashBalance).toBe(hFin.body.balances.physicalCashBalance);
    expect(k.physicalCashBalance).toBe(1600);
    expect(k.bankBalance).toBe(hFin.body.balances.bankBalance);
    expect(k.bankBalance).toBe(1100);
    expect(k.inventoryValuation).toBe(hInv.body.summary.totalValuation); // 2 units * 100 = 200
    expect(k.outstandingSupplierLiabilities).toBe(800);
  });

  it('2. Compares against previous equivalent period accurately and supports custom multi-day filters', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/control-center?from=${todayStr}&to=${todayStr}&compareMode=previous_period`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    // Today Gross = 1500 vs Yesterday Gross = 500 => delta = +1000, +200%
    expect(res.body.kpis.grossSales.value).toBe(1500);
    expect(res.body.kpis.grossSales.previous).toBe(500);
    expect(res.body.kpis.grossSales.delta).toBe(1000);
    expect(res.body.kpis.grossSales.deltaPct).toBe(200);

    // Multi-day custom filter (yesterday + today): Gross Sales = 2000
    const combined = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/control-center?from=${yesterdayStr}&to=${todayStr}&compareMode=none`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);
    expect(combined.body.kpis.grossSales.value).toBe(2000);
    expect(combined.body.kpis.grossSales.previous).toBeNull();
  });

  it('3. Surfaces all live database Action Center alerts with accurate counts and target modules', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/control-center?from=${todayStr}&to=${todayStr}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(200);

    const types = res.body.actionCenter.map((a: any) => a.type);
    expect(types).toEqual(
      expect.arrayContaining([
        'OUT_OF_STOCK',
        'LOW_STOCK',
        'PENDING_PURCHASE_APPROVAL',
        'PENDING_EXPENSE_APPROVAL',
        'UNCLOSED_CASH_SHIFTS',
        'SUPPLIER_PAYMENT_REMINDER',
        'UNUSUAL_SALES_RETURNS',
        'SHIFT_VARIANCE_WARNING',
      ])
    );

    const expAlert = res.body.actionCenter.find((a: any) => a.type === 'PENDING_EXPENSE_APPROVAL');
    expect(expAlert.count).toBe(1);
    expect(expAlert.amount).toBe(400);
    expect(expAlert.targetModule).toBe('expenses');

    const supAlert = res.body.actionCenter.find((a: any) => a.type === 'SUPPLIER_PAYMENT_REMINDER');
    expect(supAlert.severity).toBe('danger'); // overdue
    expect(supAlert.amount).toBe(800);
    expect(supAlert.targetModule).toBe('suppliers');

    expect(closedShiftVarianceId).toBeTruthy();
  });

  it('4. Enforces role-based visibility for Cashier (hides financial/profitability/purchasing data)', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/control-center?from=${todayStr}&to=${todayStr}`)
      .set('Authorization', `Bearer ${cashierAToken}`)
      .expect(200);

    expect(res.body.visibility.sales).toBe(true);
    expect(res.body.visibility.inventory).toBe(true);
    expect(res.body.visibility.finance).toBe(false);
    expect(res.body.visibility.profitability).toBe(false);
    expect(res.body.visibility.purchasing).toBe(false);

    expect(res.body.kpis.grossSales.value).toBe(1500);
    expect(res.body.kpis.grossProfit).toBeNull();
    expect(res.body.kpis.operatingResult).toBeNull();
    expect(res.body.kpis.physicalCashBalance).toBeNull();
    expect(res.body.kpis.bankBalance).toBeNull();
    expect(res.body.financialPosition).toBeNull();

    const alertTypes = res.body.actionCenter.map((a: any) => a.type);
    expect(alertTypes).not.toContain('PENDING_EXPENSE_APPROVAL');
    expect(alertTypes).not.toContain('PENDING_PURCHASE_APPROVAL');
    expect(alertTypes).not.toContain('SUPPLIER_PAYMENT_REMINDER');
  });

  it('5. Handles empty Store B datasets cleanly and blocks cross-store access (403)', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/dashboard/control-center?storeId=${storeBId}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .expect(403);

    const storeBRes = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/control-center?from=${todayStr}&to=${todayStr}`)
      .set('Authorization', `Bearer ${adminBToken}`)
      .expect(200);

    expect(storeBRes.body.store.id).toBe(storeBId);
    expect(storeBRes.body.kpis.grossSales.value).toBe(0);
    expect(storeBRes.body.kpis.netSales.value).toBe(0);
    expect(storeBRes.body.kpis.physicalCashBalance).toBe(0);
    expect(storeBRes.body.kpis.bankBalance).toBe(0);
    expect(storeBRes.body.kpis.inventoryValuation).toBe(0);
    expect(storeBRes.body.actionCenter).toEqual([]);
  });
});

