import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

/**
 * NOTE: Unit & HTTP integration suite running against an in-memory transactional Prisma test double.
 * Real PostgreSQL 16 integration, concurrency, and full financial reconciliation live in `finance.postgres.e2e-spec.ts`.
 */
function createFinanceInMemoryPrisma() {
  const storeA = '11111111-1111-4111-8111-111111111111';
  const storeB = '22222222-2222-4222-8222-222222222222';
  const catLease = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const revCatStyling = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';

  const state: any = {
    users: [],
    roles: [
      { id: 'r-sa', code: 'SUPER_ADMIN', name: 'Super Admin', nameAr: 'مدير النظام' },
      { id: 'r-staff', code: 'STAFF_FIN', name: 'Finance Clerk', nameAr: 'موظف مالي' },
    ],
    permissions: [
      { id: 'p1', code: 'expenses:view' },
      { id: 'p2', code: 'expenses:create' },
      { id: 'p3', code: 'expenses:edit' },
      { id: 'p4', code: 'expenses:submit' },
      { id: 'p5', code: 'expenses:approve' },
      { id: 'p6', code: 'expenses:pay' },
      { id: 'p7', code: 'expenses:cancel' },
      { id: 'p8', code: 'revenue:view' },
      { id: 'p9', code: 'revenue:create' },
      { id: 'p10', code: 'revenue:approve' },
      { id: 'p11', code: 'financial_reports:view' },
      { id: 'p12', code: 'financial_reports:export' },
      { id: 'p13', code: 'cash_balances:view' },
    ],
    rolePermissions: [
      { roleId: 'r-staff', permissionId: 'p1' },
      { roleId: 'r-staff', permissionId: 'p2' },
      { roleId: 'r-staff', permissionId: 'p3' },
      { roleId: 'r-staff', permissionId: 'p4' },
      { roleId: 'r-staff', permissionId: 'p8' },
      { roleId: 'r-staff', permissionId: 'p9' },
    ],
    userRoles: [],
    refreshTokens: [],
    expenseCategories: [
      { id: catLease, name: 'Boutique Lease', nameAr: 'إيجار البوتيك', parentId: null, isActive: true },
    ],
    revenueCategories: [
      { id: revCatStyling, name: 'Private Styling Fee', nameAr: 'رسوم تنسيق خاص', isActive: true },
    ],
    expenses: [],
    expensePayments: [],
    recurringExpenses: [],
    revenueEntries: [],
    financialMovements: [],
    cashShifts: [
      {
        id: '33333333-3333-4333-8333-333333333331',
        storeId: storeA,
        status: 'OPEN',
        openingCash: 1000,
        openedAt: new Date(),
      },
    ],
    cashMovements: [
      {
        id: 'cm-open-1',
        cashShiftId: '33333333-3333-4333-8333-333333333331',
        type: 'OPENING_FLOAT',
        amount: 1000,
        createdAt: new Date(),
      },
    ],
    salesInvoices: [],
    salesReturns: [],
    payments: [],
    suppliers: [],
    supplierPayments: [],
    auditLogs: [],
  };

  function matchWhere(row: any, where: any = {}): boolean {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === 'OR' && Array.isArray(v)) {
        if (!v.some((clause) => matchWhere(row, clause))) return false;
        continue;
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        const val = row[k];
        if ('not' in v) {
          if (v.not === null && val === null) return false;
          if (v.not !== null && val === v.not) return false;
        }
        if ('in' in v && Array.isArray(v.in) && !v.in.includes(val)) return false;
        if ('notIn' in v && Array.isArray(v.notIn) && v.notIn.includes(val)) return false;
        if ('lte' in v && !(new Date(val) <= new Date((v as any).lte))) return false;
        if ('gte' in v && !(new Date(val) >= new Date((v as any).gte))) return false;
        if ('contains' in v && !String(val ?? '').toLowerCase().includes(String((v as any).contains).toLowerCase())) {
          return false;
        }
        continue;
      }
      if (row[k] !== v) return false;
    }
    return true;
  }

  function cloneState(s: any) {
    return structuredClone(s);
  }

  function buildProxy(s: any): any {
    const hydrateExpense = (e: any) => ({
      ...e,
      category: s.expenseCategories.find((c: any) => c.id === e.categoryId) ?? null,
      payments: s.expensePayments.filter((p: any) => p.expenseId === e.id),
    });

    const hydrateRevenue = (r: any) => ({
      ...r,
      category: s.revenueCategories.find((c: any) => c.id === r.revenueCategoryId) ?? null,
    });

    return {
      user: {
        findUnique: async ({ where, include }: any) => {
          const u = s.users.find((x: any) => (where.id ? x.id === where.id : x.email === where.email));
          if (!u) return null;
          if (!include?.roles) return u;
          const ur = s.userRoles
            .filter((r: any) => r.userId === u.id)
            .map((r: any) => {
              const role = s.roles.find((rl: any) => rl.id === r.roleId);
              const perms = s.rolePermissions
                .filter((rp: any) => rp.roleId === role.id)
                .map((rp: any) => ({ permission: s.permissions.find((p: any) => p.id === rp.permissionId) }));
              return { role: { ...role, permissions: perms } };
            });
          return { ...u, roles: ur };
        },
        update: async ({ where, data }: any) => {
          const u = s.users.find((x: any) => x.id === where.id);
          Object.assign(u, data);
          return u;
        },
      },
      refreshToken: {
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
          s.refreshTokens.push(row);
          return row;
        },
        findFirst: async ({ where }: any) => s.refreshTokens.find((t: any) => matchWhere(t, where)) ?? null,
      },
      expenseCategory: {
        findMany: async ({ where }: any) =>
          s.expenseCategories
            .filter((c: any) => matchWhere(c, where))
            .map((c: any) => ({
              ...c,
              subcategories: s.expenseCategories.filter((sc: any) => sc.parentId === c.id),
              parent: s.expenseCategories.find((p: any) => p.id === c.parentId) ?? null,
            })),
        findUnique: async ({ where }: any) =>
          s.expenseCategories.find((c: any) => (where.id ? c.id === where.id : c.name === where.name)) ?? null,
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), isActive: true, createdAt: new Date(), ...data };
          s.expenseCategories.push(row);
          return row;
        },
      },
      expense: {
        findMany: async ({ where, skip = 0, take = 50 }: any) =>
          s.expenses.filter((e: any) => matchWhere(e, where)).slice(skip, skip + take).map(hydrateExpense),
        count: async ({ where }: any) => s.expenses.filter((e: any) => matchWhere(e, where)).length,
        findUnique: async ({ where }: any) => {
          if (where.id) return s.expenses.find((e: any) => e.id === where.id) ?? null;
          if (where.storeId_referenceNumber) {
            const { storeId, referenceNumber } = where.storeId_referenceNumber;
            return (
              s.expenses.find((e: any) => e.storeId === storeId && e.referenceNumber === referenceNumber) ??
              null
            );
          }
          return null;
        },
        findFirst: async ({ where, include }: any) => {
          const e = s.expenses.find((x: any) => matchWhere(x, where));
          if (!e) return null;
          return include ? hydrateExpense(e) : e;
        },
        create: async ({ data }: any) => {
          const row = {
            id: crypto.randomUUID(),
            paidAmount: 0,
            currency: 'EGP',
            expenseDate: new Date(),
            dueDate: null,
            submittedAt: null,
            approvedAt: null,
            approvedById: null,
            reversalOfId: null,
            cancelledAt: null,
            rejectedReason: null,
            createdAt: new Date(),
            ...data,
          };
          s.expenses.push(row);
          return hydrateExpense(row);
        },
        update: async ({ where, data }: any) => {
          const row = s.expenses.find((e: any) => e.id === where.id);
          Object.assign(row, data);
          return hydrateExpense(row);
        },
      },
      expensePayment: {
        findUnique: async ({ where }: any) => {
          const { storeId, idempotencyKey } = where.storeId_idempotencyKey;
          return (
            s.expensePayments.find(
              (p: any) => p.storeId === storeId && p.idempotencyKey === idempotencyKey
            ) ?? null
          );
        },
        create: async ({ data }: any) => {
          const dup = s.expensePayments.find(
            (p: any) => p.storeId === data.storeId && p.idempotencyKey === data.idempotencyKey
          );
          if (dup) throw { code: 'P2002' };
          const row = { id: crypto.randomUUID(), paidAt: new Date(), ...data };
          s.expensePayments.push(row);
          return row;
        },
      },
      recurringExpense: {
        findMany: async ({ where }: any) =>
          s.recurringExpenses
            .filter((r: any) => matchWhere(r, where))
            .map((r: any) => ({ ...r, category: s.expenseCategories.find((c: any) => c.id === r.categoryId) })),
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), isActive: true, ...data };
          s.recurringExpenses.push(row);
          return { ...row, category: s.expenseCategories.find((c: any) => c.id === row.categoryId) };
        },
        update: async ({ where, data }: any) => {
          const row = s.recurringExpenses.find((r: any) => r.id === where.id);
          Object.assign(row, data);
          return row;
        },
      },
      revenueCategory: {
        findMany: async ({ where }: any) => s.revenueCategories.filter((c: any) => matchWhere(c, where)),
        findUnique: async ({ where }: any) =>
          s.revenueCategories.find((c: any) => (where.id ? c.id === where.id : c.name === where.name)) ?? null,
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), isActive: true, ...data };
          s.revenueCategories.push(row);
          return row;
        },
      },
      revenueEntry: {
        findMany: async ({ where, skip = 0, take = 50 }: any) =>
          s.revenueEntries.filter((r: any) => matchWhere(r, where)).slice(skip, skip + take).map(hydrateRevenue),
        count: async ({ where }: any) => s.revenueEntries.filter((r: any) => matchWhere(r, where)).length,
        findUnique: async ({ where }: any) => {
          if (where.storeId_sourceType_sourceId) {
            const { storeId, sourceType, sourceId } = where.storeId_sourceType_sourceId;
            return (
              s.revenueEntries.find(
                (r: any) =>
                  r.storeId === storeId && r.sourceType === sourceType && r.sourceId === sourceId
              ) ?? null
            );
          }
          return null;
        },
        findFirst: async ({ where }: any) => s.revenueEntries.find((r: any) => matchWhere(r, where)) ?? null,
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), recognizedAt: new Date(), ...data };
          s.revenueEntries.push(row);
          return hydrateRevenue(row);
        },
        update: async ({ where, data }: any) => {
          const row = s.revenueEntries.find((r: any) => r.id === where.id);
          Object.assign(row, data);
          return hydrateRevenue(row);
        },
      },
      financialMovement: {
        findMany: async ({ where }: any) => s.financialMovements.filter((m: any) => matchWhere(m, where)),
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), occurredAt: new Date(), ...data };
          s.financialMovements.push(row);
          return row;
        },
      },
      cashShift: {
        findMany: async ({ where, include }: any) =>
          s.cashShifts
            .filter((sh: any) => matchWhere(sh, where))
            .map((sh: any) =>
              include?.movements
                ? { ...sh, movements: s.cashMovements.filter((m: any) => m.cashShiftId === sh.id) }
                : sh
            ),
        findFirst: async ({ where }: any) => s.cashShifts.find((sh: any) => matchWhere(sh, where)) ?? null,
        findUnique: async ({ where }: any) => s.cashShifts.find((sh: any) => sh.id === where.id) ?? null,
      },
      cashMovement: {
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
          s.cashMovements.push(row);
          return row;
        },
      },
      salesInvoice: { findMany: async ({ where }: any) => s.salesInvoices.filter((x: any) => matchWhere(x, where)) },
      salesReturn: { findMany: async ({ where }: any) => s.salesReturns.filter((x: any) => matchWhere(x, where)) },
      payment: { findMany: async () => [] },
      supplier: { findMany: async ({ where }: any) => s.suppliers.filter((x: any) => matchWhere(x, where)) },
      supplierPayment: { findMany: async ({ where }: any) => s.supplierPayments.filter((x: any) => matchWhere(x, where)) },
      auditLog: {
        create: async ({ data }: any) => {
          const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
          s.auditLogs.push(row);
          return row;
        },
      },
      $transaction: async (arg: any) => {
        if (Array.isArray(arg)) return Promise.all(arg);
        const snap = cloneState(s);
        try {
          const res = await arg(buildProxy(snap));
          Object.assign(s, snap);
          return res;
        } catch (err) {
          throw err;
        }
      },
    };
  }

  return { state, storeA, storeB, catLease, revCatStyling, client: buildProxy(state) };
}

describe('Phase G: Expenses, Revenue & Financial Management (Unit & HTTP Mock Suite)', () => {
  let app: INestApplication;
  let dbl: ReturnType<typeof createFinanceInMemoryPrisma>;
  let adminToken: string;
  let staffToken: string;
  let storeBToken: string;

  beforeAll(async () => {
    dbl = createFinanceInMemoryPrisma();
    const hash = await argon2.hash('PhaseG@2026!', { type: argon2.argon2id });

    dbl.state.users.push(
      {
        id: 'u-admin',
        storeId: dbl.storeA,
        email: 'admin@tala.test',
        passwordHash: hash,
        fullName: 'Admin User',
        fullNameAr: 'المدير',
        isActive: true,
        tokenVersion: 1,
      },
      {
        id: 'u-staff',
        storeId: dbl.storeA,
        email: 'staff@tala.test',
        passwordHash: hash,
        fullName: 'Clerk User',
        fullNameAr: 'موظف',
        isActive: true,
        tokenVersion: 1,
      },
      {
        id: 'u-storeb',
        storeId: dbl.storeB,
        email: 'storeb@tala.test',
        passwordHash: hash,
        fullName: 'Store B Admin',
        fullNameAr: 'مدير ب',
        isActive: true,
        tokenVersion: 1,
      }
    );
    dbl.state.userRoles.push(
      { userId: 'u-admin', roleId: 'r-sa' },
      { userId: 'u-staff', roleId: 'r-staff' },
      { userId: 'u-storeb', roleId: 'r-sa' }
    );

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(dbl.client)
      .compile();

    app = modRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    const login = async (email: string) => {
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'PhaseG@2026!' })
        .expect(200);
      return r.body.accessToken as string;
    };

    adminToken = await login('admin@tala.test');
    staffToken = await login('staff@tala.test');
    storeBToken = await login('storeb@tala.test');
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces full expense approval, RBAC denial (403), partial payments, and idempotency', async () => {
    // Staff creates & submits expense
    const created = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ categoryId: dbl.catLease, vendor: 'Zamalek Estate', amount: 1000 })
      .expect(201);
    expect(created.body.status).toBe('DRAFT');

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${created.body.id}/submit`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    // Staff cannot approve -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${created.body.id}/approve`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Cannot edit once pending approval -> 400
    await request(app.getHttpServer())
      .patch(`/api/v1/expenses/${created.body.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ amount: 2000 })
      .expect(400);

    // Admin approves
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${created.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // Store B cannot touch Store A's expense -> 404
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${created.body.id}/pay`)
      .set('Authorization', `Bearer ${storeBToken}`)
      .send({ amount: 100, paymentMethodCode: 'BANK_TRANSFER', channel: 'BANK', idempotencyKey: 'sb-1' })
      .expect(404);

    // Partial cash payment 400 EGP
    const p1 = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${created.body.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 400, paymentMethodCode: 'CASH', channel: 'CASH', idempotencyKey: 'pay-1' })
      .expect(201);
    expect(p1.body.expense.status).toBe('PARTIALLY_PAID');

    // Duplicate idempotencyKey rejected -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${created.body.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 400, paymentMethodCode: 'CASH', channel: 'CASH', idempotencyKey: 'pay-1' })
      .expect(409);

    // Remaining bank payment 600 EGP -> PAID
    const p2 = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${created.body.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 600, paymentMethodCode: 'BANK_TRANSFER', channel: 'BANK', idempotencyKey: 'pay-2' })
      .expect(201);
    expect(p2.body.expense.status).toBe('PAID');
  });

  it('prevents manual posting of POS sourceTypes and computes Gross Profit & Operating Result', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        revenueCategoryId: dbl.revCatStyling,
        sourceType: 'SALES_INVOICE',
        netAmount: 500,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
      })
      .expect(400);

    const manRev = await request(app.getHttpServer())
      .post('/api/v1/revenues')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        revenueCategoryId: dbl.revCatStyling,
        payerName: 'VIP Client',
        netAmount: 1500,
        taxAmount: 0,
        channel: 'BANK',
        paymentMethodCode: 'BANK_TRANSFER',
      })
      .expect(201);
    expect(manRev.body.status).toBe('APPROVED');

    // Summary: Physical cash = 1000 open - 400 cash exp = 600; Bank = 1500 rev - 600 bank exp = 900
    const summary = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(summary.body.metrics.otherOperatingRevenue).toBe(1500);
    expect(summary.body.metrics.operatingExpenses).toBe(1000);
    expect(summary.body.metrics.operatingResult).toBe(500);
    expect(summary.body.metrics.physicalCashBalance).toBe(600);
    expect(summary.body.metrics.bankBalance).toBe(900);

    const csv = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('Operating Result');
  });
});

