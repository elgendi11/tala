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
    { id: 'r-csh', code: 'CASHIER', name: 'Cashier', nameAr: 'أمين صندوق' },
  ];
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
      findMany: async () => categories,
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
        return s ? { ...s, _count: { purchaseOrders: 0, purchaseInvoices: 0, payments: 0, purchaseReturns: 0 } } : null;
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
    },
    purchaseOrder: {
      findMany: async () => purchaseOrders.map(hydratePO),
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
    },
    purchaseInvoice: {
      findMany: async ({ where }: any) =>
        purchaseInvoices.filter((i) => (!where.supplierId || i.supplierId === where.supplierId)),
      findUnique: async ({ where }: any) => {
        const k = where.supplierId_invoiceNumber;
        return purchaseInvoices.find((i) => i.supplierId === k.supplierId && i.invoiceNumber === k.invoiceNumber) || null;
      },
      findFirst: async ({ where }: any) =>
        purchaseInvoices.find(
          (i) =>
            i.id === where.id &&
            i.supplierId === where.supplierId &&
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
    },
    supplierPayment: {
      findMany: async ({ where }: any) =>
        supplierPayments.filter((p) => (!where.supplierId || p.supplierId === where.supplierId)),
      findUnique: async ({ where }: any) =>
        supplierPayments.find((p) => p.idempotencyKey === where.idempotencyKey) || null,
      create: async ({ data }: any) => {
        const p = { id: crypto.randomUUID(), ...data, paidAt: new Date(), createdAt: new Date() };
        supplierPayments.push(p);
        return p;
      },
    },
    purchaseReturn: {
      findMany: async ({ where }: any) =>
        purchaseReturns
          .filter((r) => (!where.supplierId || r.supplierId === where.supplierId) && (!where.purchaseInvoiceId || r.purchaseInvoiceId === where.purchaseInvoiceId))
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
    },
    cashMovement: {
      create: async ({ data }: any) => data,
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
});
