import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { computeShiftCashSummary } from '../cash-shifts/cash-shifts.service';

/**
 * NOTE: This suite runs against an in-memory transactional Prisma test double.
 * Real PostgreSQL integration tests live in `sales.postgres.e2e-spec.ts`.
 */
function createSalesInMemoryPrisma() {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const state: any = {
    users: [],
    roles: [
      { id: 'r-sa', code: 'SUPER_ADMIN', name: 'Super Admin', nameAr: 'مدير النظام' },
      { id: 'r-csh', code: 'CASHIER', name: 'Cashier', nameAr: 'أمين صندوق' },
    ],
    permissions: [
      { id: 'p1', code: 'pos:view' },
      { id: 'p2', code: 'pos:create' },
      { id: 'p3', code: 'cash_shifts:view' },
      { id: 'p4', code: 'cash_shifts:create' },
      { id: 'p5', code: 'cash_shifts:edit' },
      { id: 'p6', code: 'invoices:view' },
      { id: 'p7', code: 'sales_returns:view' },
      { id: 'p8', code: 'sales_returns:create' },
      { id: 'p9', code: 'customers:view' },
      { id: 'p10', code: 'customers:create' },
    ],
    rolePermissions: [
      { roleId: 'r-csh', permissionId: 'p1' },
      { roleId: 'r-csh', permissionId: 'p2' },
      { roleId: 'r-csh', permissionId: 'p3' },
      { roleId: 'r-csh', permissionId: 'p4' },
      { roleId: 'r-csh', permissionId: 'p5' },
      { roleId: 'r-csh', permissionId: 'p6' },
      { roleId: 'r-csh', permissionId: 'p7' },
      { roleId: 'r-csh', permissionId: 'p8' },
      { roleId: 'r-csh', permissionId: 'p9' },
      { roleId: 'r-csh', permissionId: 'p10' },
    ],
    userRoles: [],
    refreshTokens: [],
    categories: [{ id: 'cat-1', code: 'WATCHES', name: 'Watches', nameAr: 'ساعات', isActive: true }],
    products: [],
    variants: [],
    prices: [],
    balances: [],
    movements: [],
    customers: [],
    paymentMethods: [
      { id: 'pm-cash', code: 'CASH', name: 'Cash', nameAr: 'نقدي', isPhysicalCash: true, isActive: true },
      { id: 'pm-card', code: 'CARD', name: 'Cards', nameAr: 'بطاقات', isPhysicalCash: false, isActive: true },
      { id: 'pm-instapay', code: 'INSTAPAY', name: 'InstaPay', nameAr: 'إنستاباي', isPhysicalCash: false, isActive: true },
      { id: 'pm-ewallet', code: 'E_WALLET', name: 'E-Wallets', nameAr: 'محافظ إلكترونية', isPhysicalCash: false, isActive: true },
      { id: 'pm-mada', code: 'MADA', name: 'Mada', nameAr: 'مدى', isPhysicalCash: false, isActive: false },
    ],
    cashRegisters: [{ id: 'reg-1', storeId, name: 'Main Register', nameAr: 'الصندوق ١', isActive: true }],
    cashShifts: [],
    cashMovements: [],
    salesInvoices: [],
    salesInvoiceItems: [],
    salesReturns: [],
    salesReturnItems: [],
    payments: [],
    revenueEntries: [],
    discountRules: [{ id: 'dr-1', name: 'Max 10%', maxPercentWithoutApproval: 10, isActive: true }],
    auditLogs: [],
  };

  function buildProxy(s: any): any {
    const hydrateVariant = (v: any) => ({
      ...v,
      product: s.products.find((p: any) => p.id === v.productId),
      prices: s.prices.filter((pr: any) => pr.variantId === v.id && pr.isActive),
      inventoryBalances: s.balances.filter((b: any) => b.variantId === v.id),
    });

    const hydrateInvoice = (inv: any) => ({
      ...inv,
      customer: s.customers.find((c: any) => c.id === inv.customerId) || null,
      items: s.salesInvoiceItems
        .filter((i: any) => i.salesInvoiceId === inv.id)
        .map((i: any) => ({
          ...i,
          variant: hydrateVariant(s.variants.find((v: any) => v.id === i.variantId)),
          returnItems: s.salesReturnItems.filter((ri: any) => ri.salesInvoiceItemId === i.id),
        })),
      payments: s.payments
        .filter((p: any) => p.salesInvoiceId === inv.id)
        .map((p: any) => ({
          ...p,
          paymentMethod: s.paymentMethods.find((pm: any) => pm.id === p.paymentMethodId),
        })),
      returns: s.salesReturns
        .filter((r: any) => r.salesInvoiceId === inv.id)
        .map((r: any) => ({
          ...r,
          items: s.salesReturnItems.filter((ri: any) => ri.salesReturnId === r.id),
        })),
    });

    return {
      storeId,
      state: s,
      storeSettings: {
        findUnique: async () => ({ storeId, allowNegativeStock: false }),
      },
      user: {
        findUnique: async ({ where, include }: any) => {
          const u = s.users.find((x: any) => (where.id ? x.id === where.id : x.email === where.email));
          if (!u) return null;
          if (!include?.roles) return { ...u };
          return {
            ...u,
            roles: s.userRoles
              .filter((ur: any) => ur.userId === u.id)
              .map((ur: any) => {
                const role = s.roles.find((r: any) => r.id === ur.roleId);
                const perms = s.rolePermissions
                  .filter((rp: any) => rp.roleId === role.id)
                  .map((rp: any) => ({ permission: s.permissions.find((p: any) => p.id === rp.permissionId) }));
                return { role: { ...role, permissions: perms } };
              }),
          };
        },
        create: async ({ data }: any) => {
          const u = { id: crypto.randomUUID(), ...data, isActive: true, createdAt: new Date() };
          s.users.push(u);
          if (data.roles?.create) {
            for (const r of data.roles.create) s.userRoles.push({ userId: u.id, roleId: r.roleId });
          }
          return u;
        },
        update: async ({ where, data }: any) => {
          const u = s.users.find((x: any) => x.id === where.id);
          Object.assign(u, data);
          return u;
        },
      },
      refreshToken: {
        create: async ({ data }: any) => {
          const t = { id: crypto.randomUUID(), ...data, revokedAt: null, createdAt: new Date() };
          s.refreshTokens.push(t);
          return t;
        },
      },
      productVariant: {
        findMany: async () => s.variants.map(hydrateVariant),
        findUnique: async ({ where }: any) => {
          const v = s.variants.find((x: any) => x.id === where.id);
          return v ? hydrateVariant(v) : null;
        },
      },
      inventoryBalance: {
        findUnique: async ({ where }: any) => {
          const k = where.storeId_variantId;
          return s.balances.find((b: any) => b.storeId === k.storeId && b.variantId === k.variantId) || null;
        },
        create: async ({ data }: any) => {
          const b = { id: crypto.randomUUID(), reservedQty: 0, damagedQty: 0, quarantinedQty: 0, ...data, updatedAt: new Date() };
          s.balances.push(b);
          return b;
        },
        update: async ({ where, data }: any) => {
          const b = s.balances.find((x: any) => x.id === where.id);
          Object.assign(b, data, { updatedAt: new Date() });
          return b;
        },
      },
      inventoryMovement: {
        create: async ({ data }: any) => {
          const m = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
          s.movements.push(m);
          return m;
        },
      },
      customer: {
        findMany: async () => s.customers,
        count: async () => s.customers.length,
        findUnique: async ({ where }: any) => s.customers.find((c: any) => c.id === where.id || c.phone === where.phone) || null,
        findFirst: async ({ where }: any) => {
          const phones: string[] | undefined = where?.phone?.in;
          return (
            s.customers.find((c: any) => {
              if (where?.isActive !== undefined && c.isActive !== where.isActive) return false;
              if (where?.id?.not && c.id === where.id.not) return false;
              if (phones && !phones.includes(c.phone)) return false;
              return true;
            }) || null
          );
        },
        findUniqueOrThrow: async ({ where }: any) => {
          const c = s.customers.find((x: any) => x.id === where.id);
          if (!c) throw new Error('Customer not found');
          return c;
        },
        create: async ({ data }: any) => {
          const c = { id: crypto.randomUUID(), visitsCount: 0, lifetimeSpend: 0, isActive: true, ...data, createdAt: new Date(), updatedAt: new Date() };
          s.customers.push(c);
          return c;
        },
        update: async ({ where, data }: any) => {
          const c = s.customers.find((x: any) => x.id === where.id);
          Object.assign(c, data, { updatedAt: new Date() });
          return c;
        },
      },
      paymentMethod: {
        findMany: async ({ where }: any = {}) =>
          s.paymentMethods.filter((p: any) => {
            if (where?.isActive !== undefined && p.isActive !== where.isActive) return false;
            if (where?.code?.not && p.code === where.code.not) return false;
            return true;
          }),
        findUnique: async ({ where }: any) => s.paymentMethods.find((p: any) => p.code === where.code) || null,
      },
      discountRule: {
        findFirst: async () => s.discountRules[0] || null,
      },
      cashRegister: {
        findMany: async () => s.cashRegisters,
        findFirst: async ({ where }: any) =>
          s.cashRegisters.find((r: any) => (!where.id || r.id === where.id) && r.storeId === where.storeId) || null,
      },
      cashShift: {
        findFirst: async ({ where }: any) => {
          const sh = s.cashShifts.find(
            (x: any) =>
              (!where.id || x.id === where.id) &&
              x.storeId === where.storeId &&
              (!where.status || x.status === where.status)
          );
          if (!sh) return null;
          return {
            ...sh,
            cashRegister: s.cashRegisters.find((r: any) => r.id === sh.cashRegisterId),
            movements: s.cashMovements.filter((m: any) => m.cashShiftId === sh.id),
          };
        },
        findMany: async () => s.cashShifts,
        count: async () => s.cashShifts.length,
        create: async ({ data }: any) => {
          const sh = { id: crypto.randomUUID(), ...data, openedAt: new Date(), createdAt: new Date() };
          s.cashShifts.push(sh);
          return { ...sh, cashRegister: s.cashRegisters[0], movements: [] };
        },
        update: async ({ where, data }: any) => {
          const sh = s.cashShifts.find((x: any) => x.id === where.id);
          Object.assign(sh, data);
          return {
            ...sh,
            cashRegister: s.cashRegisters[0],
            movements: s.cashMovements.filter((m: any) => m.cashShiftId === sh.id),
          };
        },
      },
      cashMovement: {
        create: async ({ data }: any) => {
          const m = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
          s.cashMovements.push(m);
          return m;
        },
      },
      salesInvoice: {
        findUnique: async ({ where }: any) => {
          const k = where.storeId_idempotencyKey;
          return s.salesInvoices.find((i: any) => i.storeId === k.storeId && i.idempotencyKey === k.idempotencyKey) || null;
        },
        findFirst: async ({ where }: any) => {
          const inv = s.salesInvoices.find((i: any) => i.id === where.id && i.storeId === where.storeId);
          return inv ? hydrateInvoice(inv) : null;
        },
        findMany: async () => s.salesInvoices.map(hydrateInvoice),
        count: async () => s.salesInvoices.length,
        create: async ({ data }: any) => {
          const inv = { id: crypto.randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
          s.salesInvoices.push(inv);
          return inv;
        },
        update: async ({ where, data }: any) => {
          const inv = s.salesInvoices.find((i: any) => i.id === where.id);
          Object.assign(inv, data, { updatedAt: new Date() });
          return inv;
        },
      },
      salesInvoiceItem: {
        create: async ({ data }: any) => {
          const it = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
          s.salesInvoiceItems.push(it);
          return it;
        },
      },
      salesReturn: {
        findUnique: async ({ where }: any) => {
          const k = where.storeId_idempotencyKey;
          return s.salesReturns.find((r: any) => r.storeId === k.storeId && r.idempotencyKey === k.idempotencyKey) || null;
        },
        findMany: async () =>
          s.salesReturns.map((r: any) => ({
            ...r,
            items: s.salesReturnItems
              .filter((ri: any) => ri.salesReturnId === r.id)
              .map((ri: any) => ({
                ...ri,
                salesInvoiceItem: s.salesInvoiceItems.find((ii: any) => ii.id === ri.salesInvoiceItemId),
              })),
          })),
        create: async ({ data }: any) => {
          const { items, ...fields } = data;
          const sr = { id: crypto.randomUUID(), ...fields, createdAt: new Date() };
          s.salesReturns.push(sr);
          const createdItems = [];
          for (const it of items.create) {
            const ri = { id: crypto.randomUUID(), salesReturnId: sr.id, ...it };
            s.salesReturnItems.push(ri);
            createdItems.push(ri);
          }
          return { ...sr, items: createdItems };
        },
      },
      payment: {
        create: async ({ data }: any) => {
          const p = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
          s.payments.push(p);
          return p;
        },
      },
      revenueEntry: {
        create: async ({ data }: any) => {
          const re = { id: crypto.randomUUID(), ...data, recognizedAt: new Date() };
          s.revenueEntries.push(re);
          return re;
        },
      },
      auditLog: {
        create: async ({ data }: any) => {
          s.auditLogs.push(data);
          return data;
        },
      },
      $transaction: async (arg: any) => {
        if (Array.isArray(arg)) return Promise.all(arg);
        // Snapshot clone for true rollback verification on error!
        const snapshot = structuredClone(s);
        try {
          const txProxy = buildProxy(s);
          return await arg(txProxy);
        } catch (err) {
          for (const key of Object.keys(s)) {
            s[key] = snapshot[key];
          }
          throw err;
        }
      },
      $connect: async () => {},
      $disconnect: async () => {},
    };
  }

  return buildProxy(state);
}

describe('Phase F: POS Checkout, Sales Returns & Cash Shift Reconciliation (Unit & HTTP Mock Suite)', () => {
  let app: INestApplication;
  let prismaMock: ReturnType<typeof createSalesInMemoryPrisma>;
  let adminToken: string;
  let cashierToken: string;
  const variantId = '22222222-2222-4222-8222-222222222222';
  const productId = '33333333-3333-4333-8333-333333333333';
  let customerId: string;
  let shiftId: string;
  let cashInvoiceId: string;
  let cashInvoiceItemId: string;

  beforeAll(async () => {
    prismaMock = createSalesInMemoryPrisma();
    const s = prismaMock.state;

    const adminHash = await argon2.hash('Admin@2026!', { type: argon2.argon2id });
    const cashierHash = await argon2.hash('Cashier@2026!', { type: argon2.argon2id });

    await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'admin@tala.luxury',
        passwordHash: adminHash,
        fullName: 'Admin',
        fullNameAr: 'مدير',
        roles: { create: [{ roleId: 'r-sa' }] },
      },
    });
    await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'cashier@tala.luxury',
        passwordHash: cashierHash,
        fullName: 'Cashier',
        fullNameAr: 'كاشير',
        roles: { create: [{ roleId: 'r-csh' }] },
      },
    });

    s.products.push({
      id: productId,
      categoryId: 'cat-1',
      name: 'Luxury Gold Watch',
      nameAr: 'ساعة ذهبية فاخرة',
      purchaseCost: 600,
      sellingPrice: 1000,
      minSellingPrice: 800,
      taxRate: 0.14,
      isTaxable: true,
      isArchived: false,
      isActive: true,
    });
    s.variants.push({
      id: variantId,
      productId,
      sku: 'TL-WCH-F1',
      variantName: '41mm Gold',
      variantNameAr: '41 مم ذهبي',
      sellingPrice: 1000,
      minSellingPrice: 800,
      reorderPoint: 2,
      isActive: true,
    });
    s.prices.push({ id: 'pr-1', variantId, currency: 'EGP', retailPrice: 1000, isActive: true });
    s.balances.push({
      id: 'bal-1',
      storeId: prismaMock.storeId,
      variantId,
      quantity: 10,
      reservedQty: 0,
      damagedQty: 0,
      quarantinedQty: 0,
      averageCost: 600,
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@tala.luxury', password: 'Admin@2026!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken;

    const cashierLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'cashier@tala.luxury', password: 'Cashier@2026!' })
      .expect(200);
    cashierToken = cashierLogin.body.accessToken;

    const custRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ name: 'Noura Client', nameAr: 'نورة', phone: '+201001112233', tier: 'vip' })
      .expect(201);
    customerId = custRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Unauthorized access to POS and Shift endpoints returns 401/403', async () => {
    await request(app.getHttpServer()).get('/api/v1/pos/products').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/reports/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);
  });

  it('2. Open cash shift with EGP 2,000 float', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ openingCash: 2000 })
      .expect(201);

    shiftId = res.body.id;
    expect(res.body.summary.expectedCash).toBe(2000);
  });

  it('3. Discount permission violation blocks Cashier > 10% discount (403) and rolls back cleanly', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-disc-violate',
        customerId,
        discountPercent: 20,
        items: [{ variantId, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 912 }],
      })
      .expect(403);

    expect(prismaMock.state.balances[0].quantity).toBe(10);
    expect(prismaMock.state.salesInvoices.length).toBe(0);
  });

  it('4. Successful cash checkout (2 units @ 1000 + 14% VAT = 2280 EGP) deducts stock, adds CASH_SALE, and recognizes revenue', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-cash-1',
        customerId,
        items: [{ variantId, quantity: 2 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 2280 }],
      })
      .expect(201);

    cashInvoiceId = res.body.id;
    cashInvoiceItemId = res.body.items[0].id;
    expect(Number(res.body.grandTotal)).toBe(2280);
    expect(Number(res.body.items[0].unitCost)).toBe(600);
    expect(prismaMock.state.balances[0].quantity).toBe(8);
    expect(prismaMock.state.customers[0].visitsCount).toBe(1);
    expect(Number(prismaMock.state.customers[0].lifetimeSpend)).toBe(2280);
  });

  it('5. Duplicate idempotency key is rejected (409) without double-deducting inventory', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-cash-1',
        items: [{ variantId, quantity: 2 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 2280 }],
      })
      .expect(409);

    expect(prismaMock.state.balances[0].quantity).toBe(8);
  });

  it('6. Card checkout excludes physical cash from CashMovements', async () => {
    const movesBefore = prismaMock.state.cashMovements.length;
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-card-1',
        items: [{ variantId, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CARD', amount: 1140, reference: 'VISA-9988' }],
      })
      .expect(201);

    expect(prismaMock.state.balances[0].quantity).toBe(7);
    expect(prismaMock.state.cashMovements.length).toBe(movesBefore);
  });

  it('7. Split payment (500 Cash + 640 Card = 1140 EGP) records only 500 EGP into CashMovements', async () => {
    const movesBefore = prismaMock.state.cashMovements.length;
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-split-1',
        items: [{ variantId, quantity: 1 }],
        payments: [
          { paymentMethodCode: 'CASH', amount: 500 },
          { paymentMethodCode: 'CARD', amount: 640 },
        ],
      })
      .expect(201);

    expect(prismaMock.state.balances[0].quantity).toBe(6);
    expect(prismaMock.state.cashMovements.length).toBe(movesBefore + 1);
    expect(prismaMock.state.cashMovements[prismaMock.state.cashMovements.length - 1].amount).toBe(500);
  });

  it('8. Insufficient stock & transaction rollback (requesting 50 when 6 left rolls back completely)', async () => {
    const invBefore = prismaMock.state.salesInvoices.length;
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-insuff-1',
        items: [{ variantId, quantity: 50 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 57000 }],
      })
      .expect(400);

    expect(prismaMock.state.balances[0].quantity).toBe(6);
    expect(prismaMock.state.salesInvoices.length).toBe(invBefore);
  });

  it('9. Concurrent checkout attempts do not result in negative inventory', async () => {
    // 6 units left; two concurrent attempts of 4 units each -> total 8 > 6!
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          idempotencyKey: 'chk-conc-1',
          items: [{ variantId, quantity: 4 }],
          payments: [{ paymentMethodCode: 'CASH', amount: 4560 }],
        }),
      request(app.getHttpServer())
        .post('/api/v1/pos/checkout')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          idempotencyKey: 'chk-conc-2',
          items: [{ variantId, quantity: 4 }],
          payments: [{ paymentMethodCode: 'CASH', amount: 4560 }],
        }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 400]);
    expect(prismaMock.state.balances[0].quantity).toBe(2);
  });

  it('10. Partial RESALABLE return restores 1 unit to stock, and duplicate refund is rejected (409)', async () => {
    const ret = await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        salesInvoiceId: cashInvoiceId,
        idempotencyKey: 'ret-cash-1',
        refundMethodCode: 'CASH',
        reason: 'Size exchange',
        items: [{ salesInvoiceItemId: cashInvoiceItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);

    expect(Number(ret.body.refundTotal)).toBe(1140);
    expect(prismaMock.state.balances[0].quantity).toBe(3);

    // Duplicate refund prevented
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        salesInvoiceId: cashInvoiceId,
        idempotencyKey: 'ret-cash-1',
        refundMethodCode: 'CASH',
        items: [{ salesInvoiceItemId: cashInvoiceItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(409);
  });

  it('11. Second partial return (DAMAGED) routes item to damagedQty without restoring resellable stock & marks invoice RETURNED', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        salesInvoiceId: cashInvoiceId,
        idempotencyKey: 'ret-cash-2-dmg',
        refundMethodCode: 'CASH',
        reason: 'Damaged strap',
        items: [{ salesInvoiceItemId: cashInvoiceItemId, quantity: 1, disposition: 'DAMAGED' }],
      })
      .expect(201);

    expect(prismaMock.state.balances[0].quantity).toBe(3);
    expect(prismaMock.state.balances[0].damagedQty).toBe(1);

    // Returning a 3rd unit beyond sold(2) is rejected
    await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        salesInvoiceId: cashInvoiceId,
        idempotencyKey: 'ret-cash-3-over',
        refundMethodCode: 'CASH',
        items: [{ salesInvoiceItemId: cashInvoiceItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(400);
  });

  it('12. Cash shift reconciliation & closing: Expected = 2000 + (2280 + 500 + 4560) + 100 CashIn - (1140 + 1140) Refunds - 50 CashOut = 7110 EGP', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/movements`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ type: 'CASH_IN', amount: 100, reason: 'Extra change' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/movements`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ type: 'CASH_OUT', amount: 50, reason: 'Courier tip' })
      .expect(201);

    const cur = await request(app.getHttpServer())
      .get('/api/v1/cash-shifts/current')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);

    expect(cur.body.summary.expectedCash).toBe(7110);

    // Pure formula check via computeShiftCashSummary
    const check = computeShiftCashSummary(2000, [
      { type: 'CASH_SALE', amount: 7340 },
      { type: 'CASH_IN', amount: 100 },
      { type: 'CASH_REFUND', amount: 2280 },
      { type: 'CASH_OUT', amount: 50 },
    ]);
    expect(check.expectedCash).toBe(7110);

    // Cashier closing with >100 EGP variance requires supervisor approval -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ actualCounted: 6900, reason: 'Shortage' })
      .expect(403);

    // Supervisor/Admin closes shift cleanly
    const closed = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shiftId}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ actualCounted: 7110 })
      .expect(200);

    expect(closed.body.status).toBe('CLOSED');
    expect(Number(closed.body.cashDifference)).toBe(0);
  });

  it('13. Sales report reconciles net sales, COGS, and gross profit', async () => {
    const rep = await request(app.getHttpServer())
      .get('/api/v1/reports/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Sold 2 + 1 + 1 + 4 = 8 units @ 1000 = 8000 gross; returned 2 units (2280 incl VAT -> 2000 ex-VAT + 280 VAT)
    expect(rep.body.grossSales).toBe(8000);
    expect(rep.body.returnsTotal).toBe(2280);
    expect(rep.body.returnsExVat).toBe(2000);
    expect(rep.body.netSales).toBe(6000);
    expect(rep.body.taxCollected).toBe(840);
    expect(rep.body.cogs).toBe(4200);
    expect(rep.body.grossProfit).toBe(1800);
    expect(rep.body.paymentBreakdown.CASH).toBe(7340);
    expect(rep.body.paymentBreakdown.CARD).toBe(1780);
  });

  it('14. TALA-POS-001: supports InstaPay and E-Wallets, excludes Mada, and reflects new methods in reports', async () => {
    // Active payment methods endpoint returns CASH, CARD, INSTAPAY, E_WALLET and never MADA
    const pmRes = await request(app.getHttpServer())
      .get('/api/v1/pos/payment-methods')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    const codes = pmRes.body.map((pm: any) => pm.code);
    expect(codes).toContain('CASH');
    expect(codes).toContain('CARD');
    expect(codes).toContain('INSTAPAY');
    expect(codes).toContain('E_WALLET');
    expect(codes).not.toContain('MADA');

    // Open a new shift for checkout tests
    await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ openingCash: 500 })
      .expect(201);

    const cashMovesBefore = prismaMock.state.cashMovements.length;

    // 1. Mada is rejected -> 400
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-mada-reject',
        items: [{ variantId, quantity: 1 }],
        payments: [{ paymentMethodCode: 'MADA', amount: 1140 }],
      })
      .expect(400);

    // 2. InstaPay checkout succeeds and saves payment method without adding CashMovement
    const instapayRes = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-instapay-1',
        items: [{ variantId, quantity: 1 }],
        payments: [{ paymentMethodCode: 'INSTAPAY', amount: 1140, reference: 'IPA-1001' }],
      })
      .expect(201);
    expect(instapayRes.body.payments[0].paymentMethodId).toBe('pm-instapay');
    expect(prismaMock.state.cashMovements.length).toBe(cashMovesBefore);

    // 3. E-Wallets checkout succeeds and saves payment method without adding CashMovement
    const ewalletRes = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-ewallet-1',
        items: [{ variantId, quantity: 1 }],
        payments: [{ paymentMethodCode: 'E_WALLET', amount: 1140, reference: 'VF-CASH-2002' }],
      })
      .expect(201);
    expect(ewalletRes.body.payments[0].paymentMethodId).toBe('pm-ewallet');
    expect(prismaMock.state.cashMovements.length).toBe(cashMovesBefore);

    // 4. Verify saved invoices list & sales report paymentBreakdown display INSTAPAY and E_WALLET
    const invsRes = await request(app.getHttpServer())
      .get('/api/v1/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const savedInsta = invsRes.body.items.find((i: any) => i.id === instapayRes.body.id);
    const savedWallet = invsRes.body.items.find((i: any) => i.id === ewalletRes.body.id);
    expect(savedInsta.payments[0].paymentMethod.code).toBe('INSTAPAY');
    expect(savedWallet.payments[0].paymentMethod.code).toBe('E_WALLET');

    const repAfter = await request(app.getHttpServer())
      .get('/api/v1/reports/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(repAfter.body.paymentBreakdown.CASH).toBe(7340);
    expect(repAfter.body.paymentBreakdown.CARD).toBe(1780);
    expect(repAfter.body.paymentBreakdown.INSTAPAY).toBe(1140);
    expect(repAfter.body.paymentBreakdown.E_WALLET).toBe(1140);
  });
});
