import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  AddProductImageDto,
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
} from './dto/products.dto';

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService
  ) {}

  private assertPricingValid(sellingPrice: number, minSellingPrice: number) {
    if (minSellingPrice > sellingPrice) {
      throw new BadRequestException('Minimum selling price cannot exceed selling price');
    }
  }

  async findAll(actor: AuthenticatedUser, query: ListProductsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where = {
      ...(query.includeArchived ? {} : { isArchived: false }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.gender ? { gender: query.gender } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { nameAr: { contains: search } },
              { variants: { some: { sku: { contains: search, mode: 'insensitive' as const } } } },
              {
                variants: {
                  some: { barcodes: { some: { code: { contains: search } } } },
                },
              },
            ],
          }
        : {}),
    };

    const now = new Date();
    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          category: true,
          brand: true,
          images: true,
          variants: {
            include: {
              barcodes: true,
              prices: { where: { isActive: true }, take: 1 },
              inventoryBalances: { where: { storeId: actor.storeId } },
            },
          },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const variantIds = items.flatMap((p) => p.variants.map((v) => v.id));
    const activeOffers =
      variantIds.length > 0 && this.prisma.productOffer?.findMany
        ? await this.prisma.productOffer.findMany({
            where: {
              storeId: actor.storeId,
              variantId: { in: variantIds },
              isActive: true,
              startsAt: { lte: now },
              endsAt: { gte: now },
            },
            orderBy: { createdAt: 'desc' },
          })
        : [];

    const offerByVariant = new Map<string, (typeof activeOffers)[number]>();
    for (const o of activeOffers) {
      if (!offerByVariant.has(o.variantId)) offerByVariant.set(o.variantId, o);
    }

    const enriched = items.map((p) => ({
      ...p,
      variants: p.variants.map((v) => {
        const offer = offerByVariant.get(v.id);
        return {
          ...v,
          activeOffer: offer
            ? {
                id: offer.id,
                title: offer.title,
                originalPrice: Number(offer.originalPrice),
                offerPrice: Number(offer.offerPrice),
                discountPercent: offer.discountPercent ? Number(offer.discountPercent) : null,
                endsAt: offer.endsAt,
              }
            : null,
        };
      }),
    }));

    return { items: enriched, meta: { page, limit, total } };
  }

  async findOne(actor: AuthenticatedUser, id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        brand: true,
        images: true,
        variants: {
          include: {
            barcodes: true,
            prices: { where: { isActive: true } },
            inventoryBalances: { where: { storeId: actor.storeId } },
          },
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async create(actor: AuthenticatedUser, dto: CreateProductDto, ipAddress?: string) {
    const sku = dto.sku.trim().toUpperCase();
    const barcode = dto.barcode.trim();
    const minSellingPrice = dto.minSellingPrice ?? dto.sellingPrice;

    this.assertPricingValid(dto.sellingPrice, minSellingPrice);

    const category = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
    if (!category) throw new BadRequestException('Invalid categoryId');
    if (!category.isActive) {
      throw new BadRequestException('Category is deactivated and cannot be used for new products');
    }

    if (dto.brandId) {
      const brand = await this.prisma.brand.findUnique({ where: { id: dto.brandId } });
      if (!brand) throw new BadRequestException('Invalid brandId');
    }

    const [dupSku, dupBarcode] = await Promise.all([
      this.prisma.productVariant.findUnique({ where: { sku } }),
      this.prisma.barcode.findUnique({ where: { code: barcode } }),
    ]);

    if (dupSku) throw new ConflictException(`SKU "${sku}" is already in use`);
    if (dupBarcode) throw new ConflictException(`Barcode "${barcode}" is already in use`);

    let storeDefaultTaxRate = 0;
    if (dto.taxRate === undefined || dto.isTaxable === undefined) {
      if (this.prisma.storeSettings?.findUnique) {
        const settings = await this.prisma.storeSettings.findUnique({
          where: { storeId: actor.storeId },
          select: { defaultTaxRate: true },
        });
        storeDefaultTaxRate = Number(settings?.defaultTaxRate ?? 0);
      }
    }

    const resolvedTaxRate =
      dto.taxRate !== undefined
        ? dto.isTaxable === false
          ? 0
          : dto.taxRate
        : dto.isTaxable === false
        ? 0
        : storeDefaultTaxRate;
    const resolvedIsTaxable =
      dto.isTaxable !== undefined ? dto.isTaxable : resolvedTaxRate > 0;

    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          categoryId: dto.categoryId,
          brandId: dto.brandId,
          name: dto.name.trim(),
          nameAr: dto.nameAr.trim(),
          gender: dto.gender ?? 'UNISEX',
          description: dto.description?.trim(),
          purchaseCost: dto.purchaseCost,
          sellingPrice: dto.sellingPrice,
          minSellingPrice,
          reorderPoint: dto.reorderPoint ?? 3,
          taxRate: resolvedTaxRate,
          isTaxable: resolvedIsTaxable,
          ...(dto.imageUrl
            ? { images: { create: [{ url: dto.imageUrl.trim(), isPrimary: true }] } }
            : {}),
          variants: {
            create: [
              {
                sku,
                variantName: [dto.color, dto.size, dto.material, dto.model].filter(Boolean).join(' • ') || 'Standard',
                variantNameAr: [dto.color, dto.size, dto.material, dto.model].filter(Boolean).join(' • ') || 'قياسي',
                color: dto.color?.trim(),
                size: dto.size?.trim(),
                material: dto.material?.trim(),
                model: dto.model?.trim(),
                purchaseCost: dto.purchaseCost,
                sellingPrice: dto.sellingPrice,
                minSellingPrice,
                reorderPoint: dto.reorderPoint ?? 3,
                barcodes: { create: [{ code: barcode, isPrimary: true }] },
                prices: {
                  create: [
                    {
                      currency: 'EGP',
                      retailPrice: dto.sellingPrice,
                      isActive: true,
                    },
                  ],
                },
                inventoryBalances: {
                  create: [
                    {
                      storeId: actor.storeId,
                      quantity: 0,
                      reservedQty: 0,
                      damagedQty: 0,
                      quarantinedQty: 0,
                      averageCost: dto.purchaseCost,
                    },
                  ],
                },
              },
            ],
          },
        },
        include: {
          category: true,
          brand: true,
          images: true,
          variants: {
            include: {
              barcodes: true,
              prices: true,
              inventoryBalances: { where: { storeId: actor.storeId } },
            },
          },
        },
      });
      return product;
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PRODUCT_CREATED',
      entityType: 'Product',
      entityId: created.id,
      afterData: { sku, barcode, name: created.name, sellingPrice: dto.sellingPrice },
      ipAddress,
    });

    return created;
  }

  async update(actor: AuthenticatedUser, id: string, dto: UpdateProductDto, ipAddress?: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Product not found');

    const nextSelling = dto.sellingPrice ?? Number(existing.sellingPrice);
    const nextMin = dto.minSellingPrice ?? Number(existing.minSellingPrice);
    this.assertPricingValid(nextSelling, nextMin);

    // Moving a product to another category requires that category to exist and be active.
    // Keeping the current category (even if it was later deactivated) stays allowed.
    if (dto.categoryId && dto.categoryId !== existing.categoryId) {
      const target = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
      if (!target) throw new BadRequestException('Invalid categoryId');
      if (!target.isActive) {
        throw new BadRequestException('Category is deactivated and cannot be assigned to products');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.imageUrl?.trim()) {
        await tx.productImage.updateMany({
          where: { productId: id },
          data: { isPrimary: false },
        });
        await tx.productImage.create({
          data: { productId: id, url: dto.imageUrl.trim(), isPrimary: true },
        });
      }

      return tx.product.update({
        where: { id },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          ...(dto.nameAr ? { nameAr: dto.nameAr.trim() } : {}),
          ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
          ...(dto.brandId !== undefined ? { brandId: dto.brandId || null } : {}),
          ...(dto.gender ? { gender: dto.gender } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() } : {}),
          ...(dto.purchaseCost !== undefined ? { purchaseCost: dto.purchaseCost } : {}),
          ...(dto.sellingPrice !== undefined ? { sellingPrice: dto.sellingPrice } : {}),
          ...(dto.minSellingPrice !== undefined ? { minSellingPrice: dto.minSellingPrice } : {}),
          ...(dto.reorderPoint !== undefined ? { reorderPoint: dto.reorderPoint } : {}),
          ...(dto.taxRate !== undefined ? { taxRate: dto.taxRate } : {}),
          ...(dto.isTaxable !== undefined ? { isTaxable: dto.isTaxable } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: { category: true, brand: true, images: true, variants: true },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PRODUCT_UPDATED',
      entityType: 'Product',
      entityId: id,
      beforeData: { name: existing.name, sellingPrice: existing.sellingPrice },
      afterData: { name: updated.name, sellingPrice: updated.sellingPrice },
      ipAddress,
    });

    return updated;
  }

  async archive(actor: AuthenticatedUser, id: string, ipAddress?: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Product not found');

    const archived = await this.prisma.product.update({
      where: { id },
      data: { isArchived: true, isActive: false },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PRODUCT_ARCHIVED',
      entityType: 'Product',
      entityId: id,
      ipAddress,
    });

    return archived;
  }

  async addImage(productId: string, dto: AddProductImageDto) {
    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) throw new NotFoundException('Product not found');

    return this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) {
        await tx.productImage.updateMany({
          where: { productId },
          data: { isPrimary: false },
        });
      }
      return tx.productImage.create({
        data: { productId, url: dto.url.trim(), isPrimary: dto.isPrimary ?? false },
      });
    });
  }

  async removeImage(productId: string, imageId: string) {
    const img = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId },
    });
    if (!img) throw new NotFoundException('Product image not found');
    await this.prisma.productImage.delete({ where: { id: imageId } });
    return { deleted: true };
  }
}

