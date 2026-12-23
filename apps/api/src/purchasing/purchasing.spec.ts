import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

function createProcurementPrismaMock() {
  const storeId = '11111111-1111-4111-8111-111111111111';
  const users: any[] = [];
  const roles = [
    { id: 'r-sa', code: 'SUPER_ADMIN', name: 'Super Admin', nameAr: 'مدير النظام' },
    { id: 'r-own', code: 'OWNER', name: 'Owner', nameAr: 'المالك' },
    { id: 'r-mgr', code: 'STORE_MANAGER', name: 'Store Manager', nameAr: 'مدير المتجر' },
    { id: 'r-csh', code: 'CASHIER', name: 'Cashier', nameAr: 'أمين صندوق' },
  ];
  const rolePermissions: Record<string, string[]> = {
    'r-own': ['suppliers.view', 'suppliers.create', 'suppliers.edit'],
    'r-mgr': ['suppliers.view', 'suppliers.create', 'suppliers.edit'],
  };
  const userRoles: any[] = [];
  const refreshTokens: any[] = [];
  const categories: any[] = [{ id: crypto.randomUUID(), code: 'WATCHES', name: 'Watches', nameAr: 'ساعات', isActive: true }];
  const products: any[] = [];
  const variants: any[] = [];
  const barcodes: any[] = [];
  const balances: any[] = [];
  const movements: any[] = [];
  const suppliers: any[] = [];
  const purchaseOrders: any[] = [];
  const purchaseOrderItems: any[] = [];
  const goodsReceipts: any[] = [];
  const goodsReceiptItems: any[] = [];
  const purchaseInvoices: any[] = [];
  const supplierPayments: any[] = [];
  const purchaseReturns: any[] = [];
  const purchaseReturnItems: any[] = [];
  const cashShifts: any[] = [
    {
      id: '33333333-3333-4333-8333-333333333331',
      storeId,
      status: 'OPEN',
      openingCash: 10000,
      openedAt: new Date(),
    },
  ];
  const cashMovements: any[] = [
    {
      id: 'cm-open-1',
      cashShiftId: '33333333-3333-4333-8333-333333333331',
      type: 'OPENING_FLOAT',
      amount: 10000,
      createdAt: new Date(),
    },
  ];
  const financialMovements: any[] = [];
  const auditLogs: any[] = [];

  const hydratePO = (po: any) => ({
    ...po,
    supplier: suppliers.find((s) => s.id === po.supplierId),
    items: purchaseOrderItems
      .filter((i) => i.purchaseOrderId === po.id)
      .map((i) => ({ ...i, variant: variants.find((v) => v.id === i.variantId) })),
    goodsReceipts: goodsReceipts.filter((g) => g.purchaseOrderId === po.id),
    purchaseInvoices: purchaseInvoices.filter((pi) => pi.purchaseOrderId === po.id),
  });

  const db: any = {
    storeId,
    balances,
    movements,
    supplierPayments,
    cashShifts,
    cashMovements,
    financialMovements,
    auditLogs,
    user: {
      findUnique: async ({ where, include }: any) => {
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
        if (!u) return null;
        if (!include?.roles) return { ...u };
        return {
          ...u,
          roles: userRoles
            .filter((ur) => ur.userId === u.id)
            .map((ur) => ({
              role: {
                ...roles.find((r) => r.id === ur.roleId),
                permissions: (rolePermissions[ur.roleId] ?? []).map((code) => ({
                  permission: { code },
                })),
              },
            })),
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
      findMany: async () =>
        categories.map((c) => ({
          ...c,
          _count: { products: products.filter((p) => p.categoryId === c.id && !p.isArchived).length },
        })),
      findUnique: async ({ where }: any) => categories.find((c) => c.id === where.id) || null,
    },
    product: {
      create: async ({ data }: any) => {
        const { variants: vNested, ...prodFields } = data;
        const p = { id: crypto.randomUUID(), isArchived: false, isActive: true, ...prodFields };
        products.push(p);
        if (vNested?.create) {
          for (const vd of vNested.create) {
            const v = { id: crypto.randomUUID(), productId: p.id, ...vd };
            variants.push(v);
            if (vd.barcodes?.create) {
              for (const b of vd.barcodes.create) barcodes.push({ id: crypto.randomUUID(), variantId: v.id, ...b });
            }
            if (vd.inventoryBalances?.create) {
              for (const bal of vd.inventoryBalances.create) {
                balances.push({ id: crypto.randomUUID(), variantId: v.id, ...bal, updatedAt: new Date() });
              }
            }
          }
        }
        return { ...p, variants: variants.filter((v) => v.productId === p.id) };
      },
    },
    productVariant: {
      findUnique: async ({ where }: any) => variants.find((v) => v.sku === where.sku) || null,
    },
    barcode: {
      findUnique: async ({ where }: any) => barcodes.find((b) => b.code === where.code) || null,
    },
    inventoryBalance: {
      findUnique: async ({ where }: any) => {
        const k = where.storeId_variantId;
        return balances.find((b) => b.storeId === k.storeId && b.variantId === k.variantId) || null;
      },
      create: async ({ data }: any) => {
        const b = { id: crypto.randomUUID(), reservedQty: 0, damagedQty: 0, quarantinedQty: 0, ...data, updatedAt: new Date() };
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
      create: async ({ data }: any) => {
        const m = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        movements.push(m);
        return m;
      },
    },
    supplier: {
      findMany: async () => suppliers.map((s) => ({ ...s, _count: { purchaseOrders: 0, purchaseInvoices: 0 } })),
      count: async () => suppliers.length,
      findUnique: async ({ where }: any) => {
        const s = suppliers.find((x) => x.id === where.id);
        if (!s) return null;
        return {
          ...s,
          _count: {
            purchaseOrders: purchaseOrders.filter((p) => p.supplierId === s.id).length,
            purchaseInvoices: purchaseInvoices.filter((i) => i.supplierId === s.id).length,
            payments: supplierPayments.filter((p) => p.supplierId === s.id).length,
            purchaseReturns: purchaseReturns.filter((r) => r.supplierId === s.id).length,
          },
        };
      },
      create: async ({ data }: any) => {
        const s = { id: crypto.randomUUID(), isActive: true, isArchived: false, ...data, createdAt: new Date(), updatedAt: new Date() };
        suppliers.push(s);
        return s;
      },
      update: async ({ where, data }: any) => {
        const s = suppliers.find((x) => x.id === where.id);
        Object.assign(s, data, { updatedAt: new Date() });
        return s;
      },
      delete: async ({ where }: any) => {
        const idx = suppliers.findIndex((x) => x.id === where.id);
        if (idx === -1) throw new Error('Not found');
        return suppliers.splice(idx, 1)[0];
      },
    },
    purchaseOrder: {
      findMany: async ({ where }: any = {}) =>
        purchaseOrders
          .filter((po) => !where?.supplierId || po.supplierId === where.supplierId)
          .map(hydratePO),
      count: async () => purchaseOrders.length,
      findFirst: async ({ where }: any) => {
        const po = purchaseOrders.find((x) => x.id === where.id && x.storeId === where.storeId);
        return po ? hydratePO(po) : null;
      },
      findUnique: async ({ where }: any) => {
        const po = purchaseOrders.find((x) => x.id === where.id);
        return po ? hydratePO(po) : null;
      },
      create: async ({ data }: any) => {
        const { items, ...fields } = data;
        const po = { id: crypto.randomUUID(), ...fields, createdAt: new Date(), updatedAt: new Date() };
        purchaseOrders.push(po);
        for (const it of items.create) {
          purchaseOrderItems.push({ id: crypto.randomUUID(), purchaseOrderId: po.id, receivedQty: 0, ...it });
        }
        return hydratePO(po);
      },
      update: async ({ where, data }: any) => {
        const po = purchaseOrders.find((x) => x.id === where.id);
        const { items, ...fields } = data;
        Object.assign(po, fields, { updatedAt: new Date() });
        if (items?.create) {
          for (const it of items.create) {
            purchaseOrderItems.push({ id: crypto.randomUUID(), purchaseOrderId: po.id, receivedQty: 0, ...it });
          }
        }
        return hydratePO(po);
      },
      delete: async ({ where }: any) => {
        const idx = purchaseOrders.findIndex((x) => x.id === where.id);
        if (idx === -1) throw new Error('Not found');
        const [removed] = purchaseOrders.splice(idx, 1);
        for (let j = purchaseOrderItems.length - 1; j >= 0; j--) {
          if (purchaseOrderItems[j].purchaseOrderId === removed.id) purchaseOrderItems.splice(j, 1);
        }
        return removed;
      },
      deleteMany: async ({ where }: any) => {
        for (let i = purchaseOrders.length - 1; i >= 0; i--) {
          if (!where?.supplierId || purchaseOrders[i].supplierId === where.supplierId) {
            const poId = purchaseOrders[i].id;
            purchaseOrders.splice(i, 1);
            for (let j = purchaseOrderItems.length - 1; j >= 0; j--) {
              if (purchaseOrderItems[j].purchaseOrderId === poId) purchaseOrderItems.splice(j, 1);
            }
          }
        }
      },
    },
    purchaseOrderItem: {
      findMany: async ({ where }: any) =>
        purchaseOrderItems.filter((i) => i.purchaseOrderId === where.purchaseOrderId),
      deleteMany: async ({ where }: any) => {
        for (let i = purchaseOrderItems.length - 1; i >= 0; i--) {
          if (purchaseOrderItems[i].purchaseOrderId === where.purchaseOrderId) {
            purchaseOrderItems.splice(i, 1);
          }
        }
      },
      update: async ({ where, data }: any) => {
        const it = purchaseOrderItems.find((i) => i.id === where.id);
        Object.assign(it, data);
        return it;
      },
    },
    goodsReceipt: {
      findMany: async () => goodsReceipts,
      create: async ({ data }: any) => {
        const { items, ...fields } = data;
        const gr = { id: crypto.randomUUID(), ...fields, receivedAt: new Date(), createdAt: new Date() };
        goodsReceipts.push(gr);
        const createdItems = [];
        for (const it of items.create) {
          const item = { id: crypto.randomUUID(), goodsReceiptId: gr.id, ...it };
          goodsReceiptItems.push(item);
          createdItems.push(item);
        }
        return { ...gr, items: createdItems };
      },
      deleteMany: async ({ where }: any) => {
        const poIds: string[] | undefined = where?.purchaseOrderId?.in;
        for (let i = goodsReceipts.length - 1; i >= 0; i--) {
          if (!poIds || poIds.includes(goodsReceipts[i].purchaseOrderId)) {
            const grId = goodsReceipts[i].id;
            goodsReceipts.splice(i, 1);
            for (let j = goodsReceiptItems.length - 1; j >= 0; j--) {
              if (goodsReceiptItems[j].goodsReceiptId === grId) goodsReceiptItems.splice(j, 1);
            }
          }
        }
      },
    },
    purchaseInvoice: {
      findMany: async ({ where }: any = {}) =>
        purchaseInvoices.filter(
          (i) =>
            (!where?.supplierId || i.supplierId === where.supplierId) &&
            (!where?.purchaseOrderId || i.purchaseOrderId === where.purchaseOrderId)
        ),
      findUnique: async ({ where }: any) => {
        const k = where.supplierId_invoiceNumber;
        return purchaseInvoices.find((i) => i.supplierId === k.supplierId && i.invoiceNumber === k.invoiceNumber) || null;
      },
      findFirst: async ({ where }: any) =>
        purchaseInvoices.find(
          (i) =>
            i.id === where.id &&
            (!where.supplierId || i.supplierId === where.supplierId) &&
            (!where.storeId || i.storeId === where.storeId)
        ) || null,
      create: async ({ data }: any) => {
        const inv = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        purchaseInvoices.push(inv);
        return inv;
      },
      update: async ({ where, data }: any) => {
        const inv = purchaseInvoices.find((i) => i.id === where.id);
        Object.assign(inv, data);
        return inv;
      },
      delete: async ({ where }: any) => {
        const idx = purchaseInvoices.findIndex((i) => i.id === where.id);
        if (idx === -1) throw new Error('Not found');
        return purchaseInvoices.splice(idx, 1)[0];
      },
      deleteMany: async ({ where }: any) => {
        const ids: string[] | undefined = where?.id?.in;
        for (let i = purchaseInvoices.length - 1; i >= 0; i--) {
          if (
            (!where?.supplierId || purchaseInvoices[i].supplierId === where.supplierId) &&
            (!ids || ids.includes(purchaseInvoices[i].id))
          ) {
            purchaseInvoices.splice(i, 1);
          }
        }
      },
    },
    supplierPayment: {
      findMany: async ({ where }: any) =>
        supplierPayments.filter(
          (p) =>
            (!where?.supplierId || p.supplierId === where.supplierId) &&
            (!where?.storeId || p.storeId === where.storeId) &&
            (!where?.purchaseInvoiceId ||
              (typeof where.purchaseInvoiceId === 'string'
                ? p.purchaseInvoiceId === where.purchaseInvoiceId
                : where.purchaseInvoiceId?.in?.includes(p.purchaseInvoiceId)))
        ),
      findFirst: async ({ where }: any) =>
        supplierPayments.find(
          (p) =>
            (!where?.id || p.id === where.id) &&
            (!where?.storeId || p.storeId === where.storeId)
        ) || null,
      findUnique: async ({ where }: any) =>
        supplierPayments.find((p) => p.idempotencyKey === where.idempotencyKey) || null,
      create: async ({ data }: any) => {
        const p = { id: crypto.randomUUID(), paidAt: new Date(), ...data, createdAt: new Date() };
        supplierPayments.push(p);
        return p;
      },
      update: async ({ where, data }: any) => {
        const p = supplierPayments.find((x) => x.id === where.id);
        Object.assign(p, data, { updatedAt: new Date() });
        return p;
      },
      deleteMany: async ({ where }: any) => {
        const ids: string[] | undefined = where?.id?.in;
        for (let i = supplierPayments.length - 1; i >= 0; i--) {
          if (
            (!where?.supplierId || supplierPayments[i].supplierId === where.supplierId) &&
            (!ids || ids.includes(supplierPayments[i].id))
          ) {
            supplierPayments.splice(i, 1);
          }
        }
      },
    },
    payment: {
      findMany: async () => [],
    },
    cashShift: {
      findFirst: async ({ where }: any) =>
        cashShifts.find(
          (sh) =>
            (!where?.id || sh.id === where.id) &&
            (!where?.storeId || sh.storeId === where.storeId) &&
            (!where?.status || sh.status === where.status)
        ) || null,
      findMany: async ({ where }: any) =>
        cashShifts
          .filter((sh) => !where?.storeId || sh.storeId === where.storeId)
          .map((sh) => ({
            ...sh,
            movements: cashMovements.filter((m) => m.cashShiftId === sh.id),
          })),
    },
    purchaseReturn: {
      findMany: async ({ where }: any) =>
        purchaseReturns
          .filter(
            (r) =>
              (!where?.supplierId || r.supplierId === where.supplierId) &&
              (!where?.purchaseOrderId || r.purchaseOrderId === where.purchaseOrderId) &&
              (!where?.purchaseInvoiceId ||
                (typeof where.purchaseInvoiceId === 'string'
                  ? r.purchaseInvoiceId === where.purchaseInvoiceId
                  : where.purchaseInvoiceId?.in?.includes(r.purchaseInvoiceId)))
          )
          .map((r) => ({ ...r, items: purchaseReturnItems.filter((i) => i.purchaseReturnId === r.id) })),
      create: async ({ data }: any) => {
        const { items, ...fields } = data;
        const pr = { id: crypto.randomUUID(), ...fields, createdAt: new Date() };
        purchaseReturns.push(pr);
        const createdItems = [];
        for (const it of items.create) {
          const item = { id: crypto.randomUUID(), purchaseReturnId: pr.id, ...it };
          purchaseReturnItems.push(item);
          createdItems.push(item);
        }
        return { ...pr, items: createdItems };
      },
      deleteMany: async ({ where }: any) => {
        for (let i = purchaseReturns.length - 1; i >= 0; i--) {
          if (!where?.supplierId || purchaseReturns[i].supplierId === where.supplierId) {
            const prId = purchaseReturns[i].id;
            purchaseReturns.splice(i, 1);
            for (let j = purchaseReturnItems.length - 1; j >= 0; j--) {
              if (purchaseReturnItems[j].purchaseReturnId === prId) purchaseReturnItems.splice(j, 1);
            }
          }
        }
      },
    },
    cashMovement: {
      create: async ({ data }: any) => {
        const cm = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        cashMovements.push(cm);
        return cm;
      },
      update: async ({ where, data }: any) => {
        const cm = cashMovements.find((x) => x.id === where.id);
        if (cm) Object.assign(cm, data);
        return cm;
      },
      delete: async ({ where }: any) => {
        const idx = cashMovements.findIndex((x) => x.id === where.id);
        if (idx !== -1) return cashMovements.splice(idx, 1)[0];
        return null;
      },
      deleteMany: async ({ where }: any) => {
        const orList: any[] = where?.OR ?? [];
        for (let i = cashMovements.length - 1; i >= 0; i--) {
          const cm = cashMovements[i];
          const matches = orList.some(
            (cond) =>
              (cond.referenceId?.in && cond.referenceId.in.includes(cm.referenceId)) ||
              (cond.id?.in && cond.id.in.includes(cm.id))
          );
          if (matches) cashMovements.splice(i, 1);
        }
      },
    },
    financialMovement: {
      findMany: async ({ where }: any) =>
        financialMovements.filter(
          (fm) =>
            (!where?.storeId || fm.storeId === where.storeId) &&
            (!where?.sourceType || fm.sourceType === where.sourceType) &&
            (!where?.sourceId?.in || where.sourceId.in.includes(fm.sourceId))
        ),
      findFirst: async ({ where }: any) =>
        financialMovements.find(
          (fm) =>
            (!where?.storeId || fm.storeId === where.storeId) &&
            (!where?.referenceKey || fm.referenceKey === where.referenceKey)
        ) || null,
      create: async ({ data }: any) => {
        const fm = { id: crypto.randomUUID(), occurredAt: new Date(), ...data, createdAt: new Date() };
        financialMovements.push(fm);
        return fm;
      },
      update: async ({ where, data }: any) => {
        const fm = financialMovements.find((x) => x.id === where.id);
        if (fm) Object.assign(fm, data);
        return fm;
      },
      deleteMany: async ({ where }: any) => {
        for (let i = financialMovements.length - 1; i >= 0; i--) {
          const fm = financialMovements[i];
          if (
            (!where?.sourceType || fm.sourceType === where.sourceType) &&
            (!where?.sourceId?.in || where.sourceId.in.includes(fm.sourceId))
          ) {
            financialMovements.splice(i, 1);
          }
        }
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

describe('Phase E: Supplier & Procurement Acceptance Scenario', () => {
  let app: INestApplication;
  let prismaMock: ReturnType<typeof createProcurementPrismaMock>;
  let adminToken: string;
  let ownerToken: string;
  let managerToken: string;
  let cashierToken: string;
  let variantId: string;
  let supplierId: string;
  let poId: string;
  let poItemId: string;
  let invoiceId: string;

  beforeAll(async () => {
    prismaMock = createProcurementPrismaMock();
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
    await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'owner@tala.luxury',
        passwordHash: adminHash,
        fullName: 'Owner',
        fullNameAr: 'المالك',
        roles: { create: [{ roleId: 'r-own' }] },
      },
    });
    await prismaMock.user.create({
      data: {
        storeId: prismaMock.storeId,
        email: 'manager@tala.luxury',
        passwordHash: adminHash,
        fullName: 'Store Manager',
        fullNameAr: 'مدير المتجر',
        roles: { create: [{ roleId: 'r-mgr' }] },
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

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@tala.luxury', password: 'Admin@2026!' })
      .expect(200);
    adminToken = adminLogin.body.accessToken;

    const ownerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@tala.luxury', password: 'Admin@2026!' })
      .expect(200);
    ownerToken = ownerLogin.body.accessToken;

    const managerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'manager@tala.luxury', password: 'Admin@2026!' })
      .expect(200);
    managerToken = managerLogin.body.accessToken;

    const cashierLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'cashier@tala.luxury', password: 'Cashier@2026!' })
      .expect(200);
    cashierToken = cashierLogin.body.accessToken;

    const catsRes = await request(app.getHttpServer())
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const prod = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Aurelia Chrono',
        nameAr: 'ساعة أوريليا',
        sku: 'AUR-100',
        barcode: '6221000099001',
        categoryId: catsRes.body[0].id,
        purchaseCost: 1000,
        sellingPrice: 1800,
      });
    // Ensure product created cleanly using known categoryId
    if (prod.status !== 201) {
      throw new Error('Failed to create seed product');
    }
    variantId = prod.body.variants[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Create supplier', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Maison Aurelia Genève',
        nameAr: 'دار أوريليا جنيف',
        origin: 'Switzerland',
        phone: '+41 22 000 0000',
      })
      .expect(201);
    supplierId = res.body.id;
  });

  it('2 & 3. Create PO for 100 watches, edit while draft, and submit for approval', async () => {
    const po = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        items: [{ variantId, orderedQty: 100, unitCost: 1000 }],
      })
      .expect(201);
    poId = po.body.id;
    poItemId = po.body.items[0].id;
    expect(po.body.status).toBe('DRAFT');

    // Edit allowed while DRAFT
    await request(app.getHttpServer())
      .patch(`/api/v1/purchases/${poId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Urgent Swiss shipment' })
      .expect(200);

    const sub = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/submit`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(sub.body.status).toBe('PENDING_APPROVAL');
  });

  it('4. Enforce approval permissions & lock approved PO from direct edits', async () => {
    // Unauthorized cashier cannot approve (403)
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/approve`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(appRes.body.status).toBe('APPROVED');

    // Approved PO cannot be edited directly
    await request(app.getHttpServer())
      .patch(`/api/v1/purchases/${poId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Silent tamper' })
      .expect(400);
  });

  it('5 & 6. Partial receiving of 60 units increases inventory to 60 and PO to PARTIALLY_RECEIVED', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        purchaseOrderId: poId,
        items: [{ purchaseOrderItemId: poItemId, acceptedQty: 60 }],
      })
      .expect(201);

    expect(prismaMock.balances[0].quantity).toBe(60);
    const po = await request(app.getHttpServer())
      .get(`/api/v1/purchases/${poId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(po.body.status).toBe('PARTIALLY_RECEIVED');
  });

  it('7. Register supplier invoice (100,000 EGP) and prevent duplicate invoice number (409)', async () => {
    const inv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        purchaseOrderId: poId,
        invoiceNumber: 'SUP-INV-2026-001',
        subtotal: 100000,
      })
      .expect(201);
    invoiceId = inv.body.id;

    // Duplicate invoice rejected
    await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        invoiceNumber: 'SUP-INV-2026-001',
        subtotal: 100000,
      })
      .expect(409);
  });

  it('8. Pay 50% (50,000 EGP) and prevent duplicate payment idempotencyKey', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        purchaseInvoiceId: invoiceId,
        amount: 50000,
        method: 'BANK_TRANSFER',
        idempotencyKey: 'pay-50pct-1',
      })
      .expect(201);

    // Duplicate payment rejected
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        purchaseInvoiceId: invoiceId,
        amount: 50000,
        method: 'BANK_TRANSFER',
        idempotencyKey: 'pay-50pct-1',
      })
      .expect(409);
  });

  it('9, 10 & 11. Receive remaining 40 units (plus 4,000 EGP freight), prevent over-receiving, verify inventory=100 & MWAC=1040', async () => {
    // Attempt over-receiving (45 > 40 remaining) -> 400
    await request(app.getHttpServer())
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        purchaseOrderId: poId,
        items: [{ purchaseOrderItemId: poItemId, acceptedQty: 45 }],
      })
      .expect(400);

    // Receive exact remaining 40 units with 4,000 EGP freight (landed cost = 1100/unit)
    // MWAC = (60 * 1000 + 40 * 1100) / 100 = 104,000 / 100 = 1040 EGP
    await request(app.getHttpServer())
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        purchaseOrderId: poId,
        freightCost: 4000,
        items: [{ purchaseOrderItemId: poItemId, acceptedQty: 40 }],
      })
      .expect(201);

    expect(prismaMock.balances[0].quantity).toBe(100);
    expect(Number(prismaMock.balances[0].averageCost)).toBe(1040);

    const po = await request(app.getHttpServer())
      .get(`/api/v1/purchases/${poId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(po.body.status).toBe('FULLY_RECEIVED');
  });

  it('12 & 13. Return 5 units to supplier -> inventory drops to 95 and supplier credit decreases by 5,000 EGP', async () => {
    const ret = await request(app.getHttpServer())
      .post('/api/v1/purchase-returns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        purchaseInvoiceId: invoiceId,
        purchaseOrderId: poId,
        reason: '5 watches had bezel defect',
        items: [{ variantId, quantity: 5, condition: 'RESALABLE' }],
      })
      .expect(201);

    expect(prismaMock.balances[0].quantity).toBe(95);
    expect(Number(ret.body.totalCredit)).toBe(5000);
  });

  it('14 & 15. Generate supplier statement and verify outstanding balance reconciles (100,000 - 50,000 - 5,000 = 45,000 EGP)', async () => {
    const st = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supplierId}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(st.body.summary.totalInvoiced).toBe(100000);
    expect(st.body.summary.totalPaid).toBe(50000);
    expect(st.body.summary.totalReturned).toBe(5000);
    expect(st.body.summary.outstandingBalance).toBe(45000);
    expect(st.body.summary.reconciled).toBe(true);
  });

  it('16. TALA-PUR-001: CASH & CREDIT Purchase Orders, Cash Treasury / Bank deduction without silent skips, and no duplicate payments/movements', async () => {
    // Baseline cash & bank balances (opening cash 10,000; earlier 50,000 bank supplier payment -> bank -50,000)
    const balBefore = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const startCash = balBefore.body.physicalCashBalance;
    const startBank = balBefore.body.bankBalance;
    const stockBefore = prismaMock.balances[0].quantity;
    const movesBefore = prismaMock.movements.length;

    // Fresh supplier for isolated balance & statement verification
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Atelier Silk Co', nameAr: 'شركة حرير أتيليه' })
      .expect(201);
    const freshSupId = supRes.body.id;

    // A. Create CASH PO (paymentSource: CASH), retain paymentType across DRAFT edit, verify stock unchanged
    const cashPo = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        paymentType: 'CASH',
        paymentSource: 'CASH',
        items: [{ variantId, orderedQty: 10, unitCost: 200 }],
      })
      .expect(201);
    expect(cashPo.body.paymentType).toBe('CASH');
    expect(cashPo.body.paymentSource).toBe('CASH');
    expect(prismaMock.balances[0].quantity).toBe(stockBefore);

    const editedCashPo = await request(app.getHttpServer())
      .patch(`/api/v1/purchases/${cashPo.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Retain CASH type on edit' })
      .expect(200);
    expect(editedCashPo.body.paymentType).toBe('CASH');
    expect(editedCashPo.body.paymentSource).toBe('CASH');

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${cashPo.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(prismaMock.balances[0].quantity).toBe(stockBefore);

    // Register Cash Purchase Invoice with immediate payment confirmation from Cash Treasury (open shift)
    const cashInv1 = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        purchaseOrderId: cashPo.body.id,
        invoiceNumber: 'CASH-INV-001',
        subtotal: 2000,
        confirmPayment: true,
        paymentSource: 'CASH',
        idempotencyKey: 'cash-inv-idem-1',
      })
      .expect(201);
    expect(cashInv1.body.paymentStatus).toBe('PAID');
    expect(cashInv1.body.outstandingAmount).toBe(0);

    // Retry with same idempotencyKey -> 409 (no duplicate payment or duplicate invoice)
    await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        purchaseOrderId: cashPo.body.id,
        invoiceNumber: 'CASH-INV-001-RETRY',
        subtotal: 2000,
        confirmPayment: true,
        paymentSource: 'CASH',
        idempotencyKey: 'cash-inv-idem-1',
      })
      .expect(409);

    // Paying an already PAID invoice again is rejected -> 400
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        purchaseInvoiceId: cashInv1.body.id,
        amount: 100,
        method: 'CASH',
        idempotencyKey: 'cash-inv-double-pay',
      })
      .expect(400);

    const balAfterTreasuryOpen = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balAfterTreasuryOpen.body.physicalCashBalance).toBe(startCash - 2000);
    expect(balAfterTreasuryOpen.body.bankBalance).toBe(startBank);

    // B. Simulate closed CashShift -> Cash Treasury payment MUST STILL deduct physicalCashBalance (never silently skipped!)
    prismaMock.cashShifts[0].status = 'CLOSED';
    const cashPoNoShift = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        paymentType: 'CASH',
        paymentSource: 'CASH',
        items: [{ variantId, orderedQty: 5, unitCost: 200 }],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${cashPoNoShift.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        purchaseOrderId: cashPoNoShift.body.id,
        invoiceNumber: 'CASH-INV-NOSHIFT',
        subtotal: 1000,
        confirmPayment: true,
        paymentSource: 'CASH',
        idempotencyKey: 'cash-inv-idem-noshift',
      })
      .expect(201);

    const balAfterTreasuryClosedShift = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balAfterTreasuryClosedShift.body.physicalCashBalance).toBe(startCash - 3000);
    prismaMock.cashShifts[0].status = 'OPEN';

    // C. Cash Purchase paid from BANK
    const cashPoBank = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        paymentType: 'CASH',
        paymentSource: 'BANK',
        items: [{ variantId, orderedQty: 5, unitCost: 300 }],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${cashPoBank.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const bankInv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        purchaseOrderId: cashPoBank.body.id,
        invoiceNumber: 'CASH-INV-BANK',
        subtotal: 1500,
        confirmPayment: true,
        paymentSource: 'BANK',
        idempotencyKey: 'cash-inv-idem-bank',
      })
      .expect(201);
    expect(bankInv.body.paymentStatus).toBe('PAID');

    const balAfterBank = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balAfterBank.body.bankBalance).toBe(startBank - 1500);
    expect(balAfterBank.body.physicalCashBalance).toBe(startCash - 3000);

    // D. CREDIT PO: increases supplier balance on invoice, reflects in statement, paid later
    const creditPo = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        paymentType: 'CREDIT',
        items: [{ variantId, orderedQty: 10, unitCost: 400 }],
      })
      .expect(201);
    expect(creditPo.body.paymentType).toBe('CREDIT');

    const editedCreditPo = await request(app.getHttpServer())
      .patch(`/api/v1/purchases/${creditPo.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Credit terms 30d' })
      .expect(200);
    expect(editedCreditPo.body.paymentType).toBe('CREDIT');

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${creditPo.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const creditInv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        purchaseOrderId: creditPo.body.id,
        invoiceNumber: 'CREDIT-INV-001',
        subtotal: 4000,
      })
      .expect(201);
    expect(creditInv.body.paymentStatus).toBe('UNPAID');
    expect(creditInv.body.outstandingAmount).toBe(4000);

    const supMid = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${freshSupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Number(supMid.body.balance)).toBe(4000);

    const stCredit = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${freshSupId}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(stCredit.body.summary.outstandingBalance).toBe(4000);
    expect(stCredit.body.lines.some((l: any) => l.reference === 'CREDIT-INV-001' && l.credit === 4000)).toBe(true);

    // Later supplier payment reduces supplier balance
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: freshSupId,
        purchaseInvoiceId: creditInv.body.id,
        amount: 1500,
        method: 'BANK_TRANSFER',
        idempotencyKey: 'credit-later-pay-1',
      })
      .expect(201);

    const stAfterLaterPay = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${freshSupId}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(stAfterLaterPay.body.summary.outstandingBalance).toBe(2500);
    expect(stAfterLaterPay.body.summary.reconciled).toBe(true);

    // E. Inventory increases ONLY on partial/full Goods Receipt (still unchanged until GRN)
    expect(prismaMock.balances[0].quantity).toBe(stockBefore);
    expect(prismaMock.movements.length).toBe(movesBefore);

    const creditPoItemId = creditPo.body.items[0].id;
    await request(app.getHttpServer())
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        purchaseOrderId: creditPo.body.id,
        items: [{ purchaseOrderItemId: creditPoItemId, acceptedQty: 4 }],
      })
      .expect(201);
    expect(prismaMock.balances[0].quantity).toBe(stockBefore + 4);
    expect(prismaMock.movements.length).toBe(movesBefore + 1);

    const poPartial = await request(app.getHttpServer())
      .get(`/api/v1/purchases/${creditPo.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(poPartial.body.status).toBe('PARTIALLY_RECEIVED');
  });

  it('17. CASH PURCHASE RULE: rejects missing confirmation, missing payment source, or failed payment without leaving UNPAID or PAID invoice', async () => {
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Strict Cash Supplier', nameAr: 'مورد نقدي صارم' })
      .expect(201);
    const strictSupId = sup.body.id;

    // Create CASH PO without pre-set paymentSource
    const cashPo = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: strictSupId,
        paymentType: 'CASH',
        items: [{ variantId, orderedQty: 3, unitCost: 500 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${cashPo.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // 1. Missing payment confirmation (confirmPayment omitted / false) -> 400 rejected
    await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: strictSupId,
        purchaseOrderId: cashPo.body.id,
        invoiceNumber: 'CASH-STRICT-NO-CONFIRM',
        subtotal: 1500,
      })
      .expect(400);

    // 2. Payment confirmed, but missing paymentSource -> 400 rejected
    await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: strictSupId,
        purchaseOrderId: cashPo.body.id,
        invoiceNumber: 'CASH-STRICT-NO-SOURCE',
        subtotal: 1500,
        confirmPayment: true,
      })
      .expect(400);

    // 3. Payment failure (invalid cashShiftId) -> 400 rejected, no invoice created
    await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: strictSupId,
        purchaseOrderId: cashPo.body.id,
        invoiceNumber: 'CASH-STRICT-BAD-SHIFT',
        subtotal: 1500,
        confirmPayment: true,
        paymentSource: 'CASH',
        cashShiftId: '99999999-9999-4999-8999-999999999999',
        idempotencyKey: 'strict-bad-shift-1',
      })
      .expect(400);

    // Verify ZERO invoices were created and supplier balance remained 0 after rejected attempts
    const invsBeforeSuccess = await request(app.getHttpServer())
      .get('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      invsBeforeSuccess.body.filter((i: any) => i.supplierId === strictSupId)
    ).toHaveLength(0);

    const supCheck = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${strictSupId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Number(supCheck.body.balance)).toBe(0);

    // 4. Valid confirmed payment with selected Bank source -> creates PAID invoice and records payment once
    const paidInv = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: strictSupId,
        purchaseOrderId: cashPo.body.id,
        invoiceNumber: 'CASH-STRICT-OK',
        subtotal: 1500,
        confirmPayment: true,
        paymentSource: 'BANK',
        idempotencyKey: 'strict-cash-ok-1',
      })
      .expect(201);
    expect(paidInv.body.paymentStatus).toBe('PAID');
    expect(paidInv.body.outstandingAmount).toBe(0);
    expect(paidInv.body.payment?.id).toBeDefined();
  });

  it('18. TALA-SUP-001: general and invoice-linked supplier payments (partial & full) update supplier balance, statement, and cash/bank balances', async () => {
    const balStart = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const startCash = balStart.body.physicalCashBalance;
    const startBank = balStart.body.bankBalance;

    // Supplier with opening balance 5,000 EGP
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Geneva Strap Supply',
        nameAr: 'توريد أحزمة جنيف',
        openingBalance: 5000,
      })
      .expect(201);
    const supId = sup.body.id;

    // Partial on-account supplier payment via Cash Treasury (2,000 EGP) with reference & notes
    const payCash = await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: supId,
        amount: 2000,
        method: 'CASH',
        reference: 'VOUCHER-CASH-01',
        notes: 'Partial settlement from treasury',
        idempotencyKey: 'sup-001-cash-partial',
      })
      .expect(201);
    expect(Number(payCash.body.amount)).toBe(2000);
    expect(payCash.body.notes).toBe('Partial settlement from treasury');

    // Duplicate idempotencyKey rejected -> 409
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: supId,
        amount: 2000,
        method: 'CASH',
        idempotencyKey: 'sup-001-cash-partial',
      })
      .expect(409);

    // Remaining balance paid via Bank Account (3,000 EGP) -> full settlement of opening balance
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: supId,
        amount: 3000,
        method: 'BANK_TRANSFER',
        reference: 'TRF-BANK-02',
        notes: 'Final settlement via bank',
        idempotencyKey: 'sup-001-bank-full',
      })
      .expect(201);

    // Verify supplier balance & reconciled statement (5,000 - 2,000 - 3,000 = 0)
    const supAfter = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Number(supAfter.body.balance)).toBe(0);

    const st = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supId}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(st.body.summary.openingBalance).toBe(5000);
    expect(st.body.summary.totalPaid).toBe(5000);
    expect(st.body.summary.outstandingBalance).toBe(0);
    expect(st.body.summary.reconciled).toBe(true);
    expect(
      st.body.lines.some(
        (l: any) => l.type === 'SUPPLIER_PAYMENT' && l.reference === 'VOUCHER-CASH-01' && l.debit === 2000
      )
    ).toBe(true);
    expect(
      st.body.lines.some(
        (l: any) => l.type === 'SUPPLIER_PAYMENT' && l.reference === 'TRF-BANK-02' && l.debit === 3000
      )
    ).toBe(true);

    // Verify Cash Treasury & Bank balances updated accurately
    const balEnd = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balEnd.body.physicalCashBalance).toBe(startCash - 2000);
    expect(balEnd.body.bankBalance).toBe(startBank - 3000);
  });

  it('19. TALA-SUP-002: openingBalanceDate, delete supplier guard, auto payment reference, and edit supplier payment reconciliation', async () => {
    const balStart = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const startCash = balStart.body.physicalCashBalance;
    const startBank = balStart.body.bankBalance;

    // 1. Create supplier with openingBalance + openingBalanceDate
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Opening Date Jewels',
        nameAr: 'مجوهرات الرصيد الافتتاحي',
        openingBalance: 4000,
        openingBalanceDate: '2026-12-01T00:00:00.000Z',
      })
      .expect(201);
    expect(Number(sup.body.openingBalance)).toBe(4000);
    expect(Number(sup.body.balance)).toBe(4000);

    // 2. Update openingBalance (+1000 delta -> balance becomes 5000)
    const updatedSup = await request(app.getHttpServer())
      .patch(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        openingBalance: 5000,
        openingBalanceDate: '2026-12-02T00:00:00.000Z',
      })
      .expect(200);
    expect(Number(updatedSup.body.openingBalance)).toBe(5000);
    expect(Number(updatedSup.body.balance)).toBe(5000);

    // 3. Record supplier payment WITHOUT manual reference -> auto-generated SPAY-YYYY-XXXXXX
    const pay = await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: sup.body.id,
        amount: 1500,
        method: 'CASH',
        idempotencyKey: 'sup-auto-ref-1',
      })
      .expect(201);
    expect(pay.body.reference).toMatch(/^SPAY-\d{4}-\d{6}$/);

    // 4. Non-owner with suppliers.edit cannot hard-delete supplier that has payments -> 400; cashier -> 403
    await request(app.getHttpServer())
      .delete(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(400);
    await request(app.getHttpServer())
      .delete(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);

    // 5. Edit supplier payment: change amount 1500 -> 2000 AND switch CASH -> BANK_TRANSFER
    const editedPay = await request(app.getHttpServer())
      .patch(`/api/v1/supplier-payments/${pay.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 2000,
        method: 'BANK_TRANSFER',
        notes: 'Corrected to bank transfer',
      })
      .expect(200);
    expect(Number(editedPay.body.amount)).toBe(2000);
    expect(editedPay.body.method).toBe('BANK_TRANSFER');

    // Verify statement uses openingBalanceDate & reconciled balance (5000 - 2000 = 3000)
    const stmt = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup.body.id}/statement`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(stmt.body.summary.outstandingBalance).toBe(3000);
    expect(stmt.body.summary.reconciled).toBe(true);
    expect(stmt.body.lines[0].type).toBe('OPENING_BALANCE');
    expect(new Date(stmt.body.lines[0].date).toISOString().slice(0, 10)).toBe('2026-12-02');
    expect(stmt.body.lines[1].paymentId).toBe(pay.body.id);

    // Verify cash restored (back to startCash) and bank reduced by 2000
    const balEnd = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balEnd.body.physicalCashBalance).toBe(startCash);
    expect(balEnd.body.bankBalance).toBe(startBank - 2000);

    // 6. Fresh supplier with zero transactions CAN be hard-deleted -> 200
    const tempSup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Temp Supplier', nameAr: 'مورد مؤقت', openingBalance: 0 })
      .expect(201);
    const delRes = await request(app.getHttpServer())
      .delete(`/api/v1/suppliers/${tempSup.body.id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);
    expect(delRes.body.deleted).toBe(true);

    // 7. OWNER can force-delete ANY supplier even with recorded payments/orders/invoices -> 200
    const ownerDelRes = await request(app.getHttpServer())
      .delete(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(ownerDelRes.body.deleted).toBe(true);
    expect(ownerDelRes.body.id).toBe(sup.body.id);

    // Verify supplier is gone and its linked payments & financial movements were cleaned up
    await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
    expect(prismaMock.supplierPayments.some((p: any) => p.supplierId === sup.body.id)).toBe(false);
    expect(prismaMock.financialMovements.some((fm: any) => fm.sourceId === pay.body.id)).toBe(false);
  });

  it('20. Owner can delete Purchase Orders and Purchase Invoices with automatic balance & movement reconciliation', async () => {
    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Delete PO Supplier', nameAr: 'مورد حذف المشتريات', openingBalance: 0 })
      .expect(201);

    // Create & approve PO #1, register credit invoice (6,000 EGP), pay 2,000 EGP -> balance = 4,000
    const po1 = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: sup.body.id,
        paymentType: 'CREDIT',
        items: [{ variantId, orderedQty: 6, unitCost: 1000 }],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const inv1 = await request(app.getHttpServer())
      .post('/api/v1/purchase-invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: sup.body.id,
        purchaseOrderId: po1.body.id,
        invoiceNumber: 'INV-DEL-001',
        subtotal: 6000,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: sup.body.id,
        purchaseInvoiceId: inv1.body.id,
        amount: 2000,
        method: 'BANK_TRANSFER',
        idempotencyKey: 'del-po-pay-1',
      })
      .expect(201);

    // Cashier & non-owner manager cannot delete purchase invoice -> 403
    await request(app.getHttpServer())
      .delete(`/api/v1/purchase-invoices/${inv1.body.id}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(403);

    // Owner deletes the invoice -> 200 and supplier balance returns to 0
    const delInv = await request(app.getHttpServer())
      .delete(`/api/v1/purchase-invoices/${inv1.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(delInv.body.deleted).toBe(true);

    const supAfterInv = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(Number(supAfterInv.body.balance)).toBe(0);

    // Cashier cannot delete PO -> 403; Owner deletes approved PO -> 200
    await request(app.getHttpServer())
      .delete(`/api/v1/purchases/${po1.body.id}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);
    const delPo = await request(app.getHttpServer())
      .delete(`/api/v1/purchases/${po1.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(delPo.body.deleted).toBe(true);

    await request(app.getHttpServer())
      .get(`/api/v1/purchases/${po1.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });

  it('21. Purchase Order supports manual item name (without catalog variant) and direct lineTotal decoupled from orderedQty', async () => {
    const manualPo = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        paymentType: 'CREDIT',
        items: [
          {
            customItemName: 'علب هدايا مخصصة',
            orderedQty: 10,
            lineTotal: 200,
          },
        ],
      })
      .expect(201);

    expect(Number(manualPo.body.totalCost)).toBe(200);
    expect(manualPo.body.items[0].variantId).toBeNull();
    expect(manualPo.body.items[0].customItemName).toBe('علب هدايا مخصصة');
    expect(manualPo.body.items[0].orderedQty).toBe(10);

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${manualPo.body.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const gr = await request(app.getHttpServer())
      .post('/api/v1/goods-receipts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        purchaseOrderId: manualPo.body.id,
        items: [{ purchaseOrderItemId: manualPo.body.items[0].id, acceptedQty: 10 }],
      })
      .expect(201);
    expect(gr.body.receiptNumber).toMatch(/^GRN-/);
  });

  it('22. Direct-post purchases (no stages): CREDIT adds immediately to supplier balance, CASH deducts immediately from Cash Treasury', async () => {
    const balStart = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const startCash = balStart.body.physicalCashBalance;

    const sup = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Direct Post Supplier', nameAr: 'مورد تسجيل مباشر', openingBalance: 1000 })
      .expect(201);

    // 1. Direct CREDIT purchase (3,000 EGP) -> balance becomes 1,000 + 3,000 = 4,000 immediately
    const creditPo = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: sup.body.id,
        paymentType: 'CREDIT',
        directPost: true,
        items: [{ customItemName: 'إكسسوار مباشر', orderedQty: 5, lineTotal: 3000 }],
      })
      .expect(201);
    expect(creditPo.body.status).toBe('FULLY_RECEIVED');
    expect(creditPo.body.invoice?.paymentStatus).toBe('UNPAID');

    const supAfterCredit = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Number(supAfterCredit.body.balance)).toBe(4000);

    // 2. Pay 1,500 EGP CASH -> balance drops 4,000 -> 2,500 and Cash Treasury drops by 1,500
    await request(app.getHttpServer())
      .post('/api/v1/supplier-payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: sup.body.id,
        amount: 1500,
        method: 'CASH',
        idempotencyKey: 'direct-post-cash-pay-1',
      })
      .expect(201);

    const supAfterPay = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Number(supAfterPay.body.balance)).toBe(2500);

    // 3. Direct CASH purchase (500 EGP from Cash Treasury) -> balance stays 2,500, Cash Treasury drops by another 500
    const cashPo = await request(app.getHttpServer())
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: sup.body.id,
        paymentType: 'CASH',
        paymentSource: 'CASH',
        directPost: true,
        items: [{ customItemName: 'شراء نقدي مباشر', orderedQty: 2, lineTotal: 500 }],
      })
      .expect(201);
    expect(cashPo.body.status).toBe('FULLY_RECEIVED');
    expect(cashPo.body.invoice?.paymentStatus).toBe('PAID');

    const supAfterCash = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Number(supAfterCash.body.balance)).toBe(2500);

    const balEnd = await request(app.getHttpServer())
      .get('/api/v1/financial-reports/cash-balances')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(balEnd.body.physicalCashBalance).toBe(startCash - 2000);
  });
});
