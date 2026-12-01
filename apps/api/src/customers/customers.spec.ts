import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { normalizePhone, phoneLookupCandidates } from './phone.util';

function createCustomersInMemoryPrisma() {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const state: any = {
    users: [],
    roles: [
      { id: 'r-own', code: 'OWNER', name: 'Owner', nameAr: 'المالك' },
      { id: 'r-csh', code: 'CASHIER', name: 'Cashier', nameAr: 'أمين صندوق' },
    ],
    permissions: [
      { id: 'p1', code: 'customers:view' },
      { id: 'p2', code: 'customers:create' },
      { id: 'p3', code: 'customers:edit' },
    ],
    rolePermissions: [
      { roleId: 'r-own', permissionId: 'p1' },
      { roleId: 'r-own', permissionId: 'p2' },
      { roleId: 'r-own', permissionId: 'p3' },
      { roleId: 'r-csh', permissionId: 'p1' },
      { roleId: 'r-csh', permissionId: 'p2' },
    ],
    userRoles: [],
    refreshTokens: [],
    customers: [],
  };

  function pickSelect(row: any, select?: Record<string, boolean>) {
    if (!select) return { ...row };
    const out: any = {};
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k];
    }
    return out;
  }

  function matchWhere(c: any, where: any): boolean {
    if (!where) return true;
    if (where.isActive !== undefined && c.isActive !== where.isActive) return false;
    if (where.marketingConsent !== undefined && c.marketingConsent !== where.marketingConsent) return false;
    if (where.tier !== undefined && c.tier !== where.tier) return false;
    if (where.id?.not && c.id === where.id.not) return false;
    if (where.phone?.in && !where.phone.in.includes(c.phone)) return false;
    if (where.OR) {
      const ok = where.OR.some((clause: any) => {
        if (clause.name?.contains) return c.name.toLowerCase().includes(clause.name.contains.toLowerCase());
        if (clause.nameAr?.contains) return c.nameAr.includes(clause.nameAr.contains);
        if (clause.phone?.contains) return c.phone.includes(clause.phone.contains);
        return false;
      });
      if (!ok) return false;
    }
    return true;
  }

  const proxy: any = {
    $transaction: async (input: any) => (Array.isArray(input) ? Promise.all(input) : input(proxy)),
    store: {
      findUnique: async () => ({
        id: storeId,
        code: 'CAI-01',
        name: 'TALA Flagship',
        nameAr: 'تلا الرئيسي',
      }),
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = state.users.find((x: any) => x.id === where.id || x.email === where.email);
        if (!u) return null;
        return {
          ...u,
          store: { id: storeId, code: 'CAI-01', name: 'TALA Flagship', nameAr: 'تلا الرئيسي' },
          roles: state.userRoles
            .filter((ur: any) => ur.userId === u.id)
            .map((ur: any) => ({
              role: {
                ...state.roles.find((r: any) => r.id === ur.roleId),
                permissions: state.rolePermissions
                  .filter((rp: any) => rp.roleId === ur.roleId)
                  .map((rp: any) => ({ permission: state.permissions.find((p: any) => p.id === rp.permissionId) })),
              },
            })),
        };
      },
      update: async ({ where, data }: any) => {
        const u = state.users.find((x: any) => x.id === where.id);
        if (u) Object.assign(u, data);
        return u;
      },
    },
    refreshToken: {
      create: async ({ data }: any) => {
        const rt = { id: crypto.randomUUID(), ...data };
        state.refreshTokens.push(rt);
        return rt;
      },
    },
    customer: {
      findMany: async ({ where, select, skip = 0, take = 50 }: any = {}) =>
        state.customers
          .filter((c: any) => matchWhere(c, where))
          .slice(skip, skip + take)
          .map((c: any) => pickSelect(c, select)),
      count: async ({ where }: any = {}) => state.customers.filter((c: any) => matchWhere(c, where)).length,
      findUnique: async ({ where }: any) =>
        state.customers.find((c: any) => c.id === where.id || c.phone === where.phone) || null,
      findFirst: async ({ where, select }: any) => {
        const found = state.customers.find((c: any) => matchWhere(c, where));
        return found ? pickSelect(found, select) : null;
      },
      create: async ({ data, select }: any) => {
        if (state.customers.some((c: any) => c.phone === data.phone)) {
          const err: any = new Error('Unique constraint failed');
          err.code = 'P2002';
          throw err;
        }
        const c = {
          id: crypto.randomUUID(),
          visitsCount: 0,
          lifetimeSpend: 0,
          isActive: true,
          marketingConsent: false,
          marketingConsentAt: null,
          source: null,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.customers.push(c);
        return pickSelect(c, select);
      },
      update: async ({ where, data, select }: any) => {
        const c = state.customers.find((x: any) => x.id === where.id);
        Object.assign(c, data, { updatedAt: new Date() });
        return pickSelect(c, select);
      },
    },
  };

  return { state, prisma: proxy };
}

describe('Customers POS Capture, Lookup, Marketing Consent & RBAC', () => {
  let app: INestApplication;
  let prismaMock: ReturnType<typeof createCustomersInMemoryPrisma>;
  let ownerToken: string;
  let cashierToken: string;

  beforeAll(async () => {
    prismaMock = createCustomersInMemoryPrisma();
    const passHash = await argon2.hash('StrongPass#2026');
    prismaMock.state.users.push(
      {
        id: 'u-owner',
        storeId: '11111111-1111-4111-8111-111111111111',
        email: 'owner@tala.luxury',
        passwordHash: passHash,
        fullName: 'Owner',
        fullNameAr: 'المالك',
        isActive: true,
      },
      {
        id: 'u-cashier',
        storeId: '11111111-1111-4111-8111-111111111111',
        email: 'cashier@tala.luxury',
        passwordHash: passHash,
        fullName: 'Cashier',
        fullNameAr: 'أمين الصندوق',
        isActive: true,
      }
    );
    prismaMock.state.userRoles.push(
      { userId: 'u-owner', roleId: 'r-own' },
      { userId: 'u-cashier', roleId: 'r-csh' }
    );

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock.prisma)
      .compile();

    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const oLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'StrongPass#2026' })
      .expect(200);
    ownerToken = oLogin.body.accessToken;

    const cLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'cashier@tala.luxury', password: 'StrongPass#2026' })
      .expect(200);
    cashierToken = cLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('phone utility normalizes Egyptian local, +intl, 00intl and rejects junk', () => {
    expect(normalizePhone('01012345678')).toBe('+201012345678');
    expect(normalizePhone('+966 50 123 4567')).toBe('+966501234567');
    expect(normalizePhone('00201012345678')).toBe('+201012345678');
    expect(normalizePhone('123')).toBeNull();
    expect(phoneLookupCandidates('+201012345678')).toEqual(['+201012345678', '201012345678']);
  });

  it('cashier can quick-register POS customer with marketing opt-in and lookup normalizes phone', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/customers/quick')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ name: 'أميرة علي', phone: '01012345678', marketingConsent: true })
      .expect(201);

    expect(res.body.phone).toBe('+201012345678');
    expect(res.body.nameAr).toBe('أميرة علي');
    expect(res.body.marketingConsent).toBe(true);

    // Lookup with spaces and 00 prefix finds the exact same record
    const look = await request(app.getHttpServer())
      .get('/api/v1/customers/lookup?phone=0020%201012345678')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(look.body.customer.id).toBe(res.body.id);

    // Lookup for unknown number returns { customer: null }
    const miss = await request(app.getHttpServer())
      .get('/api/v1/customers/lookup?phone=01555555555')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(miss.body.customer).toBeNull();

    // Re-submitting same phone via quick does NOT overwrite original registered name or duplicate
    const again = await request(app.getHttpServer())
      .post('/api/v1/customers/quick')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ name: 'اسم مختلف', phone: '+201012345678', marketingConsent: false })
      .expect(201);
    expect(again.body.id).toBe(res.body.id);
    expect(again.body.name).toBe('أميرة علي');
    expect(again.body.marketingConsent).toBe(true);
    expect(prismaMock.state.customers).toHaveLength(1);
  });

  it('quick rejects invalid short phone numbers with 400', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/customers/quick')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ name: 'Test', phone: '12345' })
      .expect(400);
  });

  it('RBAC: cashier is forbidden (403) from exporting /marketing-contacts, owner gets opted-in contacts only', async () => {
    // Add an unconsented customer
    await request(app.getHttpServer())
      .post('/api/v1/customers/quick')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ name: 'سارة حسن', phone: '01222334455', marketingConsent: false })
      .expect(201);

    await request(app.getHttpServer())
      .get('/api/v1/customers/marketing-contacts')
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);

    const ownerList = await request(app.getHttpServer())
      .get('/api/v1/customers/marketing-contacts')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(ownerList.body.items).toHaveLength(1);
    expect(ownerList.body.items[0].phone).toBe('+201012345678');
  });
});
