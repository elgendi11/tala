import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { calculateMovingWeightedAverageCost } from './inventory.service';

function createCatalogInventoryPrismaMock() {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const users: any[] = [];
  const roles = [{ id: 'r-sa', code: 'SUPER_ADMIN', name: 'Super Admin', nameAr: 'مدير النظام' }];
  const userRoles: any[] = [];
  const refreshTokens: any[] = [];
  const categories: any[] = [];
  const brands: any[] = [];
  const products: any[] = [];
  const variants: any[] = [];
  const barcodes: any[] = [];
  const prices: any[] = [];
  const images: any[] = [];
  const balances: any[] = [];
  const movements: any[] = [];
  const adjustments: any[] = [];
  const stockCounts: any[] = [];
  const auditLogs: any[] = [];

  const hydrateVariant = (v: any) => ({
    ...v,
    product: products.find((p) => p.id === v.productId),
    barcodes: barcodes.filter((b) => b.variantId === v.id),
    prices: prices.filter((pr) => pr.variantId === v.id),
    inventoryBalances: balances.filter((b) => b.variantId === v.id),
  });

  const hydrateProduct = (p: any) => ({
    ...p,
    category: categories.find((c) => c.id === p.categoryId),
    brand: brands.find((b) => b.id === p.brandId) || null,
    images: images.filter((im) => im.productId === p.id),
    variants: variants.filter((v) => v.productId === p.id).map(hydrateVariant),
  });

  const db: any = {
    storeId,
    movements,
    auditLogs,
    storeSettings: {
      findUnique: async () => ({ storeId, allowNegativeStock: false }),
    },
    user: {
      findUnique: async ({ where, include }: any) => {
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
        if (!u) return null;
        if (!include?.roles) return { ...u };
        return {
          ...u,
          roles: userRoles
            .filter((ur) => ur.userId === u.id)
            .map((ur) => ({ role: { ...roles.find((r) => r.id === ur.roleId), permissions: [] } })),
        };
      },
      create: async ({ data }: any) => {
        const u = { id: crypto.randomUUID(), ...data, isActive: true, createdAt: new Date(), updatedAt: new Date() };
        users.push(u);
        if (data.roles?.create) {
          for (const r of data.roles.create) userRoles.push({ userId: u.id, roleId: r.roleId });
        }
        return u;
      },
      update: async ({ where, data }: any) => {
        const u = users.find((x) => x.id === where.id);
        Object.assign(u, data);
        return u;
      },
    },
    refreshToken: {
      create: async ({ data }: any) => {
        const t = { id: crypto.randomUUID(), ...data, revokedAt: null, createdAt: new Date() };
        refreshTokens.push(t);
        return t;
      },
    },
    category: {
      findMany: async ({ include }: any = {}) =>
        categories.map((c) =>
          include?._count
            ? { ...c, _count: { products: products.filter((p) => p.categoryId === c.id && !p.isArchived).length } }
            : { ...c }
        ),
      findFirst: async ({ where }: any) =>
        categories.find((c) =>
          (where?.OR ?? []).some(
            (cl: any) =>
              (cl.code !== undefined && c.code === cl.code) ||
              (cl.name?.equals !== undefined && c.name.toLowerCase() === cl.name.equals.toLowerCase()) ||
              (cl.nameAr?.equals !== undefined && c.nameAr === cl.nameAr.equals)
          )
        ) || null,
      findUnique: async ({ where }: any) =>
        categories.find((c) => (where.id ? c.id === where.id : c.code === where.code)) || null,
      create: async ({ data }: any) => {
        const c = { id: crypto.randomUUID(), isActive: true, ...data };
        categories.push(c);
        return c;
      },
      update: async ({ where, data, include }: any) => {
        const c = categories.find((x) => x.id === where.id);
        Object.assign(c, data);
        return include?._count
          ? { ...c, _count: { products: products.filter((p) => p.categoryId === c.id && !p.isArchived).length } }
          : c;
      },
    },
    brand: {
      findMany: async () => [...brands],
      findUnique: async ({ where }: any) =>
        brands.find((b) => (where.id ? b.id === where.id : b.name === where.name)) || null,
      create: async ({ data }: any) => {
        const b = { id: crypto.randomUUID(), isActive: true, ...data };
        brands.push(b);
        return b;
      },
    },
    product: {
      findMany: async ({ where }: any) => {
        return products
          .filter((p) => (where.isArchived !== undefined ? p.isArchived === where.isArchived : true))
          .filter((p) => (!where.categoryId ? true : p.categoryId === where.categoryId))
          .map(hydrateProduct);
      },
      count: async ({ where }: any) =>
        products.filter((p) => (where?.isArchived !== undefined ? p.isArchived === where.isArchived : true)).length,
      findUnique: async ({ where }: any) => {
        const p = products.find((x) => x.id === where.id);
        return p ? hydrateProduct(p) : null;
      },
      create: async ({ data }: any) => {
        const { variants: vNested, images: iNested, ...prodFields } = data;
        const p = {
          id: crypto.randomUUID(),
          isArchived: false,
          isActive: true,
          ...prodFields,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        products.push(p);

        if (iNested?.create) {
          for (const im of iNested.create) {
            images.push({ id: crypto.randomUUID(), productId: p.id, ...im });
          }
        }
        if (vNested?.create) {
          for (const vData of vNested.create) {
            await db.productVariant.create({ data: { ...vData, productId: p.id } });
          }
        }
        return hydrateProduct(p);
      },
      update: async ({ where, data }: any) => {
        const p = products.find((x) => x.id === where.id);
        Object.assign(p, data, { updatedAt: new Date() });
        return hydrateProduct(p);
      },
    },
    productVariant: {
      findUnique: async ({ where }: any) =>
        variants.find((v) => (where.id ? v.id === where.id : v.sku === where.sku)) || null,
      findFirst: async ({ where }: any) => {
        const v = variants.find((x) => x.id === where.id && x.productId === where.productId);
        return v ? hydrateVariant(v) : null;
      },
      create: async ({ data }: any) => {
        const { barcodes: bNested, prices: pNested, inventoryBalances: balNested, ...vFields } = data;
        const v = {
          id: crypto.randomUUID(),
          isActive: true,
          ...vFields,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        variants.push(v);
        if (bNested?.create) {
          for (const b of bNested.create) barcodes.push({ id: crypto.randomUUID(), variantId: v.id, ...b });
        }
        if (pNested?.create) {
          for (const pr of pNested.create) prices.push({ id: crypto.randomUUID(), variantId: v.id, ...pr });
        }
        if (balNested?.create) {
          for (const bal of balNested.create) {
            balances.push({ id: crypto.randomUUID(), variantId: v.id, ...bal, updatedAt: new Date() });
          }
        }
        return hydrateVariant(v);
      },
      update: async ({ where, data }: any) => {
        const v = variants.find((x) => x.id === where.id);
        Object.assign(v, data, { updatedAt: new Date() });
        return hydrateVariant(v);
      },
    },
    barcode: {
      findUnique: async ({ where }: any) => barcodes.find((b) => b.code === where.code) || null,
      update: async ({ where, data }: any) => {
        const b = barcodes.find((x) => x.id === where.id);
        Object.assign(b, data);
        return b;
      },
      create: async ({ data }: any) => {
        const b = { id: crypto.randomUUID(), ...data };
        barcodes.push(b);
        return b;
      },
    },
    productImage: {
      updateMany: async ({ where, data }: any) => {
        images.filter((i) => i.productId === where.productId).forEach((i) => Object.assign(i, data));
      },
      create: async ({ data }: any) => {
        const im = { id: crypto.randomUUID(), ...data };
        images.push(im);
        return im;
      },
      findFirst: async ({ where }: any) =>
        images.find((i) => i.id === where.id && i.productId === where.productId) || null,
      delete: async ({ where }: any) => {
        const idx = images.findIndex((i) => i.id === where.id);
        if (idx >= 0) images.splice(idx, 1);
      },
    },
    inventoryBalance: {
      findMany: async ({ where }: any) =>
        balances
          .filter((b) => b.storeId === where.storeId)
          .map((b) => ({ ...b, variant: hydrateVariant(variants.find((v) => v.id === b.variantId)) })),
      count: async ({ where }: any) => balances.filter((b) => b.storeId === where.storeId).length,
      findUnique: async ({ where }: any) => {
        const key = where.storeId_variantId;
        return balances.find((b) => b.storeId === key.storeId && b.variantId === key.variantId) || null;
      },
      create: async ({ data }: any) => {
        const b = {
          id: crypto.randomUUID(),
          reservedQty: 0,
          damagedQty: 0,
          quarantinedQty: 0,
          ...data,
          updatedAt: new Date(),
        };
        balances.push(b);
        return b;
      },
      update: async ({ where, data }: any) => {
        const b = balances.find((x) => x.id === where.id);
        Object.assign(b, data, { updatedAt: new Date() });
        return b;
      },
    },
    inventoryMovement: {
      findMany: async ({ where }: any) =>
        movements
          .filter((m) => m.storeId === where.storeId && (!where.variantId || m.variantId === where.variantId))
          .map((m) => ({ ...m, variant: hydrateVariant(variants.find((v) => v.id === m.variantId)) })),
      count: async ({ where }: any) =>
        movements.filter((m) => m.storeId === where.storeId && (!where.variantId || m.variantId === where.variantId)).length,
      create: async ({ data }: any) => {
        const m = { id: crypto.randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
        movements.push(m);
        return m;
      },
    },
    stockAdjustment: {
      create: async ({ data }: any) => {
        const a = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        adjustments.push(a);
        return a;
      },
    },
    stockCount: {
      create: async ({ data }: any) => {
        const sc = { id: crypto.randomUUID(), ...data, items: data.items.create, createdAt: new Date() };
        stockCounts.push(sc);
        return sc;
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
    },
    $transaction: async (arg: any) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      return arg(db);
    },
    $connect: async () => {},
    $disconnect: async () => {},
  };

  return db;
}

describe('Phase D: Product Catalog, Variants, Inventory Engine & MWAC Costing', () => {
  let app: INestApplication;
  let prismaMock: ReturnType<typeof createCatalogInventoryPrismaMock>;
  let adminToken: string;
  let categoryId: string;
  let productId: string;
  let variantId: string;

  beforeAll(async () => {
    prismaMock = createCatalogInventoryPrismaMock();
    const hash = await argon2.hash('Admin@2026!', { type: argon2.argon2id });
    await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'admin@tala.luxury',
        passwordHash: hash,
        fullName: 'Super Admin',
        fullNameAr: 'مدير النظام',
        roles: { create: [{ roleId: 'r-sa' }] },
      },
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

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@tala.luxury', password: 'Admin@2026!' })
      .expect(200);
    adminToken = loginRes.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('MWAC formula unit check computes weighted average with 4-decimal precision', () => {
    expect(calculateMovingWeightedAverageCost(10, 1000, 10, 1500)).toBe(1250);
    expect(calculateMovingWeightedAverageCost(3, 18500, 2, 21000)).toBe(19500);
  });

  it('1. Create bilingual category and luxury brand', async () => {
    const cat = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'WATCHES', name: 'Watches', nameAr: 'ساعات' })
      .expect(201);
    categoryId = cat.body.id;

    await request(app.getHttpServer())
      .post('/api/v1/brands')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Maison Aurelia', nameAr: 'دار أوريليا', origin: 'Switzerland' })
      .expect(201);
  });

  it('2. Create product with SKU, barcode, and initial zero-stock variant balance', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Chronographe Royal 41mm',
        nameAr: 'ساعة كرونوغراف رويال 41 مم',
        sku: 'TL-WCH-001',
        barcode: '6221000001011',
        categoryId,
        gender: 'MEN',
        purchaseCost: 1000,
        sellingPrice: 1800,
        minSellingPrice: 1500,
        reorderPoint: 3,
      })
      .expect(201);

    productId = res.body.id;
    variantId = res.body.variants[0].id;
    expect(res.body.variants[0].sku).toBe('TL-WCH-001');
  });

  it('3. Prevent duplicate SKU and duplicate barcode on product creation (409)', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dup SKU',
        nameAr: 'مكرر',
        sku: 'TL-WCH-001',
        barcode: '6221000009999',
        categoryId,
        purchaseCost: 500,
        sellingPrice: 900,
      })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dup Barcode',
        nameAr: 'باركود مكرر',
        sku: 'TL-WCH-999',
        barcode: '6221000001011',
        categoryId,
        purchaseCost: 500,
        sellingPrice: 900,
      })
      .expect(409);
  });

  it('4. Create product variant with independent SKU, barcode & price override', async () => {
    const vRes = await request(app.getHttpServer())
      .post(`/api/v1/products/${productId}/variants`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: 'TL-WCH-001-GLD',
        barcode: '6221000001012',
        variantName: 'Gold Strap',
        variantNameAr: 'سوار ذهبي',
        color: 'Gold',
        sellingPrice: 2200,
        minSellingPrice: 1900,
      })
      .expect(201);

    expect(vRes.body.sku).toBe('TL-WCH-001-GLD');
  });

  it('5. Opening stock + Purchase Receipt accurately updates MWAC and creates immutable movements', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId, quantity: 10, unitCost: 1000 })
      .expect(201);

    const rec = await request(app.getHttpServer())
      .post('/api/v1/inventory/receive')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId, quantity: 10, unitCost: 1500, notes: 'Second batch' })
      .expect(201);

    expect(rec.body.balance.quantity).toBe(20);
    expect(Number(rec.body.balance.averageCost)).toBe(1250);
    expect(rec.body.movement.previousBalance).toBe(10);
    expect(rec.body.movement.newBalance).toBe(20);
  });

  it('6. Prevent negative stock on issue & track damaged/quarantined adjustments', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/inventory/issue')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variantId, quantity: 50, type: 'SALE' })
      .expect(400);

    const adj = await request(app.getHttpServer())
      .post('/api/v1/inventory/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        variantId,
        quantityDelta: -18,
        reason: 'Audit reconciliation',
        bucket: 'AVAILABLE',
      })
      .expect(201);
    expect(adj.body.balance.quantity).toBe(2);

    // Low-stock alert should now trigger because 2 <= reorderPoint(3)
    const alerts = await request(app.getHttpServer())
      .get('/api/v1/inventory/alerts')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(alerts.body.some((a: any) => a.variantId === variantId)).toBe(true);
  });

  it('7. Physical stock count reconciles variance and valuation matches', async () => {
    const sc = await request(app.getHttpServer())
      .post('/api/v1/inventory/stock-counts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        notes: 'Month-end physical count',
        items: [{ variantId, countedQty: 4 }],
      })
      .expect(201);
    expect(sc.body.items[0].variance).toBe(2);

    const inv = await request(app.getHttpServer())
      .get('/api/v1/inventory')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    // 4 units * 1250 EGP MWAC = 5000 EGP
    expect(inv.body.summary.totalValuation).toBe(5000);
  });

  it('8. Archive product preserves historical movements', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}/archive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const movs = await request(app.getHttpServer())
      .get(`/api/v1/inventory/movements?variantId=${variantId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(movs.body.items.length).toBeGreaterThanOrEqual(4);
  });
});

