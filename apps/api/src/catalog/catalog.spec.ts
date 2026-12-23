import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { ProductsService } from '../products/products.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import {
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './dto/catalog.dto';

const actor = {
  id: 'u-1',
  storeId: 's-1',
  email: 'owner@tala.store',
  roles: ['OWNER'],
  permissions: ['products:view', 'products:create', 'products:edit'],
} as unknown as AuthenticatedUser;

/** Minimal in-memory stand-in for the Prisma `category` + `product` delegates used by the services. */
function createFakePrisma() {
  let seq = 0;
  const categories: any[] = [];
  const products: any[] = [];

  const matches = (c: any, where: any): boolean => {
    if (!where) return true;
    if (where.isActive !== undefined && c.isActive !== where.isActive) return false;
    if (where.id?.not && c.id === where.id.not) return false;
    if (where.OR) {
      const ok = where.OR.some((cl: any) => {
        if (cl.code !== undefined) {
          return typeof cl.code === 'string'
            ? c.code === cl.code
            : c.code.toLowerCase().includes(String(cl.code.contains).toLowerCase());
        }
        if (cl.name?.equals !== undefined) return c.name.toLowerCase() === cl.name.equals.toLowerCase();
        if (cl.name?.contains !== undefined) return c.name.toLowerCase().includes(cl.name.contains.toLowerCase());
        if (cl.nameAr?.equals !== undefined) return c.nameAr === cl.nameAr.equals;
        if (cl.nameAr?.contains !== undefined) return c.nameAr.includes(cl.nameAr.contains);
        return false;
      });
      if (!ok) return false;
    }
    return true;
  };

  const withCount = (c: any) => ({
    ...c,
    _count: { products: products.filter((p) => p.categoryId === c.id && !p.isArchived).length },
  });

  return {
    categories,
    products,
    category: {
      findMany: async ({ where, include }: any) => {
        const rows = categories.filter((c) => matches(c, where)).sort((a, b) => a.name.localeCompare(b.name));
        return include?._count ? rows.map(withCount) : rows;
      },
      findFirst: async ({ where }: any) => {
        const row = categories.find((c) => matches(c, where));
        return row ? { ...row } : null;
      },
      findUnique: async ({ where }: any) => {
        const row = categories.find((c) => (where.id ? c.id === where.id : c.code === where.code));
        return row ? { ...row } : null; // copy, like a real DB read
      },
      create: async ({ data }: any) => {
        const row = { id: `c-${++seq}`, isActive: true, createdAt: new Date(), updatedAt: new Date(), ...data };
        categories.push(row);
        return row;
      },
      update: async ({ where, data, include }: any) => {
        const row = categories.find((c) => c.id === where.id);
        Object.assign(row, data);
        return include?._count ? withCount(row) : row;
      },
    },
  };
}

function createCatalog() {
  const prisma = createFakePrisma();
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const service = new CatalogService(prisma as any, audit as any);
  return { prisma, audit, service };
}

describe('Category management (TALA-CAT-001)', () => {
  describe('create', () => {
    it('creates a category with normalized code and trimmed bilingual names, and audits it', async () => {
      const { service, audit } = createCatalog();
      const created = await service.createCategory(actor, {
        code: 'ANKLETS',
        name: '  Anklets ',
        nameAr: ' خلاخيل  ',
      });
      expect(created).toMatchObject({ code: 'ANKLETS', name: 'Anklets', nameAr: 'خلاخيل', isActive: true, productCount: 0 });
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'CATEGORY_CREATED', storeId: 's-1', userId: 'u-1' })
      );
    });

    it('rejects a duplicate code', async () => {
      const { service } = createCatalog();
      await service.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
      await expect(
        service.createCategory(actor, { code: 'RINGS', name: 'Other', nameAr: 'آخر' })
      ).rejects.toThrow(new ConflictException('Category code already exists'));
    });

    it('rejects a duplicate English name regardless of case and extra spaces', async () => {
      const { service } = createCatalog();
      await service.createCategory(actor, { code: 'HAIR_CLIPS', name: 'Hair Clips', nameAr: 'مشابك' });
      await expect(
        service.createCategory(actor, { code: 'CLIPS_2', name: '  hair   CLIPS ', nameAr: 'مشابك شعر' })
      ).rejects.toThrow(/English name already exists/);
    });

    it('rejects a duplicate Arabic name', async () => {
      const { service } = createCatalog();
      await service.createCategory(actor, { code: 'BAGS', name: 'Bags', nameAr: 'حقائب' });
      await expect(
        service.createCategory(actor, { code: 'HANDBAGS', name: 'Handbags', nameAr: 'حقائب' })
      ).rejects.toThrow(/Arabic name already exists/);
    });

    it('rejects names that are empty after trimming', async () => {
      const { service } = createCatalog();
      await expect(
        service.createCategory(actor, { code: 'EMPTY', name: '   ', nameAr: 'فارغ' })
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update / activate / deactivate', () => {
    it('edits names, blocks clashes with other categories, but allows keeping its own name', async () => {
      const { service, audit } = createCatalog();
      const a = await service.createCategory(actor, { code: 'WATCHES', name: 'Watches', nameAr: 'ساعات' });
      await service.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });

      const renamed = await service.updateCategory(actor, a.id, { name: 'Luxury Watches', nameAr: 'ساعات فاخرة' });
      expect(renamed).toMatchObject({ name: 'Luxury Watches', nameAr: 'ساعات فاخرة' });

      await expect(service.updateCategory(actor, a.id, { name: 'rings' })).rejects.toBeInstanceOf(ConflictException);
      await expect(service.updateCategory(actor, a.id, { nameAr: 'خواتم' })).rejects.toBeInstanceOf(ConflictException);
      await expect(service.updateCategory(actor, a.id, { name: 'Luxury Watches' })).resolves.toBeDefined();
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'CATEGORY_UPDATED' }));
    });

    it('deactivates and reactivates a category and records distinct audit actions', async () => {
      const { service, audit } = createCatalog();
      const a = await service.createCategory(actor, { code: 'BELTS', name: 'Belts', nameAr: 'أحزمة' });
      expect((await service.updateCategory(actor, a.id, { isActive: false })).isActive).toBe(false);
      expect((await service.updateCategory(actor, a.id, { isActive: true })).isActive).toBe(true);
      const actions = audit.log.mock.calls.map((c) => c[0].action);
      expect(actions).toEqual(expect.arrayContaining(['CATEGORY_DEACTIVATED', 'CATEGORY_ACTIVATED']));
    });

    it('returns 404 for an unknown category', async () => {
      const { service } = createCatalog();
      await expect(service.updateCategory(actor, 'missing', { name: 'X' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('keeps existing product assignments when a category is deactivated', async () => {
      const { service, prisma } = createCatalog();
      const a = await service.createCategory(actor, { code: 'WALLETS', name: 'Wallets', nameAr: 'محافظ' });
      prisma.products.push({ id: 'p1', categoryId: a.id, isArchived: false }, { id: 'p2', categoryId: a.id, isArchived: false });
      const deactivated = await service.updateCategory(actor, a.id, { isActive: false });
      expect(deactivated.productCount).toBe(2);
      expect(prisma.products.every((p) => p.categoryId === a.id)).toBe(true);
    });

    it('does not expose any delete operation on the catalog controller', () => {
      const proto = CatalogController.prototype as unknown as Record<string, unknown>;
      expect(Object.getOwnPropertyNames(proto).filter((n) => /delete|remove/i.test(n))).toEqual([]);
    });
  });

  describe('list / search / filter / product counts', () => {
    async function seeded() {
      const ctx = createCatalog();
      const watches = await ctx.service.createCategory(actor, { code: 'WATCHES', name: 'Watches', nameAr: 'ساعات' });
      const rings = await ctx.service.createCategory(actor, { code: 'RINGS', name: 'Rings', nameAr: 'خواتم' });
      await ctx.service.updateCategory(actor, rings.id, { isActive: false });
      ctx.prisma.products.push(
        { id: 'p1', categoryId: watches.id, isArchived: false },
        { id: 'p2', categoryId: watches.id, isArchived: false },
        { id: 'p3', categoryId: watches.id, isArchived: true }
      );
      return ctx;
    }

    it('returns every category by default (backwards compatible) with non-archived product counts', async () => {
      const { service } = await seeded();
      const rows = await service.listCategories();
      expect(rows.map((r) => r.code).sort()).toEqual(['RINGS', 'WATCHES']);
      expect(rows.find((r) => r.code === 'WATCHES')?.productCount).toBe(2);
      expect(rows.find((r) => r.code === 'RINGS')?.productCount).toBe(0);
    });

    it('filters by status', async () => {
      const { service } = await seeded();
      expect((await service.listCategories({ status: 'active' })).map((r) => r.code)).toEqual(['WATCHES']);
      expect((await service.listCategories({ status: 'inactive' })).map((r) => r.code)).toEqual(['RINGS']);
    });

    it('searches by code, English name and Arabic name', async () => {
      const { service } = await seeded();
      expect((await service.listCategories({ search: 'watch' })).map((r) => r.code)).toEqual(['WATCHES']);
      expect((await service.listCategories({ search: 'خواتم' })).map((r) => r.code)).toEqual(['RINGS']);
      expect((await service.listCategories({ search: 'RIN' })).map((r) => r.code)).toEqual(['RINGS']);
      expect(await service.listCategories({ search: 'zzz' })).toEqual([]);
    });
  });

  describe('API validation (DTO + global ValidationPipe settings)', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const run = (type: any, value: any) => pipe.transform(value, { type: 'body', metatype: type });

    it('normalizes the code to uppercase and trims names', async () => {
      const dto: CreateCategoryDto = await run(CreateCategoryDto, { code: ' anklets ', name: ' Anklets ', nameAr: ' خلاخيل ' });
      expect(dto).toMatchObject({ code: 'ANKLETS', name: 'Anklets', nameAr: 'خلاخيل' });
    });

    it.each([
      ['code with spaces', { code: 'BAD CODE', name: 'A', nameAr: 'ب' }],
      ['code with symbols', { code: 'BAD-CODE!', name: 'A', nameAr: 'ب' }],
      ['code starting with digit', { code: '1BAD', name: 'A', nameAr: 'ب' }],
      ['single-character code', { code: 'A', name: 'A', nameAr: 'ب' }],
      ['missing Arabic name', { code: 'OK_CODE', name: 'A' }],
      ['blank English name', { code: 'OK_CODE', name: '   ', nameAr: 'ب' }],
      ['over-long name', { code: 'OK_CODE', name: 'x'.repeat(121), nameAr: 'ب' }],
      ['unknown field', { code: 'OK_CODE', name: 'A', nameAr: 'ب', hacked: true }],
    ])('rejects create payload: %s', async (_label, payload) => {
      await expect(run(CreateCategoryDto, payload)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects invalid update/list payloads', async () => {
      await expect(run(UpdateCategoryDto, { isActive: 'yes' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(run(UpdateCategoryDto, { name: '   ' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(run(UpdateCategoryDto, { code: 'CHANGE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(run(ListCategoriesQueryDto, { status: 'archived' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts every seeded category code format', async () => {
      for (const code of ['WATCHES', 'HAIR_ACCESSORIES', 'MENS_ACCESSORIES', 'SUNGLASSES']) {
        await expect(run(CreateCategoryDto, { code, name: 'A', nameAr: 'ب' })).resolves.toBeDefined();
      }
    });
  });

  describe('permissions (unauthorized category creation)', () => {
    const guard = new PermissionsGuard(new Reflector());
    const ctxFor = (handler: (...a: any[]) => any, permissions: string[], roles = ['CASHIER']) =>
      ({
        getHandler: () => handler,
        getClass: () => CatalogController,
        switchToHttp: () => ({ getRequest: () => ({ user: { roles, permissions } }) }),
      }) as unknown as ExecutionContext;

    const proto = CatalogController.prototype;

    it('blocks a view-only user (cashier) from creating or editing categories', () => {
      const cashier = ['products:view'];
      expect(() => guard.canActivate(ctxFor(proto.createCategory, cashier))).toThrow(ForbiddenException);
      expect(() => guard.canActivate(ctxFor(proto.updateCategory, cashier))).toThrow(ForbiddenException);
      expect(guard.canActivate(ctxFor(proto.listCategories, cashier))).toBe(true);
    });

    it('blocks a user without any product permission, even from listing', () => {
      expect(() => guard.canActivate(ctxFor(proto.listCategories, ['customers:view']))).toThrow(ForbiddenException);
    });

    it('allows create/edit for users holding products:create / products:edit', () => {
      expect(guard.canActivate(ctxFor(proto.createCategory, ['products:view', 'products:create'], ['INVENTORY_MANAGER']))).toBe(true);
      expect(guard.canActivate(ctxFor(proto.updateCategory, ['products:view', 'products:edit'], ['INVENTORY_MANAGER']))).toBe(true);
    });
  });

  describe('products using categories', () => {
    function productsHarness() {
      const category = { id: 'cat-off', isActive: false };
      const prisma: any = {
        category: {
          findUnique: jest.fn(async ({ where }: any) => (where.id === category.id ? category : null)),
        },
        product: {
          findUnique: jest.fn(async () => ({
            id: 'p1',
            categoryId: 'cat-on',
            sellingPrice: 100,
            minSellingPrice: 50,
          })),
        },
      };
      return { service: new ProductsService(prisma, { log: jest.fn() } as any), prisma };
    }

    it('refuses to create a new product in a deactivated category', async () => {
      const { service } = productsHarness();
      await expect(
        service.create(actor, {
          sku: 'SKU-1',
          barcode: '123',
          name: 'N',
          nameAr: 'ن',
          categoryId: 'cat-off',
          sellingPrice: 10,
        } as any)
      ).rejects.toThrow(/deactivated/);
    });

    it('refuses to move an existing product into a deactivated or unknown category', async () => {
      const { service } = productsHarness();
      await expect(service.update(actor, 'p1', { categoryId: 'cat-off' } as any)).rejects.toThrow(/deactivated/);
      await expect(service.update(actor, 'p1', { categoryId: 'nope' } as any)).rejects.toThrow(/Invalid categoryId/);
    });
  });
});
