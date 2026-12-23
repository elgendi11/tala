import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateBrandDto,
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './dto/catalog.dto';

/** Collapse repeated whitespace so "Hair  Clips" and "Hair Clips" count as the same name. */
function normalizeLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Translates a database unique-violation (Prisma P2002) into a 409, so two requests racing past the
 * application-level duplicate check get a clean conflict instead of a 500. The violated field is
 * read from the constraint/index name, e.g. `categories_code_key`, `categories_name_ar_norm_uidx`.
 */
function toDuplicateConflict(err: unknown): ConflictException | null {
  const e = err as { code?: string; meta?: { target?: unknown } } | null;
  if (!e || e.code !== 'P2002') return null;
  const target = String(e.meta?.target ?? '').toLowerCase();
  if (target.includes('code')) return new ConflictException('Category code already exists');
  if (target.includes('name_ar') || target.includes('namear')) {
    return new ConflictException('A category with this Arabic name already exists');
  }
  if (target.includes('name')) {
    return new ConflictException('A category with this English name already exists');
  }
  return new ConflictException('Category already exists');
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  /**
   * Lists categories with the number of (non-archived) products assigned to each.
   * Without filters it returns every category (active and inactive), as before.
   */
  async listCategories(query: ListCategoriesQueryDto = {}) {
    const search = query.search?.trim();
    const where: Prisma.CategoryWhereInput = {
      ...(query.status === 'active' ? { isActive: true } : {}),
      ...(query.status === 'inactive' ? { isActive: false } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
              { nameAr: { contains: search } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.category.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { products: { where: { isArchived: false } } } },
      },
    });

    return rows.map(({ _count, ...category }) => ({
      ...category,
      productCount: _count.products,
    }));
  }

  /** Rejects a code/name/Arabic name that already belongs to another category. */
  private async assertNoDuplicate(
    fields: { code?: string; name?: string; nameAr?: string },
    excludeId?: string
  ) {
    const clauses: Prisma.CategoryWhereInput[] = [];
    if (fields.code) clauses.push({ code: fields.code });
    if (fields.name) clauses.push({ name: { equals: fields.name, mode: 'insensitive' } });
    if (fields.nameAr) clauses.push({ nameAr: { equals: fields.nameAr } });
    if (clauses.length === 0) return;

    const clash = await this.prisma.category.findFirst({
      where: { OR: clauses, ...(excludeId ? { id: { not: excludeId } } : {}) },
    });
    if (!clash) return;

    if (fields.code && clash.code === fields.code) {
      throw new ConflictException('Category code already exists');
    }
    if (fields.name && clash.name.toLowerCase() === fields.name.toLowerCase()) {
      throw new ConflictException('A category with this English name already exists');
    }
    throw new ConflictException('A category with this Arabic name already exists');
  }

  async createCategory(actor: AuthenticatedUser, dto: CreateCategoryDto, ipAddress?: string) {
    const name = normalizeLabel(dto.name);
    const nameAr = normalizeLabel(dto.nameAr);
    if (!name || !nameAr) {
      throw new BadRequestException('Category names cannot be empty');
    }

    await this.assertNoDuplicate({ code: dto.code, name, nameAr });

    const created = await this.prisma.category
      .create({ data: { code: dto.code, name, nameAr } })
      .catch((err: unknown) => {
        throw toDuplicateConflict(err) ?? err;
      });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'CATEGORY_CREATED',
      entityType: 'Category',
      entityId: created.id,
      afterData: { code: created.code, name: created.name, nameAr: created.nameAr },
      ipAddress,
    });

    return { ...created, productCount: 0 };
  }

  async updateCategory(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateCategoryDto,
    ipAddress?: string
  ) {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Category not found');

    const name = dto.name !== undefined ? normalizeLabel(dto.name) : undefined;
    const nameAr = dto.nameAr !== undefined ? normalizeLabel(dto.nameAr) : undefined;
    if (name === '' || nameAr === '') {
      throw new BadRequestException('Category names cannot be empty');
    }

    await this.assertNoDuplicate(
      {
        name: name !== undefined && name !== existing.name ? name : undefined,
        nameAr: nameAr !== undefined && nameAr !== existing.nameAr ? nameAr : undefined,
      },
      id
    );

    const statusChanged = dto.isActive !== undefined && dto.isActive !== existing.isActive;

    const updated = await this.prisma.category
      .update({
        where: { id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(nameAr !== undefined ? { nameAr } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: {
          _count: { select: { products: { where: { isArchived: false } } } },
        },
      })
      .catch((err: unknown) => {
        throw toDuplicateConflict(err) ?? err;
      });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: statusChanged
        ? updated.isActive
          ? 'CATEGORY_ACTIVATED'
          : 'CATEGORY_DEACTIVATED'
        : 'CATEGORY_UPDATED',
      entityType: 'Category',
      entityId: id,
      beforeData: { name: existing.name, nameAr: existing.nameAr, isActive: existing.isActive },
      afterData: { name: updated.name, nameAr: updated.nameAr, isActive: updated.isActive },
      ipAddress,
    });

    const { _count, ...category } = updated;
    return { ...category, productCount: _count.products };
  }

  listBrands() {
    return this.prisma.brand.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async createBrand(dto: CreateBrandDto) {
    const name = dto.name.trim();
    const existing = await this.prisma.brand.findUnique({ where: { name } });
    if (existing) throw new ConflictException('Brand already exists');

    return this.prisma.brand.create({
      data: {
        name,
        nameAr: dto.nameAr.trim(),
        origin: dto.origin?.trim(),
      },
    });
  }
}
