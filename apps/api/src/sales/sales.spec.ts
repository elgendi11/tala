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
      { id: 'pm-card', code: 'CARD', name: 'Card', nameAr: 'بطاقة', isPhysicalCash: false, isActive: true },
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
        findMany: async () => s.paymentMethods,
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
        findMany: async ({ include }: any = {}) =>
          s.cashShifts.map((sh: any) =>
            include?.movements
              ? { ...sh, movements: s.cashMovements.filter((m: any) => m.cashShiftId === sh.id) }
              : sh
          ),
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
        findMany: async ({ where }: any = {}) =>
          s.salesInvoices
            .filter((i: any) => {
              if (!where) return true;
              if (where.storeId && i.storeId !== where.storeId) return false;
              if (where.status) {
                if (typeof where.status === 'string' && i.status !== where.status) return false;
                if (typeof where.status === 'object' && where.status.not && i.status === where.status.not) return false;
              }
              if (where.createdAt) {
                const t = new Date(i.createdAt).getTime();
                if (where.createdAt.gte && t < new Date(where.createdAt.gte).getTime()) return false;
                if (where.createdAt.lte && t > new Date(where.createdAt.lte).getTime()) return false;
              }
              return true;
            })
            .map(hydrateInvoice),
        count: async ({ where }: any = {}) =>
          s.salesInvoices.filter((i: any) => {
            if (!where) return true;
            if (where.storeId && i.storeId !== where.storeId) return false;
            if (where.status) {
              if (typeof where.status === 'string' && i.status !== where.status) return false;
              if (typeof where.status === 'object' && where.status.not && i.status === where.status.not) return false;
            }
            return true;
          }).length,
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
        findMany: async ({ where }: any = {}) =>
          s.salesReturns
            .filter((r: any) => {
              if (!where) return true;
              if (where.storeId && r.storeId !== where.storeId) return false;
              if (where.createdAt) {
                const t = new Date(r.createdAt).getTime();
                if (where.createdAt.gte && t < new Date(where.createdAt.gte).getTime()) return false;
                if (where.createdAt.lte && t > new Date(where.createdAt.lte).getTime()) return false;
              }
              if (where.salesInvoice?.status?.not) {
                const parent = s.salesInvoices.find((i: any) => i.id === r.salesInvoiceId);
                if (parent && parent.status === where.salesInvoice.status.not) return false;
              }
              return true;
            })
            .map((r: any) => ({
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

  it('14. GET /v1/invoices & /v1/invoices/:id return returnItems, returnedTotal, netGrandTotal, status filter, and POS RevenueEntry metadata', async () => {
    // Verify POS RevenueEntry metadata populated on SALES_INVOICE & SALES_RETURN
    const saleRev = prismaMock.state.revenueEntries.find(
      (r: any) => r.sourceType === 'SALES_INVOICE' && r.sourceId === cashInvoiceId
    );
    expect(saleRev).toBeDefined();
    expect(saleRev.referenceNumber).toMatch(/^INV-/);
    expect(saleRev.customerId).toBe(customerId);
    expect(saleRev.cashShiftId).toBe(shiftId);
    expect(saleRev.createdById).toBeTruthy();
    expect(saleRev.paymentMethodCode).toBe('CASH');
    expect(saleRev.channel).toBe('CASH');

    const retRev = prismaMock.state.revenueEntries.find((r: any) => r.sourceType === 'SALES_RETURN');
    expect(retRev).toBeDefined();
    expect(retRev.referenceNumber).toMatch(/^SRET-/);
    expect(retRev.customerId).toBe(customerId);
    expect(retRev.cashShiftId).toBe(shiftId);
    expect(retRev.createdById).toBeTruthy();
    expect(retRev.paymentMethodCode).toBe('CASH');
    expect(retRev.channel).toBe('CASH');

    // Split payment invoice -> paymentMethodCode = 'SPLIT', channel = null
    const splitRev = prismaMock.state.revenueEntries.find(
      (r: any) => r.sourceType === 'SALES_INVOICE' && r.paymentMethodCode === 'SPLIT'
    );
    expect(splitRev).toBeDefined();
    expect(splitRev.channel).toBeNull();

    // GET /v1/invoices enriches returnedTotal & netGrandTotal and includes items[].returnItems
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/invoices')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);

    const returnedInv = listRes.body.items.find((i: any) => i.id === cashInvoiceId);
    expect(returnedInv).toBeDefined();
    expect(returnedInv.status).toBe('RETURNED');
    expect(returnedInv.returnedTotal).toBe(2280);
    expect(returnedInv.netGrandTotal).toBe(0);
    expect(Array.isArray(returnedInv.items[0].returnItems)).toBe(true);
    expect(returnedInv.items[0].returnItems.length).toBe(2);

    const completedInv = listRes.body.items.find((i: any) => i.status === 'COMPLETED');
    expect(completedInv.returnedTotal).toBe(0);
    expect(completedInv.netGrandTotal).toBe(Number(completedInv.grandTotal));

    // GET /v1/invoices/:id also returns returnedTotal & netGrandTotal
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${cashInvoiceId}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(detailRes.body.returnedTotal).toBe(2280);
    expect(detailRes.body.netGrandTotal).toBe(0);

    // Status filter works and validates invalid enum
    const filteredReturned = await request(app.getHttpServer())
      .get('/api/v1/invoices?status=RETURNED')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(filteredReturned.body.items.length).toBe(1);
    expect(filteredReturned.body.items[0].id).toBe(cashInvoiceId);

    const filteredCompleted = await request(app.getHttpServer())
      .get('/api/v1/invoices?status=COMPLETED')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(filteredCompleted.body.items.length).toBeGreaterThan(0);
    expect(filteredCompleted.body.items.every((i: any) => i.status === 'COMPLETED')).toBe(true);

    await request(app.getHttpServer())
      .get('/api/v1/invoices?status=NOT_A_STATUS')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(400);
  });

  it('15. Reconciles final partial-return rounding drift to 0.00 and honors date-only `to` bound on /v1/reports/sales', async () => {
    // Open a new shift for the rounding test
    const shift2 = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ openingCash: 500 })
      .expect(201);

    // Add a 3-unit non-taxable item whose discounted total (29.00 / 3 = 9.6666...) has repeating decimals
    const roundProdId = '44444444-4444-4444-8444-444444444444';
    const roundVarId = '55555555-5555-4555-8555-555555555555';
    prismaMock.state.products.push({
      id: roundProdId,
      categoryId: 'cat-1',
      name: 'Silk Ribbon',
      nameAr: 'شريط حرير',
      purchaseCost: 4,
      sellingPrice: 10,
      minSellingPrice: 1,
      taxRate: 0,
      isTaxable: false,
      isArchived: false,
      isActive: true,
    });
    prismaMock.state.variants.push({
      id: roundVarId,
      productId: roundProdId,
      sku: 'TL-RBN-3',
      variantName: 'Default',
      variantNameAr: 'افتراضي',
      sellingPrice: 10,
      minSellingPrice: 1,
      reorderPoint: 1,
      isActive: true,
    });
    prismaMock.state.prices.push({
      id: 'pr-round',
      variantId: roundVarId,
      currency: 'EGP',
      retailPrice: 10,
      isActive: true,
    });
    prismaMock.state.balances.push({
      id: 'bal-round',
      storeId: prismaMock.storeId,
      variantId: roundVarId,
      quantity: 5,
      reservedQty: 0,
      damagedQty: 0,
      quarantinedQty: 0,
      averageCost: 4,
    });

    // 3 * 10 = 30.00, 3.33% discount = 1.00 -> grandTotal = 29.00
    const inv = await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        idempotencyKey: 'chk-round-3',
        cashShiftId: shift2.body.id,
        discountPercent: 3.33,
        items: [{ variantId: roundVarId, quantity: 3 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 29 }],
      })
      .expect(201);
    expect(Number(inv.body.grandTotal)).toBe(29);
    const invItemId = inv.body.items[0].id;

    // 3 sequential 1-unit returns: 9.67 + 9.67 + 9.66 = 29.00 exact (no 29.01 drift!)
    const r1 = await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        salesInvoiceId: inv.body.id,
        idempotencyKey: 'ret-round-1',
        cashShiftId: shift2.body.id,
        refundMethodCode: 'CASH',
        items: [{ salesInvoiceItemId: invItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);
    expect(Number(r1.body.refundTotal)).toBe(9.67);

    const r2 = await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        salesInvoiceId: inv.body.id,
        idempotencyKey: 'ret-round-2',
        cashShiftId: shift2.body.id,
        refundMethodCode: 'CASH',
        items: [{ salesInvoiceItemId: invItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);
    expect(Number(r2.body.refundTotal)).toBe(9.67);

    const r3 = await request(app.getHttpServer())
      .post('/api/v1/sales-returns')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        salesInvoiceId: inv.body.id,
        idempotencyKey: 'ret-round-3',
        cashShiftId: shift2.body.id,
        refundMethodCode: 'CASH',
        items: [{ salesInvoiceItemId: invItemId, quantity: 1, disposition: 'RESELLABLE' }],
      })
      .expect(201);
    expect(Number(r3.body.refundTotal)).toBe(9.66);

    const invAfter = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${inv.body.id}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(invAfter.body.status).toBe('RETURNED');
    expect(invAfter.body.returnedTotal).toBe(29);
    expect(invAfter.body.netGrandTotal).toBe(0);

    // Date-only `to=YYYY-MM-DD` on /v1/reports/sales includes late-day UTC records
    const lateDate = new Date('2026-10-20T21:15:00.000Z');
    const storedInv = prismaMock.state.salesInvoices.find((i: any) => i.id === inv.body.id);
    storedInv.createdAt = lateDate;
    for (const r of prismaMock.state.salesReturns.filter((x: any) => x.salesInvoiceId === inv.body.id)) {
      r.createdAt = lateDate;
    }

    const dayRep = await request(app.getHttpServer())
      .get('/api/v1/reports/sales?from=2026-10-20&to=2026-10-20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(dayRep.body.invoicesCount).toBe(1);
    expect(dayRep.body.returnsCount).toBe(3);
    expect(dayRep.body.grossSales).toBe(30);
    expect(dayRep.body.discounts).toBe(1);
    expect(dayRep.body.returnsTotal).toBe(29);
    expect(dayRep.body.returnsExVat).toBe(29);
    expect(dayRep.body.netSales).toBe(0);

    // Close shift 2 cleanly with zero variance so test 16 starts from a clean closed state
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${shift2.body.id}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ withdrawAmount: 7110 })
      .expect(200);
  });

  it('16. Simple boutique shift lifecycle: sweep to zero on close, add fresh morning float with full cashbox parity, partial sweep + carryover, and negative-expected clean close', async () => {
    // Store cashbox is now 0.00 after sweeping 7,110 at the end of test 15
    const sug0 = await request(app.getHttpServer())
      .get('/api/v1/cash-shifts/suggested-opening')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(sug0.body.physicalCashBalance).toBe(0);

    // Morning: open shift and place 2,000 EGP fresh cash into the empty drawer
    const morning = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ openingCash: 2000, addedCash: 2000 })
      .expect(201);
    expect(morning.body.summary.openingCash).toBe(2000);
    expect(morning.body.summary.expectedCash).toBe(2000);
    expect(morning.body.storeCashboxBalance).toBe(2000);

    // During the day: sell 1 unit @ 1,140 EGP cash -> drawer & cashbox both 3,140 EGP
    await request(app.getHttpServer())
      .post('/api/v1/pos/checkout')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: 'chk-boutique-1',
        cashShiftId: morning.body.id,
        items: [{ variantId, quantity: 1 }],
        payments: [{ paymentMethodCode: 'CASH', amount: 1140 }],
      })
      .expect(201);

    const live = await request(app.getHttpServer())
      .get('/api/v1/cash-shifts/current')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(live.body.summary.expectedCash).toBe(3140);
    expect(live.body.storeCashboxBalance).toBe(3140);

    // Night: withdraw all 3,140 and zero drawer in one step (no variance!)
    const closedAll = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${morning.body.id}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ withdrawAmount: 3140, withdrawReason: 'سحب نقدية إقفال الوردية' })
      .expect(200);
    expect(Number(closedAll.body.cashDifference)).toBe(0);
    expect(closedAll.body.withdrawnAmount).toBe(3140);
    expect(closedAll.body.remainingCashboxBalance).toBe(0);

    const sugAfterSweep = await request(app.getHttpServer())
      .get('/api/v1/cash-shifts/suggested-opening')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(sugAfterSweep.body.physicalCashBalance).toBe(0);

    // Next day: open with 1,000 fresh cash, leave 400 in drawer on close (withdraw 600)
    const day2 = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ openingCash: 1000, addedCash: 1000 })
      .expect(201);
    expect(day2.body.storeCashboxBalance).toBe(1000);

    const closedPartial = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${day2.body.id}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ withdrawAmount: 600 })
      .expect(200);
    expect(closedPartial.body.remainingCashboxBalance).toBe(400);

    // Day 3: carryover 400 + add 1,100 fresh = 1,500 total in both shift and store cashbox
    const day3 = await request(app.getHttpServer())
      .post('/api/v1/cash-shifts/open')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ openingCash: 1500, addedCash: 1100 })
      .expect(201);
    expect(day3.body.summary.expectedCash).toBe(1500);
    expect(day3.body.storeCashboxBalance).toBe(1500);

    // Overdraw mid-shift (2,000 out -> expectedCash = -500) and verify clean close without 400 @Min(0) error
    await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${day3.body.id}/movements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ type: 'CASH_OUT', amount: 2000, reason: 'Urgent payout' })
      .expect(201);

    const closedNeg = await request(app.getHttpServer())
      .post(`/api/v1/cash-shifts/${day3.body.id}/close`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    expect(Number(closedNeg.body.expectedCash)).toBe(-500);
    expect(Number(closedNeg.body.actualCounted)).toBe(-500);
    expect(Number(closedNeg.body.cashDifference)).toBe(0);
  });
});
