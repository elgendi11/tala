import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { BannerDestinationType, BannerPlacement, Prisma, PublishStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateBannerDto,
  CreateCollectionDto,
  CreateStoryGroupDto,
  CreateStoryItemDto,
  ReorderIdsDto,
  UpdateBannerDto,
  UpdateCollectionDto,
  UpdateStoryGroupDto,
  UpdateStoryItemDto,
  UpdateWebsiteSettingsDto,
  UpsertCategoryMetaDto,
  UpsertProductMetaDto,
} from './dto/website.dto';
import { WebsiteRevalidationService } from './website-revalidation.service';
import {
  assertSafeWebsiteUrl,
  normalizeSlug,
  sanitizePlainText,
  signWebsitePreviewToken,
} from './website-security.util';

@Injectable()
export class AdminWebsiteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly revalidationService: WebsiteRevalidationService
  ) {}

  private validateScheduleDates(publishAt?: string | null, expiresAt?: string | null) {
    if (publishAt && expiresAt) {
      const p = new Date(publishAt);
      const e = new Date(expiresAt);
      if (e <= p) {
        throw new BadRequestException('Expiration time must be later than publish time');
      }
    }
  }

  private validateDestination(
    type: BannerDestinationType | undefined,
    ref: string | undefined
  ): string | undefined {
    if (!ref) return undefined;
    if (type === BannerDestinationType.EXTERNAL_URL) {
      return assertSafeWebsiteUrl(ref, { allowRelativeMedia: false });
    }
    if (type === BannerDestinationType.INTERNAL_PAGE) {
      return assertSafeWebsiteUrl(ref, { allowInternalPage: true, allowRelativeMedia: false });
    }
    return sanitizePlainText(ref);
  }

  async getOverview(actor: AuthenticatedUser) {
    const now = new Date();
    const [
      settings,
      activeMainBanners,
      activeSideBanners,
      publishedStoryGroups,
      publishedStoryItems,
      visibleCategories,
      publishedProducts,
      activeCollections,
    ] = await this.prisma.$transaction([
      this.prisma.websiteSettings.findUnique({ where: { storeId: actor.storeId } }),
      this.prisma.websiteBanner.count({
        where: { storeId: actor.storeId, placement: BannerPlacement.HERO, status: PublishStatus.PUBLISHED },
      }),
      this.prisma.websiteBanner.count({
        where: {
          storeId: actor.storeId,
          placement: { in: [BannerPlacement.SIDE_1, BannerPlacement.SIDE_2] },
          status: PublishStatus.PUBLISHED,
        },
      }),
      this.prisma.websiteStoryGroup.count({
        where: {
          storeId: actor.storeId,
          status: PublishStatus.PUBLISHED,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      this.prisma.websiteStoryItem.count({
        where: {
          group: { storeId: actor.storeId },
          status: PublishStatus.PUBLISHED,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      this.prisma.websiteCategoryMeta.count({ where: { isVisible: true } }),
      this.prisma.websiteProductMeta.count({ where: { isPublished: true } }),
      this.prisma.websiteCollection.count({
        where: { storeId: actor.storeId, status: PublishStatus.PUBLISHED },
      }),
    ]);

    return {
      isLive: settings?.isLive ?? false,
      enablePublicAvailability: settings?.enablePublicAvailability ?? true,
      activeMainBanners,
      activeSideBanners,
      publishedStoryGroups,
      publishedStoryItems,
      visibleCategories,
      publishedProducts,
      activeCollections,
    };
  }

  async getSettings(actor: AuthenticatedUser) {
    const existing = await this.prisma.websiteSettings.findUnique({
      where: { storeId: actor.storeId },
    });
    if (existing) return existing;
    return this.prisma.websiteSettings.create({
      data: {
        storeId: actor.storeId,
        homepageSections: [
          { key: 'hero', enabled: true, title: 'Campaigns', titleAr: 'الحملات الرئيسية' },
          { key: 'stories', enabled: true, title: 'Stories', titleAr: 'القصص' },
          { key: 'categories', enabled: true, title: 'Categories', titleAr: 'الفئات' },
          { key: 'newArrivals', enabled: true, title: 'New Arrivals', titleAr: 'وصل حديثاً' },
          { key: 'collections', enabled: true, title: 'Collections', titleAr: 'المجموعات' },
          { key: 'featuredProducts', enabled: true, title: 'Featured Pieces', titleAr: 'قطع مختارة' },
        ],
      },
    });
  }

  async updateSettings(actor: AuthenticatedUser, dto: UpdateWebsiteSettingsDto, ip?: string) {
    const safeSocial: Record<string, string> | undefined = dto.socialLinks
      ? Object.fromEntries(
          Object.entries(dto.socialLinks)
            .slice(0, 10)
            .map(([k, v]) => [
              sanitizePlainText(k) || 'link',
              assertSafeWebsiteUrl(v, { allowRelativeMedia: false }) || '',
            ])
            .filter(([, v]) => Boolean(v))
        )
      : undefined;

    const data = {
      ...(dto.isLive !== undefined ? { isLive: dto.isLive } : {}),
      ...(dto.enablePublicAvailability !== undefined
        ? { enablePublicAvailability: dto.enablePublicAvailability }
        : {}),
      ...(dto.siteName !== undefined ? { siteName: sanitizePlainText(dto.siteName) } : {}),
      ...(dto.siteNameAr !== undefined ? { siteNameAr: sanitizePlainText(dto.siteNameAr) } : {}),
      ...(dto.logoUrl !== undefined ? { logoUrl: assertSafeWebsiteUrl(dto.logoUrl) ?? null } : {}),
      ...(dto.faviconUrl !== undefined ? { faviconUrl: assertSafeWebsiteUrl(dto.faviconUrl) ?? null } : {}),
      ...(dto.defaultLang !== undefined ? { defaultLang: dto.defaultLang } : {}),
      ...(dto.contactPhone !== undefined ? { contactPhone: sanitizePlainText(dto.contactPhone) } : {}),
      ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail.trim() } : {}),
      ...(dto.storeAddress !== undefined ? { storeAddress: sanitizePlainText(dto.storeAddress) } : {}),
      ...(dto.storeAddressAr !== undefined ? { storeAddressAr: sanitizePlainText(dto.storeAddressAr) } : {}),
      ...(safeSocial !== undefined ? { socialLinks: safeSocial } : {}),
      ...(dto.defaultSeoTitle !== undefined ? { defaultSeoTitle: sanitizePlainText(dto.defaultSeoTitle) } : {}),
      ...(dto.defaultSeoTitleAr !== undefined ? { defaultSeoTitleAr: sanitizePlainText(dto.defaultSeoTitleAr) } : {}),
      ...(dto.defaultSeoDescription !== undefined
        ? { defaultSeoDescription: sanitizePlainText(dto.defaultSeoDescription) }
        : {}),
      ...(dto.defaultSeoDescriptionAr !== undefined
        ? { defaultSeoDescriptionAr: sanitizePlainText(dto.defaultSeoDescriptionAr) }
        : {}),
      ...(dto.homepageSections !== undefined
        ? { homepageSections: dto.homepageSections as unknown as Prisma.InputJsonValue }
        : {}),
    };

    const updated = await this.prisma.websiteSettings.upsert({
      where: { storeId: actor.storeId },
      create: { storeId: actor.storeId, ...data },
      update: data,
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_SETTINGS_UPDATED',
      entityType: 'WebsiteSettings',
      entityId: updated.id,
      afterData: { isLive: updated.isLive, enablePublicAvailability: updated.enablePublicAvailability },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'settings', 'products']);
    return updated;
  }

  async listBanners(actor: AuthenticatedUser, placement?: BannerPlacement) {
    return this.prisma.websiteBanner.findMany({
      where: { storeId: actor.storeId, ...(placement ? { placement } : {}) },
      orderBy: [{ placement: 'asc' }, { displayOrder: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async createBanner(actor: AuthenticatedUser, dto: CreateBannerDto, ip?: string) {
    this.validateScheduleDates(dto.publishAt, dto.expiresAt);
    const created = await this.prisma.websiteBanner.create({
      data: {
        storeId: actor.storeId,
        placement: dto.placement,
        status: dto.status ?? PublishStatus.DRAFT,
        desktopImageUrl: assertSafeWebsiteUrl(dto.desktopImageUrl)!,
        tabletImageUrl: assertSafeWebsiteUrl(dto.tabletImageUrl),
        mobileImageUrl: assertSafeWebsiteUrl(dto.mobileImageUrl),
        videoUrl: assertSafeWebsiteUrl(dto.videoUrl),
        headline: sanitizePlainText(dto.headline),
        headlineAr: sanitizePlainText(dto.headlineAr),
        subtitle: sanitizePlainText(dto.subtitle),
        subtitleAr: sanitizePlainText(dto.subtitleAr),
        description: sanitizePlainText(dto.description),
        descriptionAr: sanitizePlainText(dto.descriptionAr),
        ctaLabel: sanitizePlainText(dto.ctaLabel),
        ctaLabelAr: sanitizePlainText(dto.ctaLabelAr),
        destinationType: dto.destinationType ?? BannerDestinationType.NEW_ARRIVALS,
        destinationRef: this.validateDestination(dto.destinationType, dto.destinationRef),
        displayOrder: dto.displayOrder ?? 0,
        autoplay: dto.autoplay ?? true,
        durationMs: dto.durationMs ?? 5500,
        transitionStyle: dto.transitionStyle ?? 'CURTAIN_CROSSFADE',
        publishAt: dto.publishAt ? new Date(dto.publishAt) : null,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_BANNER_CREATED',
      entityType: 'WebsiteBanner',
      entityId: created.id,
      afterData: { placement: created.placement, status: created.status },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'banners']);
    return created;
  }

  async updateBanner(actor: AuthenticatedUser, id: string, dto: UpdateBannerDto, ip?: string) {
    const existing = await this.prisma.websiteBanner.findFirst({
      where: { id, storeId: actor.storeId },
    });
    if (!existing) throw new NotFoundException('Banner not found');
    this.validateScheduleDates(
      dto.publishAt === undefined ? existing.publishAt?.toISOString() : dto.publishAt,
      dto.expiresAt === undefined ? existing.expiresAt?.toISOString() : dto.expiresAt
    );

    const destType = dto.destinationType ?? existing.destinationType;
    const updated = await this.prisma.websiteBanner.update({
      where: { id },
      data: {
        ...(dto.placement !== undefined ? { placement: dto.placement } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.desktopImageUrl !== undefined
          ? { desktopImageUrl: assertSafeWebsiteUrl(dto.desktopImageUrl)! }
          : {}),
        ...(dto.tabletImageUrl !== undefined
          ? { tabletImageUrl: assertSafeWebsiteUrl(dto.tabletImageUrl) ?? null }
          : {}),
        ...(dto.mobileImageUrl !== undefined
          ? { mobileImageUrl: assertSafeWebsiteUrl(dto.mobileImageUrl) ?? null }
          : {}),
        ...(dto.videoUrl !== undefined ? { videoUrl: assertSafeWebsiteUrl(dto.videoUrl) ?? null } : {}),
        ...(dto.headline !== undefined ? { headline: sanitizePlainText(dto.headline) } : {}),
        ...(dto.headlineAr !== undefined ? { headlineAr: sanitizePlainText(dto.headlineAr) } : {}),
        ...(dto.subtitle !== undefined ? { subtitle: sanitizePlainText(dto.subtitle) } : {}),
        ...(dto.subtitleAr !== undefined ? { subtitleAr: sanitizePlainText(dto.subtitleAr) } : {}),
        ...(dto.description !== undefined ? { description: sanitizePlainText(dto.description) } : {}),
        ...(dto.descriptionAr !== undefined ? { descriptionAr: sanitizePlainText(dto.descriptionAr) } : {}),
        ...(dto.ctaLabel !== undefined ? { ctaLabel: sanitizePlainText(dto.ctaLabel) } : {}),
        ...(dto.ctaLabelAr !== undefined ? { ctaLabelAr: sanitizePlainText(dto.ctaLabelAr) } : {}),
        ...(dto.destinationType !== undefined ? { destinationType: dto.destinationType } : {}),
        ...(dto.destinationRef !== undefined
          ? { destinationRef: this.validateDestination(destType, dto.destinationRef) ?? null }
          : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        ...(dto.autoplay !== undefined ? { autoplay: dto.autoplay } : {}),
        ...(dto.durationMs !== undefined ? { durationMs: dto.durationMs } : {}),
        ...(dto.transitionStyle !== undefined ? { transitionStyle: dto.transitionStyle } : {}),
        ...(dto.publishAt !== undefined ? { publishAt: dto.publishAt ? new Date(dto.publishAt) : null } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null } : {}),
      },
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_BANNER_UPDATED',
      entityType: 'WebsiteBanner',
      entityId: id,
      afterData: { status: updated.status, placement: updated.placement },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'banners']);
    return updated;
  }

  async reorderBanners(actor: AuthenticatedUser, dto: ReorderIdsDto, ip?: string) {
    await this.prisma.$transaction(
      dto.ids.map((id, idx) =>
        this.prisma.websiteBanner.updateMany({
          where: { id, storeId: actor.storeId },
          data: { displayOrder: idx },
        })
      )
    );
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_BANNERS_REORDERED',
      entityType: 'WebsiteBanner',
      afterData: { ids: dto.ids },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'banners']);
    return { reordered: dto.ids.length };
  }

  async deleteBanner(actor: AuthenticatedUser, id: string, ip?: string) {
    const existing = await this.prisma.websiteBanner.findFirst({ where: { id, storeId: actor.storeId } });
    if (!existing) throw new NotFoundException('Banner not found');
    await this.prisma.websiteBanner.delete({ where: { id } });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_BANNER_DELETED',
      entityType: 'WebsiteBanner',
      entityId: id,
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'banners']);
    return { deleted: true };
  }

  async listStoryGroups(actor: AuthenticatedUser) {
    return this.prisma.websiteStoryGroup.findMany({
      where: { storeId: actor.storeId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      include: { items: { orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }] } },
    });
  }

  async createStoryGroup(actor: AuthenticatedUser, dto: CreateStoryGroupDto, ip?: string) {
    this.validateScheduleDates(dto.publishAt, dto.expiresAt);
    const created = await this.prisma.websiteStoryGroup.create({
      data: {
        storeId: actor.storeId,
        title: sanitizePlainText(dto.title)!,
        titleAr: sanitizePlainText(dto.titleAr)!,
        coverImageUrl: assertSafeWebsiteUrl(dto.coverImageUrl)!,
        status: dto.status ?? PublishStatus.DRAFT,
        displayOrder: dto.displayOrder ?? 0,
        publishAt: dto.publishAt ? new Date(dto.publishAt) : null,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_STORY_GROUP_CREATED',
      entityType: 'WebsiteStoryGroup',
      entityId: created.id,
      afterData: { title: created.title, status: created.status },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'stories']);
    return created;
  }

  async updateStoryGroup(actor: AuthenticatedUser, id: string, dto: UpdateStoryGroupDto, ip?: string) {
    const existing = await this.prisma.websiteStoryGroup.findFirst({ where: { id, storeId: actor.storeId } });
    if (!existing) throw new NotFoundException('Story group not found');
    const updated = await this.prisma.websiteStoryGroup.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: sanitizePlainText(dto.title) } : {}),
        ...(dto.titleAr !== undefined ? { titleAr: sanitizePlainText(dto.titleAr) } : {}),
        ...(dto.coverImageUrl !== undefined ? { coverImageUrl: assertSafeWebsiteUrl(dto.coverImageUrl)! } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        ...(dto.publishAt !== undefined ? { publishAt: dto.publishAt ? new Date(dto.publishAt) : null } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null } : {}),
      },
    });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_STORY_GROUP_UPDATED',
      entityType: 'WebsiteStoryGroup',
      entityId: id,
      afterData: { status: updated.status },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'stories']);
    return updated;
  }

  async createStoryItem(actor: AuthenticatedUser, groupId: string, dto: CreateStoryItemDto, ip?: string) {
    const group = await this.prisma.websiteStoryGroup.findFirst({ where: { id: groupId, storeId: actor.storeId } });
    if (!group) throw new NotFoundException('Story group not found');
    this.validateScheduleDates(dto.publishAt, dto.expiresAt);

    const created = await this.prisma.websiteStoryItem.create({
      data: {
        groupId,
        mediaType: dto.mediaType,
        mediaUrl: assertSafeWebsiteUrl(dto.mediaUrl)!,
        thumbnailUrl: assertSafeWebsiteUrl(dto.thumbnailUrl),
        durationMs: dto.durationMs ?? 5000,
        displayOrder: dto.displayOrder ?? 0,
        title: sanitizePlainText(dto.title),
        titleAr: sanitizePlainText(dto.titleAr),
        description: sanitizePlainText(dto.description),
        descriptionAr: sanitizePlainText(dto.descriptionAr),
        ctaLabel: sanitizePlainText(dto.ctaLabel),
        ctaLabelAr: sanitizePlainText(dto.ctaLabelAr),
        destinationType: dto.destinationType,
        destinationRef: this.validateDestination(dto.destinationType, dto.destinationRef),
        status: dto.status ?? PublishStatus.DRAFT,
        publishAt: dto.publishAt ? new Date(dto.publishAt) : null,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_STORY_ITEM_CREATED',
      entityType: 'WebsiteStoryItem',
      entityId: created.id,
      afterData: { groupId, mediaType: created.mediaType, status: created.status },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'stories']);
    return created;
  }

  async updateStoryItem(
    actor: AuthenticatedUser,
    groupId: string,
    itemId: string,
    dto: UpdateStoryItemDto,
    ip?: string
  ) {
    const existing = await this.prisma.websiteStoryItem.findFirst({
      where: { id: itemId, groupId, group: { storeId: actor.storeId } },
    });
    if (!existing) throw new NotFoundException('Story item not found');
    const destType = dto.destinationType ?? existing.destinationType ?? undefined;

    const updated = await this.prisma.websiteStoryItem.update({
      where: { id: itemId },
      data: {
        ...(dto.mediaType !== undefined ? { mediaType: dto.mediaType } : {}),
        ...(dto.mediaUrl !== undefined ? { mediaUrl: assertSafeWebsiteUrl(dto.mediaUrl)! } : {}),
        ...(dto.thumbnailUrl !== undefined
          ? { thumbnailUrl: assertSafeWebsiteUrl(dto.thumbnailUrl) ?? null }
          : {}),
        ...(dto.durationMs !== undefined ? { durationMs: dto.durationMs } : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        ...(dto.title !== undefined ? { title: sanitizePlainText(dto.title) } : {}),
        ...(dto.titleAr !== undefined ? { titleAr: sanitizePlainText(dto.titleAr) } : {}),
        ...(dto.description !== undefined ? { description: sanitizePlainText(dto.description) } : {}),
        ...(dto.descriptionAr !== undefined ? { descriptionAr: sanitizePlainText(dto.descriptionAr) } : {}),
        ...(dto.ctaLabel !== undefined ? { ctaLabel: sanitizePlainText(dto.ctaLabel) } : {}),
        ...(dto.ctaLabelAr !== undefined ? { ctaLabelAr: sanitizePlainText(dto.ctaLabelAr) } : {}),
        ...(dto.destinationType !== undefined ? { destinationType: dto.destinationType } : {}),
        ...(dto.destinationRef !== undefined
          ? { destinationRef: this.validateDestination(destType, dto.destinationRef) ?? null }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.publishAt !== undefined ? { publishAt: dto.publishAt ? new Date(dto.publishAt) : null } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null } : {}),
      },
    });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_STORY_ITEM_UPDATED',
      entityType: 'WebsiteStoryItem',
      entityId: itemId,
      afterData: { status: updated.status },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'stories']);
    return updated;
  }

  async deleteStoryItem(actor: AuthenticatedUser, groupId: string, itemId: string, ip?: string) {
    const existing = await this.prisma.websiteStoryItem.findFirst({
      where: { id: itemId, groupId, group: { storeId: actor.storeId } },
    });
    if (!existing) throw new NotFoundException('Story item not found');
    await this.prisma.websiteStoryItem.delete({ where: { id: itemId } });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_STORY_ITEM_DELETED',
      entityType: 'WebsiteStoryItem',
      entityId: itemId,
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'stories']);
    return { deleted: true };
  }

  async listCategories() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { websiteMeta: true },
    });
  }

  async upsertCategoryMeta(
    actor: AuthenticatedUser,
    categoryId: string,
    dto: UpsertCategoryMetaDto,
    ip?: string
  ) {
    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) throw new NotFoundException('Category not found');

    const slug = normalizeSlug(dto.slug || category.code);
    const data = {
      ...(dto.isVisible !== undefined ? { isVisible: dto.isVisible } : {}),
      ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
      slug,
      ...(dto.displayName !== undefined ? { displayName: sanitizePlainText(dto.displayName) } : {}),
      ...(dto.displayNameAr !== undefined ? { displayNameAr: sanitizePlainText(dto.displayNameAr) } : {}),
      ...(dto.description !== undefined ? { description: sanitizePlainText(dto.description) } : {}),
      ...(dto.descriptionAr !== undefined ? { descriptionAr: sanitizePlainText(dto.descriptionAr) } : {}),
      ...(dto.coverImageUrl !== undefined
        ? { coverImageUrl: assertSafeWebsiteUrl(dto.coverImageUrl) ?? null }
        : {}),
      ...(dto.mobileImageUrl !== undefined
        ? { mobileImageUrl: assertSafeWebsiteUrl(dto.mobileImageUrl) ?? null }
        : {}),
      ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
      ...(dto.seoTitle !== undefined ? { seoTitle: sanitizePlainText(dto.seoTitle) } : {}),
      ...(dto.seoTitleAr !== undefined ? { seoTitleAr: sanitizePlainText(dto.seoTitleAr) } : {}),
      ...(dto.seoDescription !== undefined ? { seoDescription: sanitizePlainText(dto.seoDescription) } : {}),
      ...(dto.seoDescriptionAr !== undefined
        ? { seoDescriptionAr: sanitizePlainText(dto.seoDescriptionAr) }
        : {}),
    };

    const saved = await this.prisma.websiteCategoryMeta.upsert({
      where: { categoryId },
      create: { categoryId, ...data },
      update: data,
    });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_CATEGORY_META_SAVED',
      entityType: 'WebsiteCategoryMeta',
      entityId: saved.id,
      afterData: { categoryId, isVisible: saved.isVisible, slug: saved.slug },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'categories', 'products']);
    return saved;
  }

  async listProducts() {
    return this.prisma.product.findMany({
      where: { isArchived: false },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        nameAr: true,
        sellingPrice: true,
        isActive: true,
        category: { select: { id: true, name: true, nameAr: true, code: true } },
        images: { select: { url: true, isPrimary: true } },
        websiteMeta: true,
      },
    });
  }

  async upsertProductMeta(
    actor: AuthenticatedUser,
    productId: string,
    dto: UpsertProductMetaDto,
    ip?: string
  ) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    const slug = normalizeSlug(dto.slug || `${product.name}-${productId.slice(0, 6)}`);
    const safeGallery = dto.galleryUrls
      ? dto.galleryUrls
          .map((u) => assertSafeWebsiteUrl(u))
          .filter((u): u is string => Boolean(u))
      : undefined;

    const data = {
      ...(dto.isPublished !== undefined ? { isPublished: dto.isPublished } : {}),
      ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
      ...(dto.isNewArrival !== undefined ? { isNewArrival: dto.isNewArrival } : {}),
      ...(dto.showPrice !== undefined ? { showPrice: dto.showPrice } : {}),
      ...(dto.showAvailability !== undefined ? { showAvailability: dto.showAvailability } : {}),
      slug,
      ...(dto.displayName !== undefined ? { displayName: sanitizePlainText(dto.displayName) } : {}),
      ...(dto.displayNameAr !== undefined ? { displayNameAr: sanitizePlainText(dto.displayNameAr) } : {}),
      ...(dto.description !== undefined ? { description: sanitizePlainText(dto.description) } : {}),
      ...(dto.descriptionAr !== undefined ? { descriptionAr: sanitizePlainText(dto.descriptionAr) } : {}),
      ...(safeGallery !== undefined ? { galleryUrls: safeGallery } : {}),
      ...(dto.seoTitle !== undefined ? { seoTitle: sanitizePlainText(dto.seoTitle) } : {}),
      ...(dto.seoTitleAr !== undefined ? { seoTitleAr: sanitizePlainText(dto.seoTitleAr) } : {}),
      ...(dto.seoDescription !== undefined ? { seoDescription: sanitizePlainText(dto.seoDescription) } : {}),
      ...(dto.seoDescriptionAr !== undefined
        ? { seoDescriptionAr: sanitizePlainText(dto.seoDescriptionAr) }
        : {}),
    };

    const saved = await this.prisma.websiteProductMeta.upsert({
      where: { productId },
      create: { productId, ...data },
      update: data,
    });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_PRODUCT_META_SAVED',
      entityType: 'WebsiteProductMeta',
      entityId: saved.id,
      afterData: { productId, isPublished: saved.isPublished, slug: saved.slug },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'products', 'collections']);
    return saved;
  }

  async listCollections(actor: AuthenticatedUser) {
    return this.prisma.websiteCollection.findMany({
      where: { storeId: actor.storeId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        products: {
          orderBy: { displayOrder: 'asc' },
          include: { product: { select: { id: true, name: true, nameAr: true } } },
        },
      },
    });
  }

  async createCollection(actor: AuthenticatedUser, dto: CreateCollectionDto, ip?: string) {
    this.validateScheduleDates(dto.publishAt, dto.expiresAt);
    const slug = normalizeSlug(dto.slug || dto.title);
    const created = await this.prisma.websiteCollection.create({
      data: {
        storeId: actor.storeId,
        slug,
        title: sanitizePlainText(dto.title)!,
        titleAr: sanitizePlainText(dto.titleAr)!,
        description: sanitizePlainText(dto.description),
        descriptionAr: sanitizePlainText(dto.descriptionAr),
        coverImageUrl: assertSafeWebsiteUrl(dto.coverImageUrl),
        status: dto.status ?? PublishStatus.DRAFT,
        displayOrder: dto.displayOrder ?? 0,
        publishAt: dto.publishAt ? new Date(dto.publishAt) : null,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        seoTitle: sanitizePlainText(dto.seoTitle),
        seoTitleAr: sanitizePlainText(dto.seoTitleAr),
        seoDescription: sanitizePlainText(dto.seoDescription),
        seoDescriptionAr: sanitizePlainText(dto.seoDescriptionAr),
        ...(dto.productIds?.length
          ? {
              products: {
                create: dto.productIds.map((pid, idx) => ({ productId: pid, displayOrder: idx })),
              },
            }
          : {}),
      },
    });
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_COLLECTION_CREATED',
      entityType: 'WebsiteCollection',
      entityId: created.id,
      afterData: { slug: created.slug, status: created.status },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'collections']);
    return created;
  }

  async updateCollection(actor: AuthenticatedUser, id: string, dto: UpdateCollectionDto, ip?: string) {
    const existing = await this.prisma.websiteCollection.findFirst({ where: { id, storeId: actor.storeId } });
    if (!existing) throw new NotFoundException('Collection not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.productIds) {
        await tx.websiteCollectionProduct.deleteMany({ where: { collectionId: id } });
      }
      return tx.websiteCollection.update({
        where: { id },
        data: {
          ...(dto.slug !== undefined ? { slug: normalizeSlug(dto.slug) } : {}),
          ...(dto.title !== undefined ? { title: sanitizePlainText(dto.title) } : {}),
          ...(dto.titleAr !== undefined ? { titleAr: sanitizePlainText(dto.titleAr) } : {}),
          ...(dto.description !== undefined ? { description: sanitizePlainText(dto.description) } : {}),
          ...(dto.descriptionAr !== undefined ? { descriptionAr: sanitizePlainText(dto.descriptionAr) } : {}),
          ...(dto.coverImageUrl !== undefined
            ? { coverImageUrl: assertSafeWebsiteUrl(dto.coverImageUrl) ?? null }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
          ...(dto.publishAt !== undefined ? { publishAt: dto.publishAt ? new Date(dto.publishAt) : null } : {}),
          ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null } : {}),
          ...(dto.seoTitle !== undefined ? { seoTitle: sanitizePlainText(dto.seoTitle) } : {}),
          ...(dto.seoTitleAr !== undefined ? { seoTitleAr: sanitizePlainText(dto.seoTitleAr) } : {}),
          ...(dto.seoDescription !== undefined ? { seoDescription: sanitizePlainText(dto.seoDescription) } : {}),
          ...(dto.seoDescriptionAr !== undefined
            ? { seoDescriptionAr: sanitizePlainText(dto.seoDescriptionAr) }
            : {}),
          ...(dto.productIds
            ? {
                products: {
                  create: dto.productIds.map((pid, idx) => ({ productId: pid, displayOrder: idx })),
                },
              }
            : {}),
        },
      });
    });

    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_COLLECTION_UPDATED',
      entityType: 'WebsiteCollection',
      entityId: id,
      afterData: { status: updated.status },
      ipAddress: ip,
    });
    void this.revalidationService.revalidateTags(['homepage', 'collections']);
    return updated;
  }

  async createPreviewToken(actor: AuthenticatedUser, ip?: string) {
    const signed = signWebsitePreviewToken(actor.storeId, actor.id, 900);
    await this.auditService.log({
      storeId: actor.storeId,
      userId: actor.id,
      action: 'WEBSITE_PREVIEW_TOKEN_ISSUED',
      entityType: 'WebsiteSettings',
      afterData: { expiresAt: signed.expiresAt },
      ipAddress: ip,
    });
    return signed;
  }
}
