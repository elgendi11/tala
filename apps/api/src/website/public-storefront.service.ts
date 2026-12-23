import { Injectable, NotFoundException } from '@nestjs/common';
import { BannerPlacement, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  PublicBannersQueryDto,
  PublicProductsQueryDto,
  PublicSearchQueryDto,
} from './dto/website.dto';
import { verifyWebsitePreviewToken } from './website-security.util';

export type PublicAvailability = 'AVAILABLE' | 'UNAVAILABLE' | null;

@Injectable()
export class PublicStorefrontService {
  constructor(private readonly prisma: PrismaService) {}

  private activeWindowFilter(now: Date, includeDraftPreview = false): Prisma.WebsiteBannerWhereInput {
    if (includeDraftPreview) {
      return { status: { in: ['DRAFT', 'SCHEDULED', 'PUBLISHED'] } };
    }
    return {
      status: 'PUBLISHED',
      AND: [
        { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      ],
    };
  }

  private async resolveStoreContext(storeIdOverride?: string) {
    if (storeIdOverride) {
      const settings = await this.prisma.websiteSettings.findUnique({
        where: { storeId: storeIdOverride },
        select: {
          storeId: true,
          isLive: true,
          enablePublicAvailability: true,
          siteName: true,
          siteNameAr: true,
          logoUrl: true,
          faviconUrl: true,
          defaultLang: true,
          contactPhone: true,
          contactEmail: true,
          storeAddress: true,
          storeAddressAr: true,
          socialLinks: true,
          defaultSeoTitle: true,
          defaultSeoTitleAr: true,
          defaultSeoDescription: true,
          defaultSeoDescriptionAr: true,
          homepageSections: true,
        },
      });
      if (settings) return settings;
    }

    const firstSettings = await this.prisma.websiteSettings.findFirst({
      orderBy: { createdAt: 'asc' },
      select: {
        storeId: true,
        isLive: true,
        enablePublicAvailability: true,
        siteName: true,
        siteNameAr: true,
        logoUrl: true,
        faviconUrl: true,
        defaultLang: true,
        contactPhone: true,
        contactEmail: true,
        storeAddress: true,
        storeAddressAr: true,
        socialLinks: true,
        defaultSeoTitle: true,
        defaultSeoTitleAr: true,
        defaultSeoDescription: true,
        defaultSeoDescriptionAr: true,
        homepageSections: true,
      },
    });
    if (firstSettings) return firstSettings;

    const store = await this.prisma.store.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, nameAr: true },
    });

    return {
      storeId: store?.id ?? '',
      isLive: true,
      enablePublicAvailability: true,
      siteName: store?.name ?? 'TALA',
      siteNameAr: store?.nameAr ?? 'تالا',
      logoUrl: null,
      faviconUrl: null,
      defaultLang: 'ar',
      contactPhone: null,
      contactEmail: null,
      storeAddress: null,
      storeAddressAr: null,
      socialLinks: null,
      defaultSeoTitle: null,
      defaultSeoTitleAr: null,
      defaultSeoDescription: null,
      defaultSeoDescriptionAr: null,
      homepageSections: null,
    };
  }

  private mapPublicSettings(settings: Awaited<ReturnType<PublicStorefrontService['resolveStoreContext']>>) {
    return {
      isLive: settings.isLive,
      enablePublicAvailability: settings.enablePublicAvailability,
      siteName: settings.siteName,
      siteNameAr: settings.siteNameAr,
      logoUrl: settings.logoUrl,
      faviconUrl: settings.faviconUrl,
      defaultLang: settings.defaultLang,
      contactPhone: settings.contactPhone,
      contactEmail: settings.contactEmail,
      storeAddress: settings.storeAddress,
      storeAddressAr: settings.storeAddressAr,
      socialLinks: settings.socialLinks,
      seo: {
        title: settings.defaultSeoTitle,
        titleAr: settings.defaultSeoTitleAr,
        description: settings.defaultSeoDescription,
        descriptionAr: settings.defaultSeoDescriptionAr,
      },
      homepageSections: settings.homepageSections,
    };
  }

  private mapPublicProduct(
    meta: {
      slug: string;
      isFeatured: boolean;
      isNewArrival: boolean;
      showPrice: boolean;
      showAvailability: boolean;
      displayName: string | null;
      displayNameAr: string | null;
      description: string | null;
      descriptionAr: string | null;
      galleryUrls: unknown;
      seoTitle: string | null;
      seoTitleAr: string | null;
      seoDescription: string | null;
      seoDescriptionAr: string | null;
      product: {
        id: string;
        name: string;
        nameAr: string;
        gender: string;
        description: string | null;
        sellingPrice: Prisma.Decimal | number | string;
        category: {
          id: string;
          code: string;
          name: string;
          nameAr: string;
          websiteMeta: { slug: string; displayName: string | null; displayNameAr: string | null } | null;
        };
        images: { url: string; isPrimary: boolean }[];
        variants: {
          id: string;
          variantName: string;
          variantNameAr: string;
          color: string | null;
          size: string | null;
          material: string | null;
          model: string | null;
          sellingPrice: Prisma.Decimal | number | string | null;
          inventoryBalances: { quantity: number; reservedQty: number }[];
        }[];
      };
    },
    enableGlobalAvailability: boolean
  ) {
    const p = meta.product;
    const allowAvailability = enableGlobalAvailability && meta.showAvailability;
    const variants = p.variants.map((v) => {
      const availableUnits = v.inventoryBalances.reduce(
        (sum, b) => sum + Math.max(0, b.quantity - b.reservedQty),
        0
      );
      const isVariantAvailable = availableUnits > 0;
      return {
        id: v.id,
        variantName: v.variantName,
        variantNameAr: v.variantNameAr,
        color: v.color,
        size: v.size,
        material: v.material,
        model: v.model,
        price: meta.showPrice ? Number(v.sellingPrice ?? p.sellingPrice) : null,
        availability: allowAvailability
          ? ((isVariantAvailable ? 'AVAILABLE' : 'UNAVAILABLE') as PublicAvailability)
          : null,
      };
    });

    const anyAvailable = variants.some((v) => v.availability === 'AVAILABLE');
    const primaryImages = p.images
      .slice()
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
      .map((i) => i.url);
    const customGallery = Array.isArray(meta.galleryUrls)
      ? meta.galleryUrls.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : [];

    return {
      id: p.id,
      slug: meta.slug,
      name: meta.displayName || p.name,
      nameAr: meta.displayNameAr || p.nameAr,
      gender: p.gender,
      description: meta.description ?? p.description,
      descriptionAr: meta.descriptionAr ?? p.description,
      isFeatured: meta.isFeatured,
      isNewArrival: meta.isNewArrival,
      price: meta.showPrice ? Number(p.sellingPrice) : null,
      currency: 'EGP',
      availability: allowAvailability
        ? ((anyAvailable ? 'AVAILABLE' : 'UNAVAILABLE') as PublicAvailability)
        : null,
      images: customGallery.length > 0 ? customGallery : primaryImages,
      category: {
        code: p.category.code,
        slug: p.category.websiteMeta?.slug ?? p.category.code.toLowerCase(),
        name: p.category.websiteMeta?.displayName || p.category.name,
        nameAr: p.category.websiteMeta?.displayNameAr || p.category.nameAr,
      },
      variants,
      seo: {
        title: meta.seoTitle,
        titleAr: meta.seoTitleAr,
        description: meta.seoDescription,
        descriptionAr: meta.seoDescriptionAr,
      },
    };
  }

  private productSelect(storeId: string) {
    return {
      slug: true,
      isFeatured: true,
      isNewArrival: true,
      showPrice: true,
      showAvailability: true,
      displayName: true,
      displayNameAr: true,
      description: true,
      descriptionAr: true,
      galleryUrls: true,
      seoTitle: true,
      seoTitleAr: true,
      seoDescription: true,
      seoDescriptionAr: true,
      product: {
        select: {
          id: true,
          name: true,
          nameAr: true,
          gender: true,
          description: true,
          sellingPrice: true,
          category: {
            select: {
              id: true,
              code: true,
              name: true,
              nameAr: true,
              websiteMeta: {
                select: { slug: true, displayName: true, displayNameAr: true },
              },
            },
          },
          images: {
            select: { url: true, isPrimary: true },
          },
          variants: {
            where: { isActive: true },
            select: {
              id: true,
              variantName: true,
              variantNameAr: true,
              color: true,
              size: true,
              material: true,
              model: true,
              sellingPrice: true,
              inventoryBalances: {
                where: storeId ? { storeId } : undefined,
                select: { quantity: true, reservedQty: true },
              },
            },
          },
        },
      },
    } as const;
  }

  async getSettings() {
    const settings = await this.resolveStoreContext();
    return this.mapPublicSettings(settings);
  }

  async getBanners(query: PublicBannersQueryDto, previewToken?: string) {
    const preview = previewToken ? verifyWebsitePreviewToken(previewToken) : null;
    const settings = await this.resolveStoreContext(preview?.storeId);
    const now = new Date();
    const banners = await this.prisma.websiteBanner.findMany({
      where: {
        ...(settings.storeId ? { storeId: settings.storeId } : {}),
        ...(query.placement ? { placement: query.placement } : {}),
        ...this.activeWindowFilter(now, Boolean(preview)),
      },
      orderBy: [{ placement: 'asc' }, { displayOrder: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        placement: true,
        desktopImageUrl: true,
        tabletImageUrl: true,
        mobileImageUrl: true,
        videoUrl: true,
        headline: true,
        headlineAr: true,
        subtitle: true,
        subtitleAr: true,
        description: true,
        descriptionAr: true,
        ctaLabel: true,
        ctaLabelAr: true,
        destinationType: true,
        destinationRef: true,
        displayOrder: true,
        autoplay: true,
        durationMs: true,
        transitionStyle: true,
        expiresAt: true,
      },
    });
    return { items: banners };
  }

  async getStories(previewToken?: string) {
    const preview = previewToken ? verifyWebsitePreviewToken(previewToken) : null;
    const settings = await this.resolveStoreContext(preview?.storeId);
    const now = new Date();
    const groups = await this.prisma.websiteStoryGroup.findMany({
      where: {
        ...(settings.storeId ? { storeId: settings.storeId } : {}),
        ...(preview
          ? { status: { in: ['DRAFT', 'SCHEDULED', 'PUBLISHED'] } }
          : {
              status: 'PUBLISHED',
              AND: [
                { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
                { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
              ],
            }),
      },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        titleAr: true,
        coverImageUrl: true,
        displayOrder: true,
        expiresAt: true,
        items: {
          where: preview
            ? { status: { in: ['DRAFT', 'SCHEDULED', 'PUBLISHED'] } }
            : {
                status: 'PUBLISHED',
                AND: [
                  { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
                  { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
                ],
              },
          orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            mediaType: true,
            mediaUrl: true,
            thumbnailUrl: true,
            durationMs: true,
            displayOrder: true,
            title: true,
            titleAr: true,
            description: true,
            descriptionAr: true,
            ctaLabel: true,
            ctaLabelAr: true,
            destinationType: true,
            destinationRef: true,
            expiresAt: true,
          },
        },
      },
    });

    return {
      items: groups.filter((g) => g.items.length > 0 || Boolean(preview)),
    };
  }

  async getCategories() {
    const categories = await this.prisma.websiteCategoryMeta.findMany({
      where: { isVisible: true, category: { isActive: true } },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        slug: true,
        isFeatured: true,
        displayName: true,
        displayNameAr: true,
        description: true,
        descriptionAr: true,
        coverImageUrl: true,
        mobileImageUrl: true,
        displayOrder: true,
        seoTitle: true,
        seoTitleAr: true,
        seoDescription: true,
        seoDescriptionAr: true,
        category: {
          select: { code: true, name: true, nameAr: true },
        },
      },
    });

    return {
      items: categories.map((c) => ({
        slug: c.slug,
        code: c.category.code,
        name: c.displayName || c.category.name,
        nameAr: c.displayNameAr || c.category.nameAr,
        description: c.description,
        descriptionAr: c.descriptionAr,
        coverImageUrl: c.coverImageUrl,
        mobileImageUrl: c.mobileImageUrl,
        isFeatured: c.isFeatured,
        displayOrder: c.displayOrder,
        seo: {
          title: c.seoTitle,
          titleAr: c.seoTitleAr,
          description: c.seoDescription,
          descriptionAr: c.seoDescriptionAr,
        },
      })),
    };
  }

  async getCategoryBySlug(slug: string, query: PublicProductsQueryDto) {
    const cat = await this.prisma.websiteCategoryMeta.findFirst({
      where: { slug, isVisible: true, category: { isActive: true } },
      select: {
        slug: true,
        displayName: true,
        displayNameAr: true,
        description: true,
        descriptionAr: true,
        coverImageUrl: true,
        mobileImageUrl: true,
        seoTitle: true,
        seoTitleAr: true,
        seoDescription: true,
        seoDescriptionAr: true,
        category: { select: { code: true, name: true, nameAr: true } },
      },
    });
    if (!cat) throw new NotFoundException('Category not found');

    const products = await this.getProducts({ ...query, categorySlug: slug });
    return {
      category: {
        slug: cat.slug,
        code: cat.category.code,
        name: cat.displayName || cat.category.name,
        nameAr: cat.displayNameAr || cat.category.nameAr,
        description: cat.description,
        descriptionAr: cat.descriptionAr,
        coverImageUrl: cat.coverImageUrl,
        mobileImageUrl: cat.mobileImageUrl,
        seo: {
          title: cat.seoTitle,
          titleAr: cat.seoTitleAr,
          description: cat.seoDescription,
          descriptionAr: cat.seoDescriptionAr,
        },
      },
      ...products,
    };
  }

  async getCollections() {
    const settings = await this.resolveStoreContext();
    const now = new Date();
    const cols = await this.prisma.websiteCollection.findMany({
      where: {
        ...(settings.storeId ? { storeId: settings.storeId } : {}),
        status: 'PUBLISHED',
        AND: [
          { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        ],
      },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
      select: {
        slug: true,
        title: true,
        titleAr: true,
        description: true,
        descriptionAr: true,
        coverImageUrl: true,
        displayOrder: true,
        seoTitle: true,
        seoTitleAr: true,
        seoDescription: true,
        seoDescriptionAr: true,
      },
    });
    return { items: cols };
  }

  async getCollectionBySlug(slug: string) {
    const settings = await this.resolveStoreContext();
    const now = new Date();
    const col = await this.prisma.websiteCollection.findFirst({
      where: {
        slug,
        ...(settings.storeId ? { storeId: settings.storeId } : {}),
        status: 'PUBLISHED',
        AND: [
          { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        ],
      },
      select: {
        slug: true,
        title: true,
        titleAr: true,
        description: true,
        descriptionAr: true,
        coverImageUrl: true,
        seoTitle: true,
        seoTitleAr: true,
        seoDescription: true,
        seoDescriptionAr: true,
        products: {
          orderBy: { displayOrder: 'asc' },
          where: {
            product: {
              isActive: true,
              isArchived: false,
              websiteMeta: { isPublished: true },
            },
          },
          select: {
            product: {
              select: {
                websiteMeta: { select: this.productSelect(settings.storeId) },
              },
            },
          },
        },
      },
    });
    if (!col) throw new NotFoundException('Collection not found');

    const items = col.products
      .map((cp) => cp.product.websiteMeta)
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => this.mapPublicProduct(m, settings.enablePublicAvailability));

    return {
      collection: {
        slug: col.slug,
        title: col.title,
        titleAr: col.titleAr,
        description: col.description,
        descriptionAr: col.descriptionAr,
        coverImageUrl: col.coverImageUrl,
        seo: {
          title: col.seoTitle,
          titleAr: col.seoTitleAr,
          description: col.seoDescription,
          descriptionAr: col.seoDescriptionAr,
        },
      },
      items,
    };
  }

  async getProducts(query: PublicProductsQueryDto) {
    const settings = await this.resolveStoreContext();
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.WebsiteProductMetaWhereInput = {
      isPublished: true,
      ...(query.newArrival ? { isNewArrival: true } : {}),
      product: {
        isActive: true,
        isArchived: false,
        category: {
          isActive: true,
          websiteMeta: { isVisible: true },
          ...(query.categorySlug ? { websiteMeta: { isVisible: true, slug: query.categorySlug } } : {}),
        },
        ...(query.collectionSlug
          ? {
              websiteCollections: {
                some: { collection: { slug: query.collectionSlug, status: 'PUBLISHED' } },
              },
            }
          : {}),
        ...(query.color
          ? { variants: { some: { isActive: true, color: { equals: query.color, mode: 'insensitive' } } } }
          : {}),
        ...(query.minPrice !== undefined || query.maxPrice !== undefined
          ? {
              sellingPrice: {
                ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
                ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
              },
            }
          : {}),
      },
      ...(search
        ? {
            OR: [
              { displayName: { contains: search, mode: 'insensitive' } },
              { displayNameAr: { contains: search } },
              { description: { contains: search, mode: 'insensitive' } },
              { product: { name: { contains: search, mode: 'insensitive' } } },
              { product: { nameAr: { contains: search } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.WebsiteProductMetaOrderByWithRelationInput[] =
      query.sort === 'price_asc'
        ? [{ product: { sellingPrice: 'asc' } }]
        : query.sort === 'price_desc'
          ? [{ product: { sellingPrice: 'desc' } }]
          : query.sort === 'newest'
            ? [{ isNewArrival: 'desc' }, { createdAt: 'desc' }]
            : [{ isFeatured: 'desc' }, { createdAt: 'desc' }];

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.websiteProductMeta.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: this.productSelect(settings.storeId),
      }),
      this.prisma.websiteProductMeta.count({ where }),
    ]);

    let items = rows.map((r) => this.mapPublicProduct(r, settings.enablePublicAvailability));
    if (query.inStockOnly && settings.enablePublicAvailability) {
      items = items.filter((item) => item.availability === 'AVAILABLE');
    }

    return { items, meta: { page, limit, total } };
  }

  async getProductBySlug(slug: string) {
    const settings = await this.resolveStoreContext();
    const meta = await this.prisma.websiteProductMeta.findFirst({
      where: {
        slug,
        isPublished: true,
        product: { isActive: true, isArchived: false },
      },
      select: this.productSelect(settings.storeId),
    });
    if (!meta) throw new NotFoundException('Product not found');

    const relatedRows = await this.prisma.websiteProductMeta.findMany({
      where: {
        isPublished: true,
        slug: { not: slug },
        product: {
          isActive: true,
          isArchived: false,
          categoryId: meta.product.category.id,
        },
      },
      take: 4,
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      select: this.productSelect(settings.storeId),
    });

    return {
      product: this.mapPublicProduct(meta, settings.enablePublicAvailability),
      relatedProducts: relatedRows.map((r) =>
        this.mapPublicProduct(r, settings.enablePublicAvailability)
      ),
    };
  }

  async search(query: PublicSearchQueryDto) {
    const q = query.q.trim();
    const [productsRes, categoriesRes, collectionsRes] = await Promise.all([
      this.getProducts({ search: q, limit: 12, page: 1 }),
      this.prisma.websiteCategoryMeta.findMany({
        where: {
          isVisible: true,
          category: { isActive: true },
          OR: [
            { displayName: { contains: q, mode: 'insensitive' } },
            { displayNameAr: { contains: q } },
            { category: { name: { contains: q, mode: 'insensitive' } } },
            { category: { nameAr: { contains: q } } },
          ],
        },
        take: 6,
        select: {
          slug: true,
          displayName: true,
          displayNameAr: true,
          coverImageUrl: true,
          category: { select: { name: true, nameAr: true } },
        },
      }),
      this.prisma.websiteCollection.findMany({
        where: {
          status: 'PUBLISHED',
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { titleAr: { contains: q } },
          ],
        },
        take: 6,
        select: { slug: true, title: true, titleAr: true, coverImageUrl: true },
      }),
    ]);

    return {
      products: productsRes.items,
      categories: categoriesRes.map((c) => ({
        slug: c.slug,
        name: c.displayName || c.category.name,
        nameAr: c.displayNameAr || c.category.nameAr,
        coverImageUrl: c.coverImageUrl,
      })),
      collections: collectionsRes,
    };
  }

  async getHomepage(previewToken?: string) {
    const preview = previewToken ? verifyWebsitePreviewToken(previewToken) : null;
    const settings = await this.resolveStoreContext(preview?.storeId);

    const [bannersRes, storiesRes, categoriesRes, collectionsRes, newArrivalsRes, featuredRes] =
      await Promise.all([
        this.getBanners({}, previewToken),
        this.getStories(previewToken),
        this.getCategories(),
        this.getCollections(),
        this.getProducts({ newArrival: true, limit: 8, page: 1, sort: 'newest' }),
        this.getProducts({ limit: 8, page: 1, sort: 'featured' }),
      ]);

    const groupPlacement = (p: BannerPlacement) =>
      bannersRes.items.filter((b) => b.placement === p);

    return {
      settings: this.mapPublicSettings(settings),
      previewMode: Boolean(preview),
      heroBanners: groupPlacement(BannerPlacement.HERO),
      sidePlacements: {
        SIDE_1: groupPlacement(BannerPlacement.SIDE_1),
        SIDE_2: groupPlacement(BannerPlacement.SIDE_2),
      },
      storyGroups: storiesRes.items,
      featuredCategories: categoriesRes.items.filter((c) => c.isFeatured),
      allCategories: categoriesRes.items,
      newArrivals: newArrivalsRes.items,
      featuredCollections: collectionsRes.items,
      featuredProducts: featuredRes.items,
    };
  }
}
