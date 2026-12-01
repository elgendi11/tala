import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { GlobalExceptionFilter } from '../common/global-exception.filter';

interface LoadMetrics {
  scenario: string;
  requests: number;
  succeeded: number;
  failed: number;
  totalMs: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
}

function summarizeTimings(scenario: string, durations: number[], failures: number, totalMs: number): LoadMetrics {
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = durations.reduce((a, b) => a + b, 0);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    scenario,
    requests: durations.length,
    succeeded: durations.length - failures,
    failed: failures,
    totalMs,
    avgMs: Number((sum / Math.max(1, durations.length)).toFixed(2)),
    p95Ms: sorted[p95Idx] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

/**
 * REAL POSTGRESQL 16 SECURITY REGRESSION & LOAD/PERFORMANCE SUITE (Phase J)
 * Verifies real DB health checks, cross-store IDOR fixes, and measures real concurrency
 * performance across POS checkout, search, inventory, financial reports, and dashboard.
 */
describe('Phase J: Real PostgreSQL Security Verification & Load Performance Suite', () => {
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

  let categoryId: string;
  let supplierId: string;
  let purchaseInvoiceAId: string;
  let shiftAId: string;
  const createdProductIds: string[] = [];
  const variantIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });

    const [storeA, storeB] = await Promise.all([
      prisma.store.create({
        data: {
          code: `PG-J-A-${ts}`,
          name: 'Load Store A',
          nameAr: 'متجر الأداء أ',
          settings: { create: { defaultCurrency: 'EGP', defaultLanguage: 'ar', defaultTaxRate: 0.14 } },
          cashRegisters: { create: [{ name: 'Reg J-A', nameAr: 'صندوق أ' }] },
        },
      }),
      prisma.store.create({
        data: {
          code: `PG-J-B-${ts}`,
          name: 'Load Store B',
          nameAr: 'متجر الأداء ب',
          settings: { create: { defaultCurrency: 'EGP', defaultLanguage: 'ar', defaultTaxRate: 0.14 } },
          cashRegisters: { create: [{ name: 'Reg J-B', nameAr: 'صندوق ب' }] },
        },
      }),
    ]);
    storeAId = storeA.id;
    storeBId = storeB.id;

    const pwHash = await argon2.hash('PhaseJLoad@2026!', { type: argon2.argon2id });

    const [uA, uC2, uB] = await Promise.all([
      prisma.user.create({
        data: {
          storeId: storeAId,
          email: `j-admin-a-${ts}@tala.luxury`,
          passwordHash: pwHash,
          fullName: 'J Admin A',
          fullNameAr: 'مدير أ',
          roles: { create: [{ roleId: superAdminRole.id }] },
        },
      }),
      prisma.user.create({
        data: {
          storeId: storeAId,
          email: `j-cash2-a-${ts}@tala.luxury`,
          passwordHash: pwHash,
          fullName: 'J Cashier 2',
          fullNameAr: 'كاشير ٢',
          roles: { create: [{ roleId: superAdminRole.id }] },
        },
      }),
      prisma.user.create({
        data: {
          storeId: storeBId,
          email: `j-admin-b-${ts}@tala.luxury`,
          passwordHash: pwHash,
          fullName: 'J Admin B',
          fullNameAr: 'مدير ب',
          roles: { create: [{ roleId: superAdminRole.id }] },
        },
      }),
    ]);
    adminAId = uA.id;
    cashier2AId = uC2.id;
    adminBId = uB.id;

    const modRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = async (email: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'PhaseJLoad@2026!' })
        .expect(200);
      return r.body.accessToken as string;
    };

    [adminAToken, cashier2AToken, adminBToken] = await Promise.all([
      login(uA.email),
      login(uC2.email),
      login(uB.email),
    ]);

    const cat = await prisma.category.create({
      data: { code: `J-CAT-${ts}`, name: 'Load Watches', nameAr: 'ساعات الأداء' },
    });
    categoryId = cat.id;

    // Seed 10 products with 50 units each so 20 concurrent POS checkouts contend & settle cleanly
    for (let i = 1; i <= 10; i++) {
      const p = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({
          name: `Load Luxury Watch ${i}`,
          nameAr: `ساعة فاخرة ${i}`,
          sku: `J-SKU-${i}-${ts}`,
          barcode: `62295${String(i).padStart(2, '0')}${String(ts).slice(-5)}`,
          categoryId,
          purchaseCost: 100,
          sellingPrice: 250,
          minSellingPrice: 200,
          isTaxable: false,
          taxRate: 0,
        })
        .expect(201);
      createdProductIds.push(p.body.id);
      const vId = p.body.variants[0].id as string;
      variantIds.push(vId);
      await request(app.getHttpServer())
        .post('/api/v1/inventory/opening-stock')
        .set('Authorization', `Bearer ${adminAToken}`)
        .send({ variantId: vId, quantity: 50, unitCost: 100 })
        .expect(201);
    }

    const sh = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ openingCash: 5000 })
      .expect(201);
    shiftAId = sh.body.id;

    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ name: `Sec Supplier ${ts}`, nameAr: `مورد أمان ${ts}` })
      .expect(201);
    supplierId = sup.body.id;

    const pInv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ supplierId, invoiceNumber: `J-PINV-${ts}`, subtotal: 1000 })
      .expect(201);
    purchaseInvoiceAId = pInv.body.id;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) {
      const stores = [storeAId, storeBId];
      await prisma.auditLog.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.financialMovement.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.expensePayment.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.expense.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.revenueEntry.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.salesReturn.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.salesInvoice.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.cashShift.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.cashRegister.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.purchaseReturn.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.supplierPayment.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.purchaseInvoice.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.inventoryMovement.deleteMany({ where: { storeId: { in: stores } } });
      await prisma.inventoryBalance.deleteMany({ where: { storeId: { in: stores } } });
      if (createdProductIds.length > 0) {
        await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
      }
      if (supplierId) await prisma.supplier.deleteMany({ where: { id: supplierId } });
      await prisma.category.deleteMany({ where: { id: categoryId } });
      await prisma.user.deleteMany({ where: { id: { in: [adminAId, cashier2AId, adminBId] } } });
      await prisma.store.deleteMany({ where: { id: { in: stores } } });
      await prisma.$disconnect();
    }
  });

  it('1. Verifies real PostgreSQL health probes & cross-store IDOR fixes', async () => {
    const live = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app.getHttpServer()).get('/api/v1/health/db').expect(200);
    expect(ready.body.database).toBe('up');
    expect(ready.body.latencyMs).toBeLessThan(1000);

    // Store B cannot pay Store A's PurchaseInvoice (404)
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({
        supplierId,
        purchaseInvoiceId: purchaseInvoiceAId,
        amount: 200,
        method: 'BANK_TRANSFER',
        idempotencyKey: `j-idor-inv-${ts}`,
      })
      .expect(404);

    // Store B cannot inject CASH_OUT into Store A's CashShift (400)
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminBToken}`)
      .send({
        supplierId,
        amount: 100,
        method: 'CASH',
        cashShiftId: shiftAId,
        idempotencyKey: `j-idor-sh-${ts}`,
      })
      .expect(400);

    // Spoofing Store B user as cash-shift movement approver in Store A must fail (403)
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftAId}/movements`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        type: 'CASH_OUT',
        amount: 25,
        reason: 'Valid reason',
        approvedById: adminBId,
      })
      .expect(403);
  });

  it('2. Executes concurrent retail workload benchmarks against live PostgreSQL 16', async () => {
    const runConcurrent = async (
      scenario: string,
      count: number,
      fn: (idx: number) => Promise<number>
    ): Promise<LoadMetrics> => {
      const durations: number[] = [];
      let failures = 0;
      const t0 = Date.now();
      await Promise.all(
        Array.from({ length: count }, async (_, i) => {
          const s = Date.now();
          const status = await fn(i);
          durations.push(Date.now() - s);
          if (status >= 400) failures++;
        })
      );
      return summarizeTimings(scenario, durations, failures, Date.now() - t0);
    };

    // 1. Concurrent POS Checkouts across 2 active cashiers and 10 products
    const posMetrics = await runConcurrent('POS_CHECKOUT_CONCURRENT_20', 20, async (i) => {
      const token = i % 2 === 0 ? adminAToken : cashier2AToken;
      const vId = variantIds[i % variantIds.length];
      const res = await request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${token}`)
        .send({
          idempotencyKey: `j-load-pos-${i}-${ts}`,
          cashShiftId: shiftAId,
          items: [{ variantId: vId, quantity: 1 }],
          payments: [{ paymentMethodCode: 'CASH', amount: 250 }],
        });
      return res.status;
    });

    // 2. Concurrent Product Search (25 parallel)
    const searchMetrics = await runConcurrent('POS_PRODUCT_SEARCH_25', 25, async (i) => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/pos/products?q=Watch`)
        .set('Authorization', `Bearer ${i % 2 === 0 ? adminAToken : cashier2AToken}`);
      return res.status;
    });

    // 3. Concurrent Inventory BI Queries (20 parallel)
    const invMetrics = await runConcurrent('INVENTORY_BI_QUERY_20', 20, async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/reports/inventory?page=1&limit=20')
        .set('Authorization', `Bearer ${adminAToken}`);
      return res.status;
    });

    // 4. Concurrent Financial & Profitability Reports (15 parallel)
    const finMetrics = await runConcurrent('FINANCIAL_PROFITABILITY_15', 15, async (i) => {
      const url = i % 2 === 0 ? '/api/v1/financial-reports/summary' : '/api/v1/reports/profitability';
      const res = await request(app.getHttpServer())
        .get(url)
        .set('Authorization', `Bearer ${adminAToken}`);
      return res.status;
    });

    // 5. Concurrent Executive Dashboard Loading (15 parallel)
    const dashMetrics = await runConcurrent('DASHBOARD_CONTROL_CENTER_15', 15, async (i) => {
      const token = i % 3 === 0 ? adminBToken : adminAToken;
      const res = await request(app.getHttpServer())
        .get('/api/v1/dashboard/control-center')
        .set('Authorization', `Bearer ${token}`);
      return res.status;
    });

    const allBenchmarks = [posMetrics, searchMetrics, invMetrics, finMetrics, dashMetrics];
    console.log('CONCURRENCY_BENCHMARK=' + JSON.stringify(allBenchmarks));

    for (const m of allBenchmarks) {
      expect(m.failed).toBe(0);
      expect(m.succeeded).toBe(m.requests);
      expect(m.p95Ms).toBeLessThan(5000);
    }
  });
});

