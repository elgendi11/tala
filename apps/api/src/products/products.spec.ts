import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { firstValueFrom } from 'rxjs';
import { take, toArray } from 'rxjs/operators';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';

function createProductsSyncInMemoryPrisma() {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const categoryId = '22222222-2222-4222-8222-222222222222';
  const state: any = {
    users: [],
    roles: [
      { id: 'r-own', code: 'OWNER', name: 'Owner', nameAr: 'المالك' },
      { id: 'r-csh', code: 'CASHIER', name: 'Cashier', nameAr: 'أمين صندوق' },
      { id: 'r-inv', code: 'INVENTORY_MANAGER', name: 'Inventory Manager', nameAr: 'مدير المخزون' },
    ],
    permissions: [
      { id: 'p1', code: 'products:view' },
      { id: 'p2', code: 'products:create' },
      { id: 'p3', code: 'products:edit' },
      { id: 'p4', code: 'inventory:view' },
      { id: 'p5', code: 'pos:view' },
    ],
    rolePermissions: [
      { roleId: 'r-own', permissionId: 'p1' },
      { roleId: 'r-own', permissionId: 'p2' },
      { roleId: 'r-own', permissionId: 'p3' },
      { roleId: 'r-own', permissionId: 'p4' },
      { roleId: 'r-own', permissionId: 'p5' },
      { roleId: 'r-csh', permissionId: 'p1' },
      { roleId: 'r-csh', permissionId: 'p5' },
      { roleId: 'r-inv', permissionId: 'p1' },
      { roleId: 'r-inv', permissionId: 'p3' },
      { roleId: 'r-inv', permissionId: 'p4' },
    ],
    userRoles: [],
    refreshTokens: [],
    categories: [{ id: categoryId, code: 'WATCHES', name: 'Watches', nameAr: 'ساعات', isActive: true }],
    brands: [],
    products: [],
    productImages: [],
    variants: [],
    barcodes: [],
    prices: [],
    offers: [],
    balances: [],
    auditLogs: [],
  };

  function getActivePricesSorted(variantId: string, takeOne = false) {
    const active = state.prices
      .filter((pr: any) => pr.variantId === variantId && pr.isActive)
      .sort((a: any, b: any) => new Date(b.effectiveAt).getTime() - new Date(a.effectiveAt).getTime());
    return takeOne ? active.slice(0, 1) : active;
  }

  function hydrateVariant(v: any, takeOnePrice = false) {
    const prod = state.products.find((p: any) => p.id === v.productId);
    return {
      ...v,
      product: prod
        ? {
            ...prod,
            category: state.categories.find((c: any) => c.id === prod.categoryId) ?? null,
            brand: state.brands.find((b: any) => b.id === prod.brandId) ?? null,
            images: state.productImages.filter((im: any) => im.productId === prod.id),
            variants: state.variants.filter((sv: any) => sv.productId === prod.id),
          }
        : null,
      barcodes: state.barcodes.filter((b: any) => b.variantId === v.id),
      prices: getActivePricesSorted(v.id, takeOnePrice),
      inventoryBalances: state.balances.filter((bal: any) => bal.variantId === v.id),
    };
  }

  function hydrateProduct(p: any) {
    return {
      ...p,
      category: state.categories.find((c: any) => c.id === p.categoryId) ?? null,
      brand: state.brands.find((b: any) => b.id === p.brandId) ?? null,
      images: state.productImages.filter((im: any) => im.productId === p.id),
      variants: state.variants
        .filter((v: any) => v.productId === p.id)
        .map((v: any) => ({
          ...v,
          barcodes: state.barcodes.filter((b: any) => b.variantId === v.id),
          prices: getActivePricesSorted(v.id, false),
          inventoryBalances: state.balances.filter((bal: any) => bal.variantId === v.id),
        })),
    };
  }

  const client: any = {
    storeId,
    categoryId,
    state,
    storeSettings: {
      findUnique: async () => ({ storeId, defaultTaxRate: 0, allowNegativeStock: false }),
    },
    user: {
      findUnique: async ({ where, include }: any) => {
        const u = state.users.find((x: any) => (where.id ? x.id === where.id : x.email === where.email));
        if (!u) return null;
        if (!include?.roles) return u;
        return {
          ...u,
          roles: state.userRoles
            .filter((ur: any) => ur.userId === u.id)
            .map((ur: any) => {
              const role = state.roles.find((r: any) => r.id === ur.roleId);
              const permissions = state.rolePermissions
                .filter((rp: any) => rp.roleId === role.id)
                .map((rp: any) => ({ permission: state.permissions.find((p: any) => p.id === rp.permissionId) }));
              return { role: { ...role, permissions } };
            }),
        };
      },
      update: async ({ where, data }: any) => {
        const u = state.users.find((x: any) => x.id === where.id);
        Object.assign(u, data);
        return u;
      },
    },
    refreshToken: {
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        state.refreshTokens.push(row);
        return row;
      },
    },
    category: {
      findUnique: async ({ where }: any) => state.categories.find((c: any) => c.id === where.id) ?? null,
    },
    brand: {
      findUnique: async ({ where }: any) => state.brands.find((b: any) => b.id === where.id) ?? null,
    },
    product: {
      findMany: async ({ where }: any = {}) =>
        state.products
          .filter((p: any) => (where?.isArchived === false ? !p.isArchived : true))
          .map(hydrateProduct),
      count: async ({ where }: any = {}) =>
        state.products.filter((p: any) => (where?.isArchived === false ? !p.isArchived : true)).length,
      findUnique: async ({ where }: any) => {
        const p = state.products.find((x: any) => x.id === where.id);
        return p ? hydrateProduct(p) : null;
      },
      create: async ({ data }: any) => {
        const { variants, images, ...prodFields } = data;
        const prod = {
          id: crypto.randomUUID(),
          isArchived: false,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...prodFields,
        };
        state.products.push(prod);
        for (const img of images?.create ?? []) {
          state.productImages.push({ id: crypto.randomUUID(), productId: prod.id, ...img });
        }
        for (const v of variants?.create ?? []) {
          const { barcodes, prices, inventoryBalances, ...vFields } = v;
          const variant = {
            id: crypto.randomUUID(),
            productId: prod.id,
            isActive: true,
            createdAt: new Date(),
            ...vFields,
          };
          state.variants.push(variant);
          for (const b of barcodes?.create ?? []) {
            state.barcodes.push({ id: crypto.randomUUID(), variantId: variant.id, ...b });
          }
          for (const pr of prices?.create ?? []) {
            state.prices.push({
              id: crypto.randomUUID(),
              variantId: variant.id,
              effectiveAt: new Date(),
              ...pr,
            });
          }
          for (const bal of inventoryBalances?.create ?? []) {
            state.balances.push({ id: crypto.randomUUID(), variantId: variant.id, ...bal });
          }
        }
        return hydrateProduct(prod);
      },
      update: async ({ where, data }: any) => {
        const p = state.products.find((x: any) => x.id === where.id);
        Object.assign(p, data, { updatedAt: new Date() });
        return hydrateProduct(p);
      },
    },
    productImage: {
      updateMany: async ({ where, data }: any) => {
        for (const im of state.productImages.filter((x: any) => x.productId === where.productId)) {
          Object.assign(im, data);
        }
        return { count: 1 };
      },
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), ...data };
        state.productImages.push(row);
        return row;
      },
    },
    productVariant: {
      findMany: async ({ where }: any = {}) =>
        state.variants
          .filter((v: any) => {
            if (where?.isActive && !v.isActive) return false;
            const prod = state.products.find((p: any) => p.id === v.productId);
            if (where?.product?.isArchived === false && prod?.isArchived) return false;
            return true;
          })
          .map((v: any) => hydrateVariant(v, true)),
      findUnique: async ({ where }: any) => {
        const v = state.variants.find((x: any) => (where.id ? x.id === where.id : x.sku === where.sku));
        return v ? hydrateVariant(v, true) : null;
      },
      findFirst: async ({ where }: any) => {
        const v = state.variants.find(
          (x: any) =>
            (!where.id || x.id === where.id) && (!where.productId || x.productId === where.productId)
        );
        return v ? hydrateVariant(v, false) : null;
      },
      create: async ({ data }: any) => {
        const { barcodes, prices, inventoryBalances, ...vFields } = data;
        const variant = { id: crypto.randomUUID(), isActive: true, createdAt: new Date(), ...vFields };
        state.variants.push(variant);
        for (const b of barcodes?.create ?? []) {
          state.barcodes.push({ id: crypto.randomUUID(), variantId: variant.id, ...b });
        }
        for (const pr of prices?.create ?? []) {
          state.prices.push({
            id: crypto.randomUUID(),
            variantId: variant.id,
            effectiveAt: new Date(),
            ...pr,
          });
        }
        for (const bal of inventoryBalances?.create ?? []) {
          state.balances.push({ id: crypto.randomUUID(), variantId: variant.id, ...bal });
        }
        return hydrateVariant(variant, false);
      },
      update: async ({ where, data }: any) => {
        const v = state.variants.find((x: any) => x.id === where.id);
        Object.assign(v, data);
        return hydrateVariant(v, false);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const v of state.variants) {
          if (where.productId && v.productId !== where.productId) continue;
          if (where.minSellingPrice?.gt !== undefined) {
            if (!(Number(v.minSellingPrice ?? 0) > Number(where.minSellingPrice.gt))) continue;
          }
          Object.assign(v, data);
          count += 1;
        }
        return { count };
      },
    },
    barcode: {
      findUnique: async ({ where }: any) => state.barcodes.find((b: any) => b.code === where.code) ?? null,
      update: async ({ where, data }: any) => {
        const b = state.barcodes.find((x: any) => x.id === where.id);
        Object.assign(b, data);
        return b;
      },
      create: async ({ data }: any) => {
        const b = { id: crypto.randomUUID(), ...data };
        state.barcodes.push(b);
        return b;
      },
    },
    productPrice: {
      findMany: async ({ where }: any = {}) =>
        state.prices.filter(
          (pr: any) =>
            (!where?.variantId || pr.variantId === where.variantId) &&
            (where?.isActive === undefined || pr.isActive === where.isActive)
        ),
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const pr of state.prices) {
          if (where?.variantId && pr.variantId !== where.variantId) continue;
          if (where?.isActive !== undefined && pr.isActive !== where.isActive) continue;
          Object.assign(pr, data);
          count += 1;
        }
        return { count };
      },
      create: async ({ data }: any) => {
        const pr = { id: crypto.randomUUID(), effectiveAt: new Date(), ...data };
        state.prices.push(pr);
        return pr;
      },
    },
    productOffer: {
      findMany: async ({ where }: any = {}) =>
        state.offers.filter((o: any) => {
          if (where?.storeId && o.storeId !== where.storeId) return false;
          if (where?.variantId?.in && !where.variantId.in.includes(o.variantId)) return false;
          if (where?.isActive !== undefined && o.isActive !== where.isActive) return false;
          if (where?.startsAt?.lte && new Date(o.startsAt) > new Date(where.startsAt.lte)) return false;
          if (where?.endsAt?.gte && new Date(o.endsAt) < new Date(where.endsAt.gte)) return false;
          return true;
        }),
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const o of state.offers) {
          if (where?.storeId && o.storeId !== where.storeId) continue;
          if (where?.variantId && o.variantId !== where.variantId) continue;
          if (where?.isActive !== undefined && o.isActive !== where.isActive) continue;
          Object.assign(o, data);
          count += 1;
        }
        return { count };
      },
      create: async ({ data }: any) => {
        const o = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        state.offers.push(o);
        return o;
      },
    },
    inventoryBalance: {
      findMany: async ({ where }: any = {}) =>
        state.balances
          .filter((b: any) => (!where?.storeId || b.storeId === where.storeId))
          .map((b: any) => ({
            ...b,
            variant: hydrateVariant(
              state.variants.find((v: any) => v.id === b.variantId),
              true
            ),
          })),
      count: async ({ where }: any = {}) =>
        state.balances.filter((b: any) => (!where?.storeId || b.storeId === where.storeId)).length,
    },
    auditLog: {
      create: async ({ data }: any) => {
        state.auditLogs.push(data);
        return data;
      },
    },
    $transaction: async (arg: any) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      return arg(client);
    },
  };

  return client;
}

describe('Products & Variants Price Sync + Active Offers + Realtime SSE Role Filtering', () => {
  let app: INestApplication;
  let prismaMock: ReturnType<typeof createProductsSyncInMemoryPrisma>;
  let realtimeService: RealtimeEventsService;
  let ownerToken: string;
  let cashierToken: string;
  let invManagerToken: string;
  let productId: string;
  let variantId: string;

  beforeAll(async () => {
    prismaMock = createProductsSyncInMemoryPrisma();
    const passHash = await argon2.hash('SyncTest@2026!', { type: argon2.argon2id });

    prismaMock.state.users.push(
      {
        id: 'u-own',
        storeId: prismaMock.storeId,
        email: 'owner@sync.test',
        passwordHash: passHash,
        fullName: 'Store Owner',
        fullNameAr: 'المالك',
        isActive: true,
      },
      {
        id: 'u-csh',
        storeId: prismaMock.storeId,
        email: 'cashier@sync.test',
        passwordHash: passHash,
        fullName: 'POS Cashier',
        fullNameAr: 'كاشير',
        isActive: true,
      },
      {
        id: 'u-inv',
        storeId: prismaMock.storeId,
        email: 'inv@sync.test',
        passwordHash: passHash,
        fullName: 'Inventory Manager',
        fullNameAr: 'مدير المخزون',
        isActive: true,
      }
    );
    prismaMock.state.userRoles.push(
      { userId: 'u-own', roleId: 'r-own' },
      { userId: 'u-csh', roleId: 'r-csh' },
      { userId: 'u-inv', roleId: 'r-inv' }
    );

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = modRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    realtimeService = app.get(RealtimeEventsService);

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'SyncTest@2026!' })
        .expect(200);
      return res.body.accessToken as string;
    };

    ownerToken = await login('owner@sync.test');
    cashierToken = await login('cashier@sync.test');
    invManagerToken = await login('inv@sync.test');
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. PATCH /v1/products/:id syncs Product, ProductVariant, AND ProductPrice.retailPrice and emits PRODUCT_UPDATED', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Pearl Watch',
        nameAr: 'ساعة لؤلؤ',
        sku: 'SYNC-WCH-01',
        barcode: '6225550001001',
        categoryId: prismaMock.categoryId,
        purchaseCost: 500,
        sellingPrice: 1000,
        minSellingPrice: 800,
        reorderPoint: 3,
      })
      .expect(201);

    productId = created.body.id;
    variantId = created.body.variants[0].id;

    // Update product price, name, cost, and reorderPoint
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Pearl Watch Edition II',
        nameAr: 'ساعة لؤلؤ الإصدار الثاني',
        purchaseCost: 600,
        sellingPrice: 1250,
        reorderPoint: 5,
      })
      .expect(200);

    expect(Number(updated.body.sellingPrice)).toBe(1250);
    expect(updated.body.variants[0].prices[0].retailPrice).toBe(1250);
    expect(Number(updated.body.variants[0].sellingPrice)).toBe(1250);
    expect(Number(updated.body.variants[0].purchaseCost)).toBe(600);
    expect(updated.body.variants[0].reorderPoint).toBe(5);
    expect(updated.body.variants[0].activeOffer).toBeNull();

    // Verify ALL read endpoints resolve the updated 1250 price (zero stale ProductPrice shadowing!)
    const [posRes, invRes, searchRes, detailRes] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/v1/pos/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/search?q=Pearl')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get(`/api/v1/products/${productId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200),
    ]);

    expect(posRes.body[0].sellingPrice).toBe(1250);
    expect(invRes.body.items[0].sellingPrice).toBe(1250);
    expect(invRes.body.items[0].originalPrice).toBe(1250);
    expect(searchRes.body.products[0].sellingPrice).toBe(1250);
    expect(Number(detailRes.body.sellingPrice)).toBe(1250);

    // Verify PRODUCT_UPDATED emitted
    const recent = realtimeService.getRecent(prismaMock.storeId, 10, 'u-own', ['OWNER']);
    const prodEv = recent.find((e) => e.type === 'PRODUCT_UPDATED' && e.reference === productId);
    expect(prodEv).toBeDefined();
    expect(prodEv?.amount).toBe(1250);
    expect(prodEv?.meta).toMatchObject({
      productId,
      name: 'Pearl Watch Edition II',
      nameAr: 'ساعة لؤلؤ الإصدار الثاني',
      sellingPrice: 1250,
    });

    // Lowering sellingPrice below existing minSellingPrice (800) without sending minSellingPrice auto-clamps cleanly
    const lowered = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sellingPrice: 700 })
      .expect(200);
    expect(Number(lowered.body.sellingPrice)).toBe(700);
    expect(Number(lowered.body.minSellingPrice)).toBe(700);
    expect(Number(lowered.body.variants[0].minSellingPrice)).toBe(700);

    // Explicit minSellingPrice > sellingPrice still rejected with 400
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sellingPrice: 700, minSellingPrice: 750 })
      .expect(400);
  });

  it('2. PATCH /v1/products/:id/variants/:variantId syncs ProductVariant, ProductPrice, single-variant Product, and emits PRODUCT_UPDATED', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}/variants/${variantId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sellingPrice: 950, reorderPoint: 7 })
      .expect(200);

    expect(Number(res.body.sellingPrice)).toBe(950);
    expect(Number(res.body.prices[0].retailPrice)).toBe(950);

    // Single-variant parent Product is synchronized too
    const parentProd = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(Number(parentProd.body.sellingPrice)).toBe(950);
    expect(parentProd.body.reorderPoint).toBe(7);

    // POS & Inventory resolve 950 immediately
    const posRes = await request(app.getHttpServer())
      .get('/api/v1/pos/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(posRes.body[0].sellingPrice).toBe(950);

    // PRODUCT_UPDATED event carries variantId
    const recent = realtimeService.getRecent(prismaMock.storeId, 5, 'u-own', ['OWNER']);
    expect(recent[0].type).toBe('PRODUCT_UPDATED');
    expect(recent[0].meta).toMatchObject({
      productId,
      variantId,
      sellingPrice: 950,
    });
  });

  it('3. GET /v1/products/:id and GET /v1/search include store-scoped activeOffer consistently', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/offers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        variantId,
        offerPrice: 800,
        durationHours: 24,
        title: 'Flash Promo',
      })
      .expect(201);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(detail.body.variants[0].activeOffer).toMatchObject({
      title: 'Flash Promo',
      originalPrice: 950,
      offerPrice: 800,
    });

    const search = await request(app.getHttpServer())
      .get('/api/v1/search?q=Pearl')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(search.body.products[0].originalPrice).toBe(950);
    expect(search.body.products[0].sellingPrice).toBe(800);
    expect(search.body.products[0].activeOffer).toMatchObject({
      title: 'Flash Promo',
      originalPrice: 950,
      offerPrice: 800,
    });
  });

  it('4. SSE & /v1/events/recent allow CASHIER & INVENTORY_MANAGER for operational events while blocking finance-only events', async () => {
    // Emit one finance-only event and one operational event on live SSE stream for CASHIER
    const cashierStreamPromise = firstValueFrom(
      realtimeService
        .getStoreSseStream(prismaMock.storeId, 'u-csh', ['CASHIER'])
        .pipe(take(2), toArray())
    );

    realtimeService.emit({
      storeId: prismaMock.storeId,
      type: 'EXPENSE_UPDATED',
      title: 'Expense Paid',
      titleAr: 'تم سداد مصروف',
      message: 'Rent 25000 EGP',
      messageAr: 'إيجار 25000 ج.م',
    });
    realtimeService.emit({
      storeId: prismaMock.storeId,
      type: 'SUPPLIER_PAYMENT',
      title: 'Supplier Paid',
      titleAr: 'تم سداد مورد',
      message: 'Supplier 10000 EGP',
      messageAr: 'مورد 10000 ج.م',
    });
    realtimeService.emit({
      storeId: prismaMock.storeId,
      type: 'PRODUCT_UPDATED',
      title: 'Price Changed',
      titleAr: 'تعديل سعر',
      message: 'Updated price',
      messageAr: 'تم تعديل السعر',
    });
    realtimeService.emit({
      storeId: prismaMock.storeId,
      type: 'OFFER_UPDATED',
      title: 'Offer Active',
      titleAr: 'عرض مفعل',
      message: 'Offer live',
      messageAr: 'العرض مفعل',
    });

    const cashierEvents = await cashierStreamPromise;
    expect(cashierEvents.map((e) => e.type)).toEqual(['PRODUCT_UPDATED', 'OFFER_UPDATED']);

    // HTTP GET /v1/events/recent allows CASHIER & INVENTORY_MANAGER and hides finance events
    const [cashierRecent, invRecent, ownerRecent] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/v1/events/recent')
        .set('Authorization', `Bearer ${cashierToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/events/recent')
        .set('Authorization', `Bearer ${invManagerToken}`)
        .expect(200),
      request(app.getHttpServer())
        .get('/api/v1/events/recent')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200),
    ]);

    const cashierTypes = cashierRecent.body.items.map((e: any) => e.type);
    expect(cashierTypes).toContain('PRODUCT_UPDATED');
    expect(cashierTypes).toContain('OFFER_UPDATED');
    expect(cashierTypes).not.toContain('EXPENSE_UPDATED');
    expect(cashierTypes).not.toContain('SUPPLIER_PAYMENT');

    const invTypes = invRecent.body.items.map((e: any) => e.type);
    expect(invTypes).toContain('PRODUCT_UPDATED');
    expect(invTypes).not.toContain('EXPENSE_UPDATED');
    expect(invTypes).not.toContain('SUPPLIER_PAYMENT');

    const ownerTypes = ownerRecent.body.items.map((e: any) => e.type);
    expect(ownerTypes).toContain('EXPENSE_UPDATED');
    expect(ownerTypes).toContain('SUPPLIER_PAYMENT');
    expect(ownerTypes).toContain('PRODUCT_UPDATED');
  });

  it('5. Supports transient CHAT_TYPING SSE (not stored in recent history) and rejects deactivated categories on create/update', async () => {
    // Transient CHAT_TYPING delivers over live SSE stream for CASHIER & respects DM recipientId without polluting getRecent
    const typingStreamPromise = firstValueFrom(
      realtimeService
        .getStoreSseStream(prismaMock.storeId, 'u-csh', ['CASHIER'])
        .pipe(take(1))
    );

    realtimeService.emitTransient({
      storeId: prismaMock.storeId,
      type: 'CHAT_TYPING',
      title: 'Typing',
      titleAr: 'يكتب',
      message: 'Owner is typing',
      messageAr: 'المالك يكتب',
      meta: { senderId: 'u-own', recipientId: 'u-csh' },
    });

    const typingEv = await typingStreamPromise;
    expect(typingEv.type).toBe('CHAT_TYPING');

    const recentAfterTyping = realtimeService.getRecent(prismaMock.storeId, 30, 'u-csh', ['CASHIER']);
    expect(recentAfterTyping.some((e) => e.type === 'CHAT_TYPING')).toBe(false);

    // Deactivated category rejected on both POST /v1/products and PATCH /v1/products/:id
    const inactiveCatId = '33333333-3333-4333-8333-333333333333';
    prismaMock.state.categories.push({
      id: inactiveCatId,
      code: 'ARCHIVED_CAT',
      name: 'Archived Cat',
      nameAr: 'فئة معطلة',
      isActive: false,
    });

    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Blocked Cat Product',
        nameAr: 'منتج فئة معطلة',
        sku: 'SYNC-INACT-01',
        barcode: '6225550009991',
        categoryId: inactiveCatId,
        purchaseCost: 100,
        sellingPrice: 200,
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/products/${productId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ categoryId: inactiveCatId })
      .expect(400);
  });
});
