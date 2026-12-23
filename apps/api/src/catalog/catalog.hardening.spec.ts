import 'reflect-metadata';
import { ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { ProductsService } from '../products/products.service';
import { PosService } from '../sales/pos.service';
import { CatalogService } from './catalog.service';

const actor = {
  id: 'u-owner',
  storeId: 'store-1',
  email: 'owner@tala.store',
  roles: ['OWNER'],
  permissions: ['products:view', 'products:create', 'products:edit'],
} as unknown as AuthenticatedUser;

const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const normAr = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Mimics a Prisma unique violation. */
function p2002(target: string) {
  return Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target } });
}

interface Enforce {
  /** Existing production constraint: UNIQUE(code). */
  code?: boolean;
  /** PROPOSED unique expression indexes on normalized names. */
  name?: boolean;
  nameAr?: boolean;
}

/**
 * In-memory Prisma double whose reads YIELD to the event loop (so concurrent requests all pass the
 * application-level duplicate check) and whose writes enforce the configured unique constraints
 * atomically, exactly like a database would.
 */
function createRacyPrisma(enforce: Enforce) {
  let seq = 0;
  const categories: any[] = [];
  const products: any[] = [];
  const yieldLoop = () => new Promise<void>((r) => setImmediate(r));

  const matches = (c: any, where: any): boolean => {
    if (where?.id?.not && c.id === where.id.not) return false;
    return (where?.OR ?? []).some(
      (cl: any) =>
        (cl.code !== undefined && c.code === cl.code) ||
        (cl.name?.equals !== undefined && c.name.toLowerCase() === cl.name.equals.toLowerCase()) ||
        (cl.nameAr?.equals !== undefined && c.nameAr === cl.nameAr.equals)
    );
  };
  const count = (c: any) => products.filter((p) => p.categoryId === c.id && !p.isArchived).length;

  const assertUnique = (row: any, ignoreId?: string) => {
    const others = categories.filter((c) => c.id !== ignoreId);
    if (enforce.code !== false && others.some((c) => c.code === row.code)) throw p2002('categories_code_key');
    if (enforce.name && others.some((c) => normName(c.name) === normName(row.name))) {
      throw p2002('categories_name_norm_uidx');
    }
    if (enforce.nameAr && others.some((c) => normAr(c.nameAr) === normAr(row.nameAr))) {
      throw p2002('categories_name_ar_norm_uidx');
    }
  };

  return {
    categories,
    products,
    category: {
      findFirst: async ({ where }: any) => {
        await yieldLoop(); // let competing requests run their own pre-checks
        const row = categories.find((c) => matches(c, where));
        return row ? { ...row } : null;
      },
      findUnique: async ({ where }: any) => {
        await yieldLoop();
        const row = categories.find((c) => (where.id ? c.id === where.id : c.code === where.code));
        return row ? { ...row } : null;
      },
      findMany: async ({ include }: any = {}) =>
        categories.map((c) => (include?._count ? { ...c, _count: { products: count(c) } } : { ...c })),
      create: async ({ data }: any) => {
        await yieldLoop();
        const row = { id: `c-${++seq}`, isActive: true, createdAt: new Date(), updatedAt: new Date(), ...data };
        assertUnique(row);
        categories.push(row);
        return { ...row };
      },
      update: async ({ where, data, include }: any) => {
        await yieldLoop();
        const row = categories.find((c) => c.id === where.id);
        assertUnique({ ...row, ...data }, row.id);
        Object.assign(row, data);
        return include?._count ? { ...row, _count: { products: count(row) } } : { ...row };
      },
    },
  };
}

function build(enforce: Enforce) {
  const prisma = createRacyPrisma(enforce);
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  return { prisma, audit, service: new CatalogService(prisma as any, audit as any) };
}

describe('TALA-CAT-001 hardening: concurrent duplicate creation', () => {
  it('same code: exactly one create wins, the rest get 409, one audit entry', async () => {
    const { service, prisma, audit } = build({}); // UNIQUE(code) already exists in production
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        service.createCategory(actor, { code: 'ANKLETS', name: `Anklets ${i}`, nameAr: `خلاخيل ${i}` })
      )
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejected).toHaveLength(7);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(ConflictException);
      expect(r.reason.message).toBe('Category code already exists');
    }
    expect(prisma.categories).toHaveLength(1);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  it('same English name with case/space variants (with the proposed name index): one wins', async () => {
    const { service, prisma } = build({ name: true });
    const variants = ['Anklets', ' anklets ', 'ANKLETS', 'Anklets', 'an  klets'.replace('an  klets', 'AnKlEtS')];
    const results = await Promise.allSettled(
      variants.map((name, i) => service.createCategory(actor, { code: `ANK_${i}`, name, nameAr: `خلاخيل ${i}` }))
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results.filter((x): x is PromiseRejectedResult => x.status === 'rejected')) {
      expect(r.reason).toBeInstanceOf(ConflictException);
      expect(r.reason.message).toMatch(/English name already exists/);
    }
    expect(prisma.categories).toHaveLength(1);
  });

  it('same Arabic name (with the proposed Arabic-name index): one wins', async () => {
    const { service, prisma } = build({ nameAr: true });
    const results = await Promise.allSettled(
      ['خلاخيل', ' خلاخيل ', 'خلاخيل'].map((nameAr, i) =>
        service.createCategory(actor, { code: `AR_${i}`, name: `Anklets ${i}`, nameAr })
      )
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results.filter((x): x is PromiseRejectedResult => x.status === 'rejected')) {
      expect(r.reason.message).toMatch(/Arabic name already exists/);
    }
    expect(prisma.categories).toHaveLength(1);
  });

  it('documents the gap closed by the index: without a name constraint, a race can create duplicate names', async () => {
    const { service, prisma } = build({}); // today: only UNIQUE(code) in the database
    await Promise.allSettled(
      [0, 1].map((i) => service.createCategory(actor, { code: `RACE_${i}`, name: 'Race Name', nameAr: `سباق ${i}` }))
    );
    // Both pre-checks passed before either insert landed, so the application check alone is not enough.
    expect(prisma.categories.filter((c) => c.name === 'Race Name')).toHaveLength(2);
  });

  it('does not produce false conflicts for genuinely different categories created at once', async () => {
    const { service, prisma } = build({ name: true, nameAr: true });
    const results = await Promise.allSettled(
      ['A', 'B', 'C', 'D', 'E'].map((x) =>
        service.createCategory(actor, { code: `CAT_${x}`, name: `Name ${x}`, nameAr: `اسم ${x}` })
      )
    );
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
    expect(prisma.categories).toHaveLength(5);
  });

  it('two categories renamed to the same name at once: one wins, the other gets 409', async () => {
    const { service, prisma } = build({ name: true });
    const a = await service.createCategory(actor, { code: 'CAT_A', name: 'Alpha', nameAr: 'ألفا' });
    const b = await service.createCategory(actor, { code: 'CAT_B', name: 'Beta', nameAr: 'بيتا' });
    const results = await Promise.allSettled([
      service.updateCategory(actor, a.id, { name: 'Shared' }),
      service.updateCategory(actor, b.id, { name: 'shared' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(prisma.categories.filter((c) => normName(c.name) === 'shared')).toHaveLength(1);
  });

  it('unexpected database errors are not disguised as duplicates', async () => {
    const { service, prisma } = build({});
    prisma.category.create = jest.fn().mockRejectedValue(new Error('connection lost'));
    await expect(
      service.createCategory(actor, { code: 'X_CODE', name: 'X', nameAr: 'س' })
    ).rejects.toThrow('connection lost');
  });
});

describe('TALA-CAT-001 hardening: update and audit-log consistency', () => {
  it('audit before/after snapshots match the stored rows, with actor, store and IP', async () => {
    const { service, audit } = build({});
    const created = await service.createCategory(actor, { code: 'WATCHES', name: 'Watches', nameAr: 'ساعات' }, '10.0.0.5');
    const renamed = await service.updateCategory(actor, created.id, { name: 'Luxury Watches' }, '10.0.0.5');

    const [createEntry, updateEntry] = audit.log.mock.calls.map((c) => c[0]);
    expect(createEntry).toMatchObject({
      action: 'CATEGORY_CREATED',
      entityType: 'Category',
      entityId: created.id,
      storeId: 'store-1',
      userId: 'u-owner',
      ipAddress: '10.0.0.5',
      afterData: { code: 'WATCHES', name: 'Watches', nameAr: 'ساعات' },
    });
    expect(updateEntry).toMatchObject({
      action: 'CATEGORY_UPDATED',
      entityId: created.id,
      beforeData: { name: 'Watches', nameAr: 'ساعات', isActive: true },
      afterData: { name: renamed.name, nameAr: renamed.nameAr, isActive: renamed.isActive },
    });
    expect(updateEntry.afterData.name).toBe('Luxury Watches');
  });

  it('records exactly one audit entry per successful mutation, with the right action for each', async () => {
    const { service, audit } = build({});
    const c = await service.createCategory(actor, { code: 'BELTS', name: 'Belts', nameAr: 'أحزمة' });
    await service.updateCategory(actor, c.id, { isActive: false }); // deactivated
    await service.updateCategory(actor, c.id, { isActive: false }); // no real change -> plain update
    await service.updateCategory(actor, c.id, { isActive: true }); // activated
    await service.updateCategory(actor, c.id, { nameAr: 'أحزمة جلد' }); // rename
    expect(audit.log.mock.calls.map((x) => x[0].action)).toEqual([
      'CATEGORY_CREATED',
      'CATEGORY_DEACTIVATED',
      'CATEGORY_UPDATED',
      'CATEGORY_ACTIVATED',
      'CATEGORY_UPDATED',
    ]);
  });

  it('writes no audit entry when an operation fails (duplicate, validation, not found, race loss)', async () => {
    const { service, audit } = build({ name: true });
    const a = await service.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
    const b = await service.createCategory(actor, { code: 'BAGS', name: 'Bags', nameAr: 'حقائب' });
    audit.log.mockClear();

    await expect(service.createCategory(actor, { code: 'RINGS', name: 'x', nameAr: 'ص' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.createCategory(actor, { code: 'NEW_ONE', name: ' rings ', nameAr: 'ع' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.createCategory(actor, { code: 'EMPTY', name: '  ', nameAr: 'ع' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateCategory(actor, b.id, { name: 'RINGS' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.updateCategory(actor, 'missing', { name: 'Z' })).rejects.toBeInstanceOf(NotFoundException);

    expect(audit.log).not.toHaveBeenCalled();
    expect(a.name).toBe('Rings');
  });

  it('a rename that loses a race on the database index leaves no audit entry and no change', async () => {
    const { service, audit, prisma } = build({ name: true });
    const a = await service.createCategory(actor, { code: 'CAT_A', name: 'Alpha', nameAr: 'ألفا' });
    const b = await service.createCategory(actor, { code: 'CAT_B', name: 'Beta', nameAr: 'بيتا' });
    audit.log.mockClear();
    const results = await Promise.allSettled([
      service.updateCategory(actor, a.id, { name: 'Gamma' }),
      service.updateCategory(actor, b.id, { name: 'Gamma' }),
    ]);
    const winners = results.filter((r) => r.status === 'fulfilled').length;
    expect(winners).toBe(1);
    expect(audit.log).toHaveBeenCalledTimes(1); // only the winner is audited
    expect(prisma.categories.filter((c) => c.name === 'Gamma')).toHaveLength(1);
    expect(audit.log.mock.calls[0][0].afterData.name).toBe('Gamma');
  });
});

describe('TALA-CAT-001 hardening: products keep category assignments', () => {
  function world() {
    const { prisma, audit, service } = build({});
    const txProductUpdates: any[] = [];
    const productsAudit = { log: jest.fn().mockResolvedValue(undefined) };
    const fakePrisma: any = {
      category: prisma.category,
      product: {
        findUnique: async ({ where }: any) => {
          const p = prisma.products.find((x) => x.id === where.id);
          return p ? { ...p } : null;
        },
      },
      $transaction: async (cb: any) =>
        cb({
          productImage: { updateMany: jest.fn(), create: jest.fn() },
          product: {
            update: async ({ where, data }: any) => {
              txProductUpdates.push(data);
              const p = prisma.products.find((x) => x.id === where.id);
              Object.assign(p, data);
              return { ...p };
            },
          },
        }),
    };
    return {
      prisma,
      audit,
      catalog: service,
      products: new ProductsService(fakePrisma, productsAudit as any),
      txProductUpdates,
    };
  }

  const seedProduct = (w: ReturnType<typeof world>, categoryId: string) => {
    const p = { id: 'p1', categoryId, name: 'Ring', sellingPrice: 100, minSellingPrice: 50, isArchived: false };
    w.prisma.products.push(p);
    return p;
  };

  it('deactivating a category leaves every product assignment intact and counted', async () => {
    const w = world();
    const cat = await w.catalog.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
    w.prisma.products.push(
      { id: 'p1', categoryId: cat.id, isArchived: false },
      { id: 'p2', categoryId: cat.id, isArchived: false }
    );
    const after = await w.catalog.updateCategory(actor, cat.id, { isActive: false });
    expect(after.isActive).toBe(false);
    expect(after.productCount).toBe(2);
    expect(w.prisma.products.map((p) => p.categoryId)).toEqual([cat.id, cat.id]);
    // and reactivation restores nothing/changes nothing on products either
    await w.catalog.updateCategory(actor, cat.id, { isActive: true });
    expect(w.prisma.products.map((p) => p.categoryId)).toEqual([cat.id, cat.id]);
  });

  it('editing a product without a category change never touches its category (even if inactive)', async () => {
    const w = world();
    const cat = await w.catalog.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
    seedProduct(w, cat.id);
    await w.catalog.updateCategory(actor, cat.id, { isActive: false });

    const updated = await w.products.update(actor, 'p1', { sellingPrice: 120 } as any);
    expect(updated.categoryId).toBe(cat.id);
    expect(w.txProductUpdates[0]).not.toHaveProperty('categoryId');
  });

  it('re-saving a product with its current (now inactive) category is allowed', async () => {
    const w = world();
    const cat = await w.catalog.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
    seedProduct(w, cat.id);
    await w.catalog.updateCategory(actor, cat.id, { isActive: false });
    await expect(w.products.update(actor, 'p1', { categoryId: cat.id, sellingPrice: 110 } as any)).resolves.toMatchObject({
      categoryId: cat.id,
    });
  });

  it('moving a product to an active category works; moving into an inactive one is refused and changes nothing', async () => {
    const w = world();
    const from = await w.catalog.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
    const active = await w.catalog.createCategory(actor, { code: 'BAGS', name: 'Bags', nameAr: 'حقائب' });
    const inactive = await w.catalog.createCategory(actor, { code: 'BELTS', name: 'Belts', nameAr: 'أحزمة' });
    await w.catalog.updateCategory(actor, inactive.id, { isActive: false });
    seedProduct(w, from.id);

    await expect(w.products.update(actor, 'p1', { categoryId: inactive.id } as any)).rejects.toThrow(/deactivated/);
    expect(w.prisma.products[0].categoryId).toBe(from.id);

    await w.products.update(actor, 'p1', { categoryId: active.id } as any);
    expect(w.prisma.products[0].categoryId).toBe(active.id);
  });

  it('new products cannot be created in an inactive category', async () => {
    const w = world();
    const cat = await w.catalog.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
    await w.catalog.updateCategory(actor, cat.id, { isActive: false });
    await expect(
      w.products.create(actor, {
        sku: 'S-1',
        barcode: '1',
        name: 'N',
        nameAr: 'ن',
        categoryId: cat.id,
        sellingPrice: 10,
      } as any)
    ).rejects.toThrow(/deactivated/);
  });
});

describe('TALA-CAT-001 hardening: POS keeps selling products of inactive categories', () => {
  it('POS product search does not filter on category status (only the chips are hidden)', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma: any = { productVariant: { findMany }, productOffer: { findMany: jest.fn().mockResolvedValue([]) } };
    const pos = new PosService(prisma, {} as any, { log: jest.fn() } as any);
    await pos.searchProducts(actor, { q: 'ring' } as any);
    await pos.searchProducts(actor, { categoryId: 'some-category-id' } as any);

    for (const call of findMany.mock.calls) {
      const productWhere = call[0].where.product;
      // Only the product's own flags are used; nothing joins to category.isActive.
      expect(Object.keys(productWhere).sort()).toEqual(
        expect.not.arrayContaining(['category'])
      );
      expect(JSON.stringify(call[0].where)).not.toContain('"category"');
    }
    // an explicit category filter still works by id regardless of that category's status
    expect(findMany.mock.calls[1][0].where.product.categoryId).toBe('some-category-id');
  });
});
