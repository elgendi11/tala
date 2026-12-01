import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { buildPhoneSearchTerms, normalizePhone } from '../customers/phone.util';

function createSearchInMemoryPrisma() {
  const storeA = '11111111-1111-4111-8111-111111111111';
  const storeB = '22222222-2222-4222-8222-222222222222';
  const state: any = {
    users: [],
    roles: [
      { id: 'r-own', code: 'OWNER', name: 'Owner', nameAr: 'المالك' },
      { id: 'r-csh', code: 'CASHIER', name: 'Cashier', nameAr: 'أمين صندوق' },
    ],
    permissions: [
      { id: 'p1', code: 'invoices:view' },
      { id: 'p2', code: 'customers:view' },
      { id: 'p3', code: 'suppliers:view' },
      { id: 'p4', code: 'purchases:view' },
      { id: 'p5', code: 'products:view' },
    ],
    rolePermissions: [
      { roleId: 'r-own', permissionId: 'p1' },
      { roleId: 'r-own', permissionId: 'p2' },
      { roleId: 'r-own', permissionId: 'p3' },
      { roleId: 'r-own', permissionId: 'p4' },
      { roleId: 'r-own', permissionId: 'p5' },
      { roleId: 'r-csh', permissionId: 'p1' },
      { roleId: 'r-csh', permissionId: 'p2' },
      { roleId: 'r-csh', permissionId: 'p5' },
    ],
    userRoles: [],
    refreshTokens: [],
    customers: [
      {
        id: 'c1',
        name: 'Amira Ali',
        nameAr: 'أميرة علي',
        phone: '+201012345678',
        email: 'amira@example.com',
        tier: 'vip',
        visitsCount: 4,
        lifetimeSpend: 3200,
        marketingConsent: true,
        isActive: true,
      },
    ],
    suppliers: [
      {
        id: 's1',
        name: 'Cairo Horology House',
        nameAr: 'دار ساعات القاهرة',
        phone: '+201122334455',
        email: 'orders@horology.eg',
        origin: 'Egypt',
        balance: 15000,
        isArchived: false,
      },
    ],
    invoices: [
      {
        id: 'inv-a',
        storeId: storeA,
        invoiceNumber: 'INV-2026-296571',
        createdAt: new Date('2026-11-29T18:00:00Z'),
        subtotal: 200,
        discountTotal: 0,
        taxTotal: 0,
        grandTotal: 200,
        status: 'COMPLETED',
        customer: { id: 'c1', name: 'Amira Ali', nameAr: 'أميرة علي', phone: '+201012345678' },
        items: [],
      },
      {
        id: 'inv-b',
        storeId: storeB,
        invoiceNumber: 'INV-2026-296999',
        createdAt: new Date('2026-11-29T18:00:00Z'),
        subtotal: 900,
        discountTotal: 0,
        taxTotal: 0,
        grandTotal: 900,
        status: 'COMPLETED',
        customer: null,
        items: [],
      },
    ],
    purchases: [
      {
        id: 'po-a',
        storeId: storeA,
        poNumber: 'PO-2026-8810',
        status: 'APPROVED',
        totalCost: 12000,
        supplier: { id: 's1', name: 'Cairo Horology House', nameAr: 'دار ساعات القاهرة', phone: '+201122334455' },
      },
      {
        id: 'po-b',
        storeId: storeB,
        poNumber: 'PO-2026-8811',
        status: 'APPROVED',
        totalCost: 5000,
        supplier: { id: 's1', name: 'Cairo Horology House', nameAr: 'دار ساعات القاهرة', phone: '+201122334455' },
      },
    ],
    variants: [
      {
        id: 'v1',
        productId: 'pr1',
        sku: 'THHH',
        sellingPrice: 1500,
        isActive: true,
        product: { name: 'Gold Cuff Bracelet', nameAr: 'إسوارة ذهب', sellingPrice: 1500, isArchived: false },
        barcodes: [{ code: '622000112233' }],
        prices: [{ retailPrice: 1500, isActive: true }],
        inventoryBalances: [{ storeId: storeA, quantity: 7 }],
      },
    ],
  };

  function matchOr(row: any, clauses: any[]): boolean {
    return clauses.some((c: any) => {
      if (c.invoiceNumber?.contains) return row.invoiceNumber.toLowerCase().includes(c.invoiceNumber.contains.toLowerCase());
      if (c.poNumber?.contains) return row.poNumber.toLowerCase().includes(c.poNumber.contains.toLowerCase());
      if (c.sku?.contains) return row.sku.toLowerCase().includes(c.sku.contains.toLowerCase());
      if (c.name?.contains) return row.name.toLowerCase().includes(c.name.contains.toLowerCase());
      if (c.nameAr?.contains) return row.nameAr.includes(c.nameAr.contains);
      if (c.email?.contains) return (row.email ?? '').toLowerCase().includes(c.email.contains.toLowerCase());
      if (c.origin?.contains) return (row.origin ?? '').toLowerCase().includes(c.origin.contains.toLowerCase());
      if (c.phone?.contains) return (row.phone ?? '').includes(c.phone.contains);
      if (c.barcodes?.some?.code?.contains) return (row.barcodes ?? []).some((b: any) => b.code.includes(c.barcodes.some.code.contains));
      if (c.product?.name?.contains) return row.product.name.toLowerCase().includes(c.product.name.contains.toLowerCase());
      if (c.product?.nameAr?.contains) return row.product.nameAr.includes(c.product.nameAr.contains);
      if (c.customer?.name?.contains) return (row.customer?.name ?? '').toLowerCase().includes(c.customer.name.contains.toLowerCase());
      if (c.customer?.nameAr?.contains) return (row.customer?.nameAr ?? '').includes(c.customer.nameAr.contains);
      if (c.customer?.phone?.contains) return (row.customer?.phone ?? '').includes(c.customer.phone.contains);
      if (c.supplier?.name?.contains) return (row.supplier?.name ?? '').toLowerCase().includes(c.supplier.name.contains.toLowerCase());
      if (c.supplier?.nameAr?.contains) return (row.supplier?.nameAr ?? '').includes(c.supplier.nameAr.contains);
      if (c.supplier?.phone?.contains) return (row.supplier?.phone ?? '').includes(c.supplier.phone.contains);
      return false;
    });
  }

  return {
    state,
    prisma: {
      store: { findUnique: async () => ({ id: storeA, code: 'CAI-01', name: 'TALA', nameAr: 'تلا' }) },
      user: {
        findUnique: async ({ where }: any) => {
          const u = state.users.find((x: any) => x.id === where.id || x.email === where.email);
          if (!u) return null;
          return {
            ...u,
            store: { id: storeA, code: 'CAI-01', name: 'TALA', nameAr: 'تلا' },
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
        update: async () => ({}),
      },
      refreshToken: { create: async ({ data }: any) => ({ id: crypto.randomUUID(), ...data }) },
      salesInvoice: {
        findMany: async ({ where }: any) =>
          state.invoices.filter((i: any) => i.storeId === where.storeId && matchOr(i, where.OR)),
      },
      customer: {
        findMany: async ({ where }: any) =>
          state.customers.filter((c: any) => c.isActive && matchOr(c, where.OR)),
      },
      supplier: {
        findMany: async ({ where }: any) =>
          state.suppliers.filter((s: any) => !s.isArchived && matchOr(s, where.OR)),
      },
      purchaseOrder: {
        findMany: async ({ where }: any) =>
          state.purchases.filter((p: any) => p.storeId === where.storeId && matchOr(p, where.OR)),
      },
      productVariant: {
        findMany: async ({ where }: any) =>
          state.variants.filter((v: any) => v.isActive && !v.product.isArchived && matchOr(v, where.OR)),
      },
    },
  };
}

describe('Global Search (/api/v1/search) Multi-Entity, Digits & RBAC', () => {
  let app: INestApplication;
  let ownerToken: string;
  let cashierToken: string;

  beforeAll(async () => {
    const mock = createSearchInMemoryPrisma();
    const passHash = await argon2.hash('StrongPass#2026');
    mock.state.users.push(
      {
        id: 'u-own',
        storeId: '11111111-1111-4111-8111-111111111111',
        email: 'owner@tala.luxury',
        passwordHash: passHash,
        fullName: 'Owner',
        fullNameAr: 'المالك',
        isActive: true,
      },
      {
        id: 'u-csh',
        storeId: '11111111-1111-4111-8111-111111111111',
        email: 'cashier@tala.luxury',
        passwordHash: passHash,
        fullName: 'Cashier',
        fullNameAr: 'كاشير',
        isActive: true,
      }
    );
    mock.state.userRoles.push({ userId: 'u-own', roleId: 'r-own' }, { userId: 'u-csh', roleId: 'r-csh' });

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(mock.prisma)
      .compile();

    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    ownerToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'owner@tala.luxury', password: 'StrongPass#2026' })
        .expect(200)
    ).body.accessToken;

    cashierToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'cashier@tala.luxury', password: 'StrongPass#2026' })
        .expect(200)
    ).body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication (401)', async () => {
    await request(app.getHttpServer()).get('/api/v1/search?q=INV').expect(401);
  });

  it('Arabic-Indic phone digits normalize cleanly and generate broad search candidates', () => {
    expect(normalizePhone('٠١٠١٢٣٤٥٦٧٨')).toBe('+201012345678');
    expect(buildPhoneSearchTerms('٠١٠١٢٣٤')).toEqual(expect.arrayContaining(['0101234', '101234']));
  });

  it('searches invoices by invoice number suffix (store-scoped) without leaking store B', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/search?q=296')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(res.body.invoices).toHaveLength(1);
    expect(res.body.invoices[0].invoiceNumber).toBe('INV-2026-296571');
  });

  it('searches customers AND their invoices by local/Arabic mobile number', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/search?q=${encodeURIComponent('٠١٠١٢٣٤٥٦٧٨')}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(res.body.customers).toHaveLength(1);
    expect(res.body.customers[0].name).toBe('Amira Ali');
    expect(res.body.invoices).toHaveLength(1);
    expect(res.body.invoices[0].invoiceNumber).toBe('INV-2026-296571');
  });

  it('searches suppliers and their POs by Arabic name or supplier phone, and hides both from cashier', async () => {
    const ownerRes = await request(app.getHttpServer())
      .get(`/api/v1/search?q=${encodeURIComponent('دار ساعات')}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(ownerRes.body.suppliers).toHaveLength(1);
    expect(ownerRes.body.purchases).toHaveLength(1);
    expect(ownerRes.body.purchases[0].poNumber).toBe('PO-2026-8810');

    const cashierRes = await request(app.getHttpServer())
      .get(`/api/v1/search?q=${encodeURIComponent('دار ساعات')}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    expect(cashierRes.body.suppliers).toEqual([]);
    expect(cashierRes.body.purchases).toEqual([]);
  });
});
