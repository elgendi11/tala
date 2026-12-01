import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';

/**
 * REAL POSTGRESQL INTEGRATION & FINANCIAL RECONCILIATION SUITE (Phase F.1)
 * Runs directly against PostgreSQL 16 via DATABASE_URL.
 * Uses isolated test store records and cleans up ONLY its own created test stores on exit.
 */
describe('Phase F.1: Real PostgreSQL Integration, Concurrency, Security & Financial Reconciliation', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  let storeAId: string;
  let storeBId: string;
  let categoryId: string;
  let adminUserId: string;
  let cashier1UserId: string;
  let cashier2UserId: string;
  let storeBUserId: string;

  let adminToken: string;
  let cashier1Token: string;
  let cashier2Token: string;
  let storeBToken: string;

  let product100Id: string;
  let variant100Id: string; // 100 EGP item (tax-exempt for exact reconciliation math)
  let product300Id: string;
  let variant300Id: string; // 300 EGP item (tax-exempt for exact reconciliation math)
  let productLastId: string;
  let variantLastUnitId: string; // 1-unit stock item for concurrency race test
  let testSupplierId: string | undefined;

  let shiftId: string;
  let cashInvoiceId: string;
  let cashInvoiceItemId: string;
  let cardInvoiceId: string;
  let cardInvoiceItemId: string;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    const ts = Date.now();
    const cat = await prisma.category.findFirstOrThrow();
    categoryId = cat.id;

    // Ensure Cashier role has operational permissions for real DB testing
    const cashierRole = await prisma.role.findUniqueOrThrow({ where: { code: 'CASHIER' } });
    const cashierPermCodes = [
      'pos:view',
      'pos:create',
      'invoices:view',
      'cash_shifts:view',
      'cash_shifts:create',
      'cash_shifts:edit',
      'sales_returns:view',
      'sales_returns:create',
      'customers:view',
      'customers:create',
    ];
    for (const code of cashierPermCodes) {
      const perm = await prisma.permission.findUnique({ where: { code } });
      if (perm) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: cashierRole.id, permissionId: perm.id } },
          update: {},
          create: { roleId: cashierRole.id, permissionId: perm.id },
        });
      }
    }

    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });

    // Create isolated test stores A & B so production/seeded store CAI-01 is never polluted
    const storeA = await prisma.store.create({
      data: {
        code: `F1-A-${ts}`,
        name: 'Test Store A',
        nameAr: 'متجر اختبار أ',
        settings: {
          create: { defaultCurrency: 'EGP', defaultLanguage: 'ar', defaultTaxRate: 0.14, allowNegativeStock: false },
        },
        cashRegisters: {
          create: [{ name: 'F1 Register A', nameAr: 'صندوق أ' }],
        },
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        code: `F1-B-${ts}`,
        name: 'Test Store B',
        nameAr: 'متجر اختبار ب',
        settings: {
          create: { defaultCurrency: 'EGP', defaultLanguage: 'ar', defaultTaxRate: 0.14, allowNegativeStock: false },
        },
        cashRegisters: {
          create: [{ name: 'F1 Register B', nameAr: 'صندوق ب' }],
        },
      },
    });
    storeBId = storeB.id;

    const pwHash = await argon2.hash('F1Test@2026!', { type: argon2.argon2id });

    const admin = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `f1-admin-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'F1 Admin',
        fullNameAr: 'مدير',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    adminUserId = admin.id;

    const c1 = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `f1-cashier1-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'F1 Cashier 1',
        fullNameAr: 'كاشير 1',
        roles: { create: [{ roleId: cashierRole.id }] },
      },
    });
    cashier1UserId = c1.id;

    const c2 = await prisma.user.create({
      data: {
        storeId: storeAId,
        email: `f1-cashier2-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'F1 Cashier 2',
        fullNameAr: 'كاشير 2',
        roles: { create: [{ roleId: cashierRole.id }] },
      },
    });
    cashier2UserId = c2.id;

    const sbUser = await prisma.user.create({
      data: {
        storeId: storeBId,
        email: `f1-storeb-${ts}@tala.luxury`,
        passwordHash: pwHash,
        fullName: 'Store B Admin',
        fullNameAr: 'مدير ب',
        roles: { create: [{ roleId: superAdminRole.id }] },
      },
    });
    storeBUserId = sbUser.id;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = async (email: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'F1Test@2026!' })
        .expect(200);
      return r.body.accessToken as string;
    };

    adminToken = await login(admin.email);
    cashier1Token = await login(c1.email);
    cashier2Token = await login(c2.email);
    storeBToken = await login(sbUser.email);

    // Create 3 test products in Store A
    const p100 = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Silver Bracelet 100',
        nameAr: 'سوار فضي 100',
        sku: `F1-100-${ts}`,
        barcode: `622101${ts}`,
        categoryId,
        purchaseCost: 50,
        sellingPrice: 100,
        minSellingPrice: 80,
        isTaxable: false,
        taxRate: 0,
      })
      .expect(201);
    product100Id = p100.body.id;
    variant100Id = p100.body.variants[0].id;

    const p300 = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Gold Ring 300',
        nameAr: 'خاتم ذهبي 300',
        sku: `F1-300-${ts}`,
        barcode: `622301${ts}`,
        categoryId,
        purchaseCost: 150,
        sellingPrice: 300,
        minSellingPrice: 250,
        isTaxable: false,
        taxRate: 0,
      })
      .expect(201);
    product300Id = p300.body.id;
    variant300Id = p300.body.variants[0].id;

    const pLast = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Limited Edition Tourbillon',
        nameAr: 'ساعة إصدار محدود',
        sku: `F1-LAST-${ts}`,
        barcode: `622999${ts}`,
        categoryId,
        purchaseCost: 500,
        sellingPrice: 1000,
        minSellingPrice: 900,
        isTaxable: false,
        taxRate: 0,
      })
      .expect(201);
    productLastId = pLast.body.id;
    variantLastUnitId = pLast.body.variants[0].id;

    // Seed opening stock: 10 units @ 50 EGP, 5 units @ 150 EGP, 1 unit @ 500 EGP
    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: variant100Id, quantity: 10, unitCost: 50 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: variant300Id, quantity: 5, unitCost: 150 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId: variantLastUnitId, quantity: 1, unitCost: 500 })
      .expect(201);
  });

  afterAll(async () => {
    if (app) await app.close();
    // Clean up ONLY isolated F1 test data
    if (prisma) {
      await prisma.auditLog.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.revenueEntry.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.salesReturn.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.salesInvoice.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.cashShift.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.cashRegister.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.purchaseReturn.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.supplierPayment.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.purchaseInvoice.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.goodsReceipt.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.purchaseOrder.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.inventoryMovement.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.inventoryBalance.deleteMany({ where: { storeId: { in: [storeAId, storeBId] } } });
      await prisma.product.deleteMany({ where: { id: { in: [product100Id, product300Id, productLastId] } } });
      if (testSupplierId) {
        await prisma.supplier.deleteMany({ where: { id: testSupplierId } });
      }
      await prisma.user.deleteMany({
        where: { id: { in: [adminUserId, cashier1UserId, cashier2UserId, storeBUserId] } },
      });
      await prisma.store.deleteMany({ where: { id: { in: [storeAId, storeBId] } } });
      await prisma.$disconnect();
    }
  });

  it('1. Rejects checkout on closed / missing shift', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: 'f1-no-shift',
        items: [{ variantId: variant100Id, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 100 }],
      })
      .expect(400);
  });

  it('2. Financial Reconciliation Scenario Step 1: Open Shift with 1,000 EGP', async () => {
    const shiftRes = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ openingCash: 1000 })
      .expect(201);

    shiftId = shiftRes.body.id;
    expect(shiftRes.body.summary.expectedCash).toBe(1000);
  });

  it('3. Financial Reconciliation Scenario Step 2: Cash Sale = 500 EGP, Card Sale = 300 EGP', async () => {
    // 5 units * 100 EGP = 500 EGP cash sale
    const cashSale = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: `f1-cash-500-${Date.now()}`,
        cashShiftId: shiftId,
        items: [{ variantId: variant100Id, quantity: 5 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 500 }],
      })
      .expect(201);
    cashInvoiceId = cashSale.body.id;
    cashInvoiceItemId = cashSale.body.items[0].id;

    // 1 unit * 300 EGP = 300 EGP card sale (excluded from physical cash!)
    const cardSale = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: `f1-card-300-${Date.now()}`,
        cashShiftId: shiftId,
        items: [{ variantId: variant300Id, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CARD', amount: 300, reference: 'MEEZA-001' }],
      })
      .expect(201);
    cardInvoiceId = cardSale.body.id;
    cardInvoiceItemId = cardSale.body.items[0].id;

    // Verify underpayment & overpayment rejected (400)
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: `f1-underpay-${Date.now()}`,
        cashShiftId: shiftId,
        items: [{ variantId: variant100Id, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 90 }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: `f1-overpay-${Date.now()}`,
        cashShiftId: shiftId,
        items: [{ variantId: variant100Id, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 120 }],
      })
      .expect(400);
  });

  it('4. Financial Reconciliation Scenario Step 3: Cash Refund = 100 EGP, Cash Expense (CASH_OUT) = 50 EGP -> Expected Cash = 1,350 EGP', async () => {
    // Partial return 1 unit @ 100 EGP (RESELLABLE)
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        salesInvoiceId: cashInvoiceId,
        idempotencyKey: `f1-ret-100-${Date.now()}`,
        refundMethodCode: 'CASH',
        cashShiftId: shiftId,
        reason: 'Customer exchange',
        items: [{ salesInvoiceItemId: cashInvoiceItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);

    // Cash expense / cash out = 50 EGP
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/movements`)
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ type: 'CASH_OUT', amount: 50, reason: 'Boutique courier expense' })
      .expect(201);

    const shiftNow = await request(app.getHttpServer())
      .get('/api/v1/cash-shifts/current')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .expect(200);

    // 1,000 + 500 - 100 - 50 = 1,350 EGP
    expect(shiftNow.body.summary.expectedCash).toBe(1350);

    // Verify Card invoice + return damaged/quarantined does NOT restore resellable stock
    // Split payment test: 1 unit @ 100 EGP paid 60 CASH + 40 CARD? No, let's check sales report & DB state first before extra sales!
    const dbRevenues = await prisma.revenueEntry.findMany({ where: { storeId: storeAId } });
    const netRecognized = dbRevenues.reduce((s, r) => s + Number(r.grossAmount), 0);
    // 500 + 300 - 100 = 700 EGP
    expect(netRecognized).toBe(700);

    // Verify Inventory balance: started 10, sold 5, returned 1 => 6
    const bal100 = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variant100Id } },
    });
    expect(bal100.quantity).toBe(6);

    // Verify Sales Report COGS & Gross Profit:
    // Sold 5*50 + 1*150 = 400; Returned 1*50 = 50 -> Net COGS = 350; Net Sales = 700 -> Gross Profit = 350
    const rep = await request(app.getHttpServer())
      .get('/api/v1/reports/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(rep.body.grossSales).toBe(800);
    expect(rep.body.returnsTotal).toBe(100);
    expect(rep.body.netSales).toBe(700);
    expect(rep.body.cogs).toBe(350);
    expect(rep.body.grossProfit).toBe(350);
    expect(rep.body.paymentBreakdown.CASH).toBe(500);
    expect(rep.body.paymentBreakdown.CARD).toBe(300);
  });

  it('5. Real PostgreSQL Concurrency: Two simultaneous checkouts for the LAST 1 unit -> exactly 1 succeeds (201) & 1 fails (400), stock=0', async () => {
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${cashier1Token}`)
        .send({
          idempotencyKey: `f1-race-1-${Date.now()}`,
          cashShiftId: shiftId,
          items: [{ variantId: variantLastUnitId, quantity: 1 }],
          payments: [{ paymentMethodCode: 'CARD', amount: 1000 }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${cashier1Token}`)
        .send({
          idempotencyKey: `f1-race-2-${Date.now()}`,
          cashShiftId: shiftId,
          items: [{ variantId: variantLastUnitId, quantity: 1 }],
          payments: [{ paymentMethodCode: 'CARD', amount: 1000 }],
        }),
    ]);

    const sorted = [r1.status, r2.status].sort();
    expect(sorted).toEqual([201, 400]);

    const balLast = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variantLastUnitId } },
    });
    expect(balLast.quantity).toBe(0);
  });

  it('6. Real PostgreSQL Rollback: Multi-line checkout failing on 2nd line rolls back 1st line deduction', async () => {
    const balBefore = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variant100Id } },
    });

    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: `f1-rollback-${Date.now()}`,
        cashShiftId: shiftId,
        items: [
          { variantId: variant100Id, quantity: 1 },
          { variantId: variantLastUnitId, quantity: 1 }, // 0 left -> fails!
        ],
        payments: [{ paymentMethodCode: 'CARD', amount: 1100 }],
      })
      .expect(400);

    const balAfter = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variant100Id } },
    });
    expect(balAfter.quantity).toBe(balBefore.quantity);
  });

  it('7. Concurrent duplicate checkout idempotency & concurrent sales returns protection', async () => {
    const dupKey = `f1-idem-dup-${Date.now()}`;
    const [d1, d2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${cashier1Token}`)
        .send({
          idempotencyKey: dupKey,
          cashShiftId: shiftId,
          items: [{ variantId: variant100Id, quantity: 1 }],
          payments: [{ paymentMethodCode: 'CARD', amount: 100 }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${cashier1Token}`)
        .send({
          idempotencyKey: dupKey,
          cashShiftId: shiftId,
          items: [{ variantId: variant100Id, quantity: 1 }],
          payments: [{ paymentMethodCode: 'CARD', amount: 100 }],
        }),
    ]);
    expect([d1.status, d2.status].sort()).toEqual([201, 409]);

    // Concurrent sales returns for the single unit on cardInvoiceId -> only 1 succeeds!
    const [ret1, ret2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/sales-returns')
        .set('Authorization', `Bearer ${cashier1Token}`)
        .send({
          salesInvoiceId: cardInvoiceId,
          idempotencyKey: `f1-cret-1-${Date.now()}`,
          refundMethodCode: 'CARD',
          items: [{ salesInvoiceItemId: cardInvoiceItemId, quantity: 1, disposition: 'DAMAGED' }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/sales-returns')
        .set('Authorization', `Bearer ${cashier1Token}`)
        .send({
          salesInvoiceId: cardInvoiceId,
          idempotencyKey: `f1-cret-2-${Date.now()}`,
          refundMethodCode: 'CARD',
          items: [{ salesInvoiceItemId: cardInvoiceItemId, quantity: 1, disposition: 'DAMAGED' }],
        }),
    ]);
    expect([ret1.status, ret2.status].sort()).toEqual([201, 400]);

    // Verify DAMAGED return did NOT restore resellable quantity (4 left out of 5), and damagedQty === 1
    const bal300 = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variant300Id } },
    });
    expect(bal300.quantity).toBe(4);
    expect(bal300.damagedQty).toBe(1);
  });

  it('8. Security & Permissions: Rejects fake discountApprovedById, closing another cashier shift, cross-store access, and invoice/movement edits', async () => {
    // Fake discount approver UUID (cashier2 is NOT an approver!)
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: `f1-fake-disc-${Date.now()}`,
        cashShiftId: shiftId,
        discountPercent: 25,
        discountApprovedById: cashier2UserId,
        items: [{ variantId: variant100Id, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CARD', amount: 75 }],
      })
      .expect(403);

    // Cashier 2 cannot close Cashier 1's shift
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${cashier2Token}`)
      .send({ actualCounted: 1350 })
      .expect(403);

    // Cross-store isolation: Store B admin cannot read Store A's invoice or close Store A's shift
    await request(app.getHttpServer())
      .get(`/api/v1/invoices/${cashInvoiceId}`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ actualCounted: 1350 })
      .expect(404);

    // Historical invoices & movements cannot be modified or deleted via API
    await request(app.getHttpServer())
      .patch(`/api/v1/invoices/${cashInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ grandTotal: 1 })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/inventory/movements/${cashInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Close Cashier 1's shift cleanly by owner Cashier 1 (exact count 1350)
    const closed = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ actualCounted: 1350 })
      .expect(200);
    expect(Number(closed.body.expectedCash)).toBe(1350);
    expect(Number(closed.body.cashDifference)).toBe(0);

    // Prevent checkout after shift is closed
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        idempotencyKey: `f1-after-close-${Date.now()}`,
        cashShiftId: shiftId,
        items: [{ variantId: variant100Id, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 100 }],
      })
      .expect(400);
  });

  it('9. Procurement & Supplier Reconciliation on Real PostgreSQL: GRN increases inventory once; Purchase Invoice does not; Statement reconciles', async () => {
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'PG Swiss Maison', nameAr: 'دار سويسرا' })
      .expect(201);
    const supId = sup.body.id;
    testSupplierId = supId;

    const po = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: supId,
        items: [{ variantId: variant100Id, orderedQty: 10, unitCost: 50 }],
      })
      .expect(201);
    const poId = po.body.id;
    const poItemId = po.body.items[0].id;

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const balBefore = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variant100Id } },
    });

    await request(app.getHttpServer())
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        purchaseOrderId: poId,
        items: [{ purchaseOrderItemId: poItemId, acceptedQty: 10 }],
      })
      .expect(201);

    const balAfterGRN = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variant100Id } },
    });
    expect(balAfterGRN.quantity).toBe(balBefore.quantity + 10);

    const pInv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: supId,
        purchaseOrderId: poId,
        invoiceNumber: `PG-SUP-INV-${Date.now()}`,
        subtotal: 500,
      })
      .expect(201);

    // Purchase invoice must NOT increase inventory again
    const balAfterInv = await prisma.inventoryBalance.findUniqueOrThrow({
      where: { storeId_variantId: { storeId: storeAId, variantId: variant100Id } },
    });
    expect(balAfterInv.quantity).toBe(balAfterGRN.quantity);

    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: supId,
        purchaseInvoiceId: pInv.body.id,
        amount: 200,
        method: 'BANK_TRANSFER',
        idempotencyKey: `pg-spay-${Date.now()}`,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/purchase-returns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: supId,
        purchaseInvoiceId: pInv.body.id,
        purchaseOrderId: poId,
        reason: '2 defective',
        items: [{ variantId: variant100Id, quantity: 2, condition: 'RESALABLE' }],
      })
      .expect(201);

    const st = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supId}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    // 500 invoiced - 200 paid - 100 returned (2*50) = 200 EGP
    expect(st.body.summary.outstandingBalance).toBe(200);
    expect(st.body.summary.reconciled).toBe(true);
  });
});
