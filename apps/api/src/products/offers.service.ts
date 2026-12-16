import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Decimal, dMoney } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { CreateProductOfferDto } from './dto/offers.dto';

@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService
  ) {}

  private assertOwnerOnly(actor: AuthenticatedUser) {
    const allowed = actor.roles.includes('OWNER') || actor.roles.includes('SUPER_ADMIN');
    if (!allowed) {
      throw new ForbiddenException('Only the Store Owner can create or modify promotional offers');
    }
  }

  async listOffers(actor: AuthenticatedUser, includeExpired = false) {
    const now = new Date();
    const items = await this.prisma.productOffer.findMany({
      where: {
        storeId: actor.storeId,
        ...(includeExpired ? {} : { isActive: true, endsAt: { gte: now } }),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        variant: {
          include: {
            product: { include: { category: true } },
            prices: { where: { isActive: true }, orderBy: { effectiveAt: 'desc' }, take: 1 },
          },
        },
        createdBy: { select: { id: true, fullName: true, fullNameAr: true } },
      },
    });

    return {
      items: items.map((o) => ({
        id: o.id,
        variantId: o.variantId,
        sku: o.variant.sku,
        productId: o.variant.productId,
        productName: o.variant.product.name,
        productNameAr: o.variant.product.nameAr,
        title: o.title,
        originalPrice: Number(o.originalPrice),
        offerPrice: Number(o.offerPrice),
        discountPercent: o.discountPercent ? Number(o.discountPercent) : null,
        startsAt: o.startsAt,
        endsAt: o.endsAt,
        isActive: o.isActive && o.endsAt >= now,
        createdAt: o.createdAt,
      })),
    };
  }

  async createOffer(actor: AuthenticatedUser, dto: CreateProductOfferDto, ipAddress?: string) {
    this.assertOwnerOnly(actor);

    if (dto.discountPercent === undefined && dto.offerPrice === undefined) {
      throw new BadRequestException('Either discountPercent or offerPrice must be provided');
    }

    const variant = await this.prisma.productVariant.findUnique({
      where: { id: dto.variantId },
      include: {
        product: true,
        prices: { where: { isActive: true }, orderBy: { effectiveAt: 'desc' }, take: 1 },
      },
    });
    if (!variant || !variant.isActive || variant.product.isArchived) {
      throw new NotFoundException('Active product variant not found');
    }

    const originalPrice = dMoney(
      variant.prices[0]?.retailPrice?.toString() ??
        variant.sellingPrice?.toString() ??
        variant.product.sellingPrice.toString()
    );
    if (originalPrice.lte(0)) {
      throw new BadRequestException('Product has no valid retail selling price');
    }

    let offerPrice: Decimal;
    let discountPercent: Decimal;

    if (dto.offerPrice !== undefined) {
      offerPrice = dMoney(dto.offerPrice);
      if (offerPrice.gte(originalPrice)) {
        throw new BadRequestException('Offer price must be strictly lower than the regular selling price');
      }
      discountPercent = originalPrice
        .minus(offerPrice)
        .div(originalPrice)
        .mul(100)
        .toDecimalPlaces(2);
    } else {
      discountPercent = new Decimal(dto.discountPercent!).toDecimalPlaces(2);
      offerPrice = dMoney(originalPrice.mul(new Decimal(1).minus(discountPercent.div(100))));
      if (offerPrice.lte(0)) {
        throw new BadRequestException('Computed offer price must be greater than zero');
      }
    }

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
    let endsAt: Date;
    if (dto.endsAt) {
      endsAt = new Date(dto.endsAt);
    } else {
      const hours = dto.durationHours ?? 24;
      endsAt = new Date(startsAt.getTime() + hours * 3600_000);
    }

    if (endsAt <= startsAt) {
      throw new BadRequestException('Offer end time must be after start time');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      // Deactivate any prior active offer on this variant for this store
      await tx.productOffer.updateMany({
        where: { storeId: actor.storeId, variantId: variant.id, isActive: true },
        data: { isActive: false },
      });

      return tx.productOffer.create({
        data: {
          storeId: actor.storeId,
          variantId: variant.id,
          createdById: actor.id,
          title: dto.title?.trim() || null,
          originalPrice: originalPrice.toNumber(),
          offerPrice: offerPrice.toNumber(),
          discountPercent: discountPercent.toNumber(),
          startsAt,
          endsAt,
          isActive: true,
        },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PRODUCT_OFFER_CREATED',
      entityType: 'ProductOffer',
      entityId: created.id,
      afterData: {
        sku: variant.sku,
        originalPrice: originalPrice.toNumber(),
        offerPrice: offerPrice.toNumber(),
        discountPercent: discountPercent.toNumber(),
        endsAt: endsAt.toISOString(),
      },
      ipAddress,
    });

    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'OFFER_UPDATED',
      title: 'New Promotional Offer Active',
      titleAr: 'تم تفعيل عرض خصم جديد',
      message: `${variant.product.name} (-${discountPercent.toFixed(0)}%) -> ${offerPrice.toFixed(2)} EGP`,
      messageAr: `${variant.product.nameAr} (خصم ${discountPercent.toFixed(0)}%) ← ${offerPrice.toFixed(2)} ج.م`,
      amount: offerPrice.toNumber(),
      entityId: created.id,
      reference: variant.sku,
    });

    return {
      id: created.id,
      variantId: created.variantId,
      sku: variant.sku,
      productName: variant.product.name,
      productNameAr: variant.product.nameAr,
      title: created.title,
      originalPrice: originalPrice.toNumber(),
      offerPrice: offerPrice.toNumber(),
      discountPercent: discountPercent.toNumber(),
      startsAt: created.startsAt,
      endsAt: created.endsAt,
      isActive: created.isActive,
    };
  }

  async endOffer(actor: AuthenticatedUser, offerId: string, ipAddress?: string) {
    this.assertOwnerOnly(actor);

    const existing = await this.prisma.productOffer.findFirst({
      where: { id: offerId, storeId: actor.storeId },
      include: { variant: { include: { product: true } } },
    });
    if (!existing) throw new NotFoundException('Offer not found');

    const updated = await this.prisma.productOffer.update({
      where: { id: offerId },
      data: { isActive: false, endsAt: new Date() },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'PRODUCT_OFFER_ENDED',
      entityType: 'ProductOffer',
      entityId: offerId,
      ipAddress,
    });

    this.realtimeEvents?.emit({
      storeId: actor.storeId,
      type: 'OFFER_UPDATED',
      title: 'Promotional Offer Ended',
      titleAr: 'تم إنهاء العرض الترويجي',
      message: `${existing.variant.product.name} returned to regular price`,
      messageAr: `عاد سعر ${existing.variant.product.nameAr} للسعر الأصلي`,
      entityId: offerId,
      reference: existing.variant.sku,
    });

    return updated;
  }
}
