export type Lang = 'ar' | 'en';
export type BannerPlacement = 'HERO' | 'SIDE_1' | 'SIDE_2';
export type BannerDestinationType =
  | 'PRODUCT'
  | 'CATEGORY'
  | 'COLLECTION'
  | 'NEW_ARRIVALS'
  | 'INTERNAL_PAGE'
  | 'EXTERNAL_URL';

export type PublicAvailability = 'AVAILABLE' | 'UNAVAILABLE' | null;

export interface SeoMeta {
  title?: string | null;
  titleAr?: string | null;
  description?: string | null;
  descriptionAr?: string | null;
}

export interface HomepageSectionConfig {
  key: string;
  enabled: boolean;
  title?: string;
  titleAr?: string;
}

export interface PublicSettings {
  isLive: boolean;
  enablePublicAvailability: boolean;
  siteName: string;
  siteNameAr: string;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  defaultLang: Lang;
  contactPhone?: string | null;
  contactEmail?: string | null;
  storeAddress?: string | null;
  storeAddressAr?: string | null;
  socialLinks?: Record<string, string> | null;
  seo?: SeoMeta;
  homepageSections?: HomepageSectionConfig[] | null;
}

export interface PublicBanner {
  id: string;
  placement: BannerPlacement;
  desktopImageUrl: string;
  tabletImageUrl?: string | null;
  mobileImageUrl?: string | null;
  videoUrl?: string | null;
  headline?: string | null;
  headlineAr?: string | null;
  subtitle?: string | null;
  subtitleAr?: string | null;
  description?: string | null;
  descriptionAr?: string | null;
  ctaLabel?: string | null;
  ctaLabelAr?: string | null;
  destinationType: BannerDestinationType;
  destinationRef?: string | null;
  displayOrder: number;
  autoplay: boolean;
  durationMs: number;
  transitionStyle: string;
  expiresAt?: string | null;
}

export interface PublicStoryItem {
  id: string;
  mediaType: 'IMAGE' | 'VIDEO';
  mediaUrl: string;
  thumbnailUrl?: string | null;
  durationMs: number;
  displayOrder: number;
  title?: string | null;
  titleAr?: string | null;
  description?: string | null;
  descriptionAr?: string | null;
  ctaLabel?: string | null;
  ctaLabelAr?: string | null;
  destinationType?: BannerDestinationType | null;
  destinationRef?: string | null;
  expiresAt?: string | null;
}

export interface PublicStoryGroup {
  id: string;
  title: string;
  titleAr: string;
  coverImageUrl: string;
  displayOrder: number;
  expiresAt?: string | null;
  items: PublicStoryItem[];
}

export interface PublicCategory {
  slug: string;
  code: string;
  name: string;
  nameAr: string;
  description?: string | null;
  descriptionAr?: string | null;
  coverImageUrl?: string | null;
  mobileImageUrl?: string | null;
  isFeatured?: boolean;
  displayOrder?: number;
  seo?: SeoMeta;
}

export interface PublicCollection {
  slug: string;
  title: string;
  titleAr: string;
  description?: string | null;
  descriptionAr?: string | null;
  coverImageUrl?: string | null;
  displayOrder?: number;
  seo?: SeoMeta;
}

export interface PublicProductVariant {
  id: string;
  variantName: string;
  variantNameAr: string;
  color?: string | null;
  size?: string | null;
  material?: string | null;
  model?: string | null;
  price: number | null;
  availability: PublicAvailability;
}

export interface PublicProduct {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  gender: string;
  description?: string | null;
  descriptionAr?: string | null;
  isFeatured: boolean;
  isNewArrival: boolean;
  price: number | null;
  currency: string;
  availability: PublicAvailability;
  images: string[];
  category: {
    code: string;
    slug: string;
    name: string;
    nameAr: string;
  };
  variants: PublicProductVariant[];
  seo?: SeoMeta;
}

export interface HomepagePayload {
  settings: PublicSettings;
  previewMode: boolean;
  heroBanners: PublicBanner[];
  sidePlacements: {
    SIDE_1: PublicBanner[];
    SIDE_2: PublicBanner[];
  };
  storyGroups: PublicStoryGroup[];
  featuredCategories: PublicCategory[];
  allCategories: PublicCategory[];
  newArrivals: PublicProduct[];
  featuredCollections: PublicCollection[];
  featuredProducts: PublicProduct[];
}

export interface PaginatedProductsResponse {
  items: PublicProduct[];
  meta: {
    page: number;
    limit: number;
    total: number;
  };
}

export interface SearchResponse {
  products: PublicProduct[];
  categories: {
    slug: string;
    name: string;
    nameAr: string;
    coverImageUrl?: string | null;
  }[];
  collections: {
    slug: string;
    title: string;
    titleAr: string;
    coverImageUrl?: string | null;
  }[];
}
