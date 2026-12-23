import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { CreateProductVariantDto, UpdateProductVariantDto } from './dto/products.dto';

@Injectable()
export class ProductVariantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService
  ) {}

  async createVariant(
    actor: AuthenticatedUser,
    productId: string,
    dto: CreateProductVariantDto,
    ipAddress?: string
  ) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    const sku = dto.sku.trim().toUpperCase();
    const barcode = dto.barcode.trim();

    const purchaseCost = dto.purchaseCost ?? Number(product.purchaseCost);
    const sellingPrice = dto.sellingPrice ?? Number(product.sellingPrice);
    const minSellingPrice = dto.minSellingPrice ?? Number(product.minSellingPrice);

    if (minSellingPrice > sellingPrice) {
      throw new BadRequestException('Minimum selling price cannot exceed selling price');
    }

    const [dupSku, dupBarcode] = await Promise.all([
      this.prisma.productVariant.findUnique({ where: { sku } }),
      this.prisma.barcode.findUnique({ where: { code: barcode } }),
    ]);

    if (dupSku) throw new ConflictException(`SKU "${sku}" is already in use`);
    if (dupBarcode) throw new ConflictException(`Barcode "${barcode}" is already in use`);

    const variant = await this.prisma.$transaction(async (tx) => {
      return tx.productVariant.create({
        data: {
          productId,
          sku,
          variantName: dto.variantName.trim(),
          variantNameAr: dto.variantNameAr.trim(),
          color: dto.color?.trim(),
          size: dto.size?.trim(),
          material: dto.material?.trim(),
          model: dto.model?.trim(),
          purchaseCost,
          sellingPrice,
          minSellingPrice,
          reorderPoint: dto.reorderPoint ?? product.reorderPoint,
          isActive: dto.isActive ?? true,
          barcodes: { create: [{ code: barcode, isPrimary: true }] },
          prices: {
            create: [{ currency: 'EGP', retailPrice: sellingPrice, isActive: true }],
          },
          inventoryBalances: {
            create: [
              {
                storeId: actor.storeId,
                quantity: 0,
                reservedQty: 0,
                damagedQty: 0,
                quarantinedQty: 0,
                averageCost: purchaseCost,
              },
            ],
          },
        },
        include: {
          barcodes: true,
          prices: true,
          inventoryBalances: { where: { storeId: actor.storeId } },
        },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PRODUCT_VARIANT_CREATED',
      entityType: 'ProductVariant',
      entityId: variant.id,
      afterData: { productId, sku, barcode },
      ipAddress,
    });

    return variant;
  }

  async updateVariant(
    actor: AuthenticatedUser,
    productId: string,
    variantId: string,
    dto: UpdateProductVariantDto,
    ipAddress?: string
  ) {
    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      include: {
        product: { include: { variants: { select: { id: true } } } },
        barcodes: true,
      },
    });
    if (!existing) throw new NotFoundException('Product variant not found');

    const nextSelling = dto.sellingPrice ?? Number(existing.sellingPrice ?? existing.product.sellingPrice);
    const existingMin = Number(existing.minSellingPrice ?? existing.product.minSellingPrice);
    let nextMin: number;
    let shouldPersistMin = dto.minSellingPrice !== undefined;

    if (dto.minSellingPrice !== undefined) {
      nextMin = dto.minSellingPrice;
      if (nextMin > nextSelling) {
        throw new BadRequestException('Minimum selling price cannot exceed selling price');
      }
    } else if (dto.sellingPrice !== undefined && nextSelling < existingMin) {
      nextMin = nextSelling;
      shouldPersistMin = true;
    } else {
      nextMin = existingMin;
      if (nextMin > nextSelling) {
        throw new BadRequestException('Minimum selling price cannot exceed selling price');
      }
    }

    let nextSku: string | undefined;
    if (dto.sku) {
      nextSku = dto.sku.trim().toUpperCase();
      if (nextSku !== existing.sku) {
        const dup = await this.prisma.productVariant.findUnique({ where: { sku: nextSku } });
        if (dup) throw new ConflictException(`SKU "${nextSku}" is already in use`);
      }
    }

    if (dto.barcode) {
      const cleanBarcode = dto.barcode.trim();
      const dupBar = await this.prisma.barcode.findUnique({ where: { code: cleanBarcode } });
      if (dupBar && dupBar.variantId !== variantId) {
        throw new ConflictException(`Barcode "${cleanBarcode}" is already in use`);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.barcode) {
        const cleanBarcode = dto.barcode.trim();
        const primary = existing.barcodes.find((b) => b.isPrimary);
        if (primary) {
          await tx.barcode.update({ where: { id: primary.id }, data: { code: cleanBarcode } });
        } else {
          await tx.barcode.create({ data: { variantId, code: cleanBarcode, isPrimary: true } });
        }
      }

      if (dto.imageUrl?.trim() && tx.productImage?.updateMany && tx.productImage?.create) {
        await tx.productImage.updateMany({
          where: { productId },
          data: { isPrimary: false },
        });
        await tx.productImage.create({
          data: { productId, url: dto.imageUrl.trim(), isPrimary: true },
        });
      }

      // Always synchronize active ProductPrice row when sellingPrice is edited
      if (dto.sellingPrice !== undefined) {
        const nowTs = new Date();
        const activePrices = tx.productPrice?.findMany
          ? await tx.productPrice.findMany({
              where: { variantId, isActive: true },
              select: { id: true },
            })
          : [];
        if (activePrices.length > 0 && tx.productPrice?.updateMany) {
          await tx.productPrice.updateMany({
            where: { variantId, isActive: true },
            data: { retailPrice: dto.sellingPrice, effectiveAt: nowTs },
          });
        } else if (tx.productPrice?.create) {
          await tx.productPrice.create({
            data: {
              variantId,
              currency: 'EGP',
              retailPrice: dto.sellingPrice,
              effectiveAt: nowTs,
              isActive: true,
            },
          });
        }
      }

      // For single-variant products, sync shared fields back to parent Product so ProductsModule stays in sync
      const isSingleVariant = (existing.product.variants?.length ?? 1) <= 1;
      if (isSingleVariant) {
        const productSyncData: Record<string, unknown> = {};
        if (dto.purchaseCost !== undefined) productSyncData.purchaseCost = dto.purchaseCost;
        if (dto.sellingPrice !== undefined) productSyncData.sellingPrice = dto.sellingPrice;
        if (shouldPersistMin) productSyncData.minSellingPrice = nextMin;
        if (dto.reorderPoint !== undefined) productSyncData.reorderPoint = dto.reorderPoint;

        if (Object.keys(productSyncData).length > 0 && tx.product?.update) {
          await tx.product.update({
            where: { id: productId },
            data: productSyncData,
          });
        }
      }

      return tx.productVariant.update({
        where: { id: variantId },
        data: {
          ...(nextSku ? { sku: nextSku } : {}),
          ...(dto.variantName ? { variantName: dto.variantName.trim() } : {}),
          ...(dto.variantNameAr ? { variantNameAr: dto.variantNameAr.trim() } : {}),
          ...(dto.color !== undefined ? { color: dto.color?.trim() } : {}),
          ...(dto.size !== undefined ? { size: dto.size?.trim() } : {}),
          ...(dto.material !== undefined ? { material: dto.material?.trim() } : {}),
          ...(dto.model !== undefined ? { model: dto.model?.trim() } : {}),
          ...(dto.purchaseCost !== undefined ? { purchaseCost: dto.purchaseCost } : {}),
          ...(dto.sellingPrice !== undefined ? { sellingPrice: dto.sellingPrice } : {}),
          ...(shouldPersistMin ? { minSellingPrice: nextMin } : {}),
          ...(dto.reorderPoint !== undefined ? { reorderPoint: dto.reorderPoint } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: {
          barcodes: true,
          prices: { where: { isActive: true }, orderBy: { effectiveAt: 'desc' } },
        },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PRODUCT_VARIANT_UPDATED',
      entityType: 'ProductVariant',
      entityId: variantId,
      afterData: { sku: updated.sku, sellingPrice: nextSelling },
      ipAddress,
    });

    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'PRODUCT_UPDATED',
      title: 'Product Variant Updated',
      titleAr: 'تم تحديث الصنف',
      message: `${existing.product.name} (${updated.sku}) — ${nextSelling.toFixed(2)} EGP`,
      messageAr: `${existing.product.nameAr} (${updated.sku}) — ${nextSelling.toFixed(2)} ج.م`,
      amount: nextSelling,
      entityId: updated.id,
      reference: productId,
      meta: {
        productId,
        variantId: updated.id,
        name: existing.product.name,
        nameAr: existing.product.nameAr,
        sellingPrice: nextSelling,
      },
    });

    return updated;
  }
}

