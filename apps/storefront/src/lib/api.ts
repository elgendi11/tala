import { PUBLIC_API_BASE } from './navigation';
import type {
  HomepagePayload,
  PaginatedProductsResponse,
  PublicCategory,
  PublicCollection,
  PublicProduct,
  PublicSettings,
  SearchResponse,
} from './types';

const DEFAULT_SETTINGS: PublicSettings = {
  isLive: true,
  enablePublicAvailability: true,
  siteName: 'TALA',
  siteNameAr: 'تالا',
  logoUrl: null,
  faviconUrl: null,
  defaultLang: 'ar',
  contactPhone: null,
  contactEmail: null,
  storeAddress: null,
  storeAddressAr: null,
  socialLinks: null,
  seo: {},
  homepageSections: [
    { key: 'hero', enabled: true, title: 'Hero & Side Campaigns', titleAr: 'البانر الرئيسي والجانبي' },
    { key: 'stories', enabled: true, title: 'TALA Stories', titleAr: 'قصص تالا' },
    { key: 'categories', enabled: true, title: 'Categories', titleAr: 'الأقسام' },
    { key: 'new_arrivals', enabled: true, title: 'New Arrivals', titleAr: 'وصل حديثاً' },
    { key: 'collections', enabled: true, title: 'Collections', titleAr: 'المجموعات' },
    { key: 'featured_products', enabled: true, title: 'Featured Pieces', titleAr: 'قطع مختارة' },
  ],
};

const EMPTY_HOMEPAGE: HomepagePayload = {
  settings: DEFAULT_SETTINGS,
  previewMode: false,
  heroBanners: [],
  sidePlacements: { SIDE_1: [], SIDE_2: [] },
  storyGroups: [],
  featuredCategories: [],
  allCategories: [],
  newArrivals: [],
  featuredCollections: [],
  featuredProducts: [],
};

const SERVER_API_BASE =
  (typeof window === 'undefined' ? process.env.INTERNAL_API_BASE_URL : undefined) ||
  PUBLIC_API_BASE;

async function publicFetch<T>(
  path: string,
  options?: { tags?: string[]; noStore?: boolean }
): Promise<T | null> {
  try {
    const res = await fetch(`${SERVER_API_BASE}${path}`, {
      ...(options?.noStore
        ? { cache: 'no-store' as const }
        : { next: { revalidate: 30, tags: options?.tags || ['website:all'] } }),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchHomepage(previewToken?: string): Promise<HomepagePayload> {
  if (previewToken) {
    const data = await publicFetch<HomepagePayload>(
      `/v1/public/storefront/preview?token=${encodeURIComponent(previewToken)}`,
      { noStore: true }
    );
    return data ?? EMPTY_HOMEPAGE;
  }
  const data = await publicFetch<HomepagePayload>('/v1/public/storefront/homepage', {
    tags: ['website:all', 'website:banners', 'website:stories', 'website:categories', 'website:products', 'website:collections', 'website:settings'],
  });
  return data ?? EMPTY_HOMEPAGE;
}

export async function fetchSettings(): Promise<PublicSettings> {
  const data = await publicFetch<PublicSettings>('/v1/public/storefront/settings', {
    tags: ['website:all', 'website:settings'],
  });
  return data ?? DEFAULT_SETTINGS;
}

export async function fetchCategories(): Promise<PublicCategory[]> {
  const data = await publicFetch<{ items: PublicCategory[] }>('/v1/public/storefront/categories', {
    tags: ['website:all', 'website:categories'],
  });
  return data?.items ?? [];
}

export async function fetchCategoryDetail(
  slug: string,
  params: Record<string, string | undefined>
): Promise<({ category: PublicCategory } & PaginatedProductsResponse) | null> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) qs.set(k, v);
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return publicFetch<{ category: PublicCategory } & PaginatedProductsResponse>(
    `/v1/public/storefront/categories/${encodeURIComponent(slug)}${suffix}`,
    { tags: ['website:all', 'website:categories', 'website:products'] }
  );
}

export async function fetchCollections(): Promise<PublicCollection[]> {
  const data = await publicFetch<{ items: PublicCollection[] }>('/v1/public/storefront/collections', {
    tags: ['website:all', 'website:collections'],
  });
  return data?.items ?? [];
}

export async function fetchCollectionDetail(
  slug: string
): Promise<{ collection: PublicCollection; items: PublicProduct[] } | null> {
  return publicFetch<{ collection: PublicCollection; items: PublicProduct[] }>(
    `/v1/public/storefront/collections/${encodeURIComponent(slug)}`,
    { tags: ['website:all', 'website:collections', 'website:products'] }
  );
}

export async function fetchProducts(
  params: Record<string, string | undefined>
): Promise<PaginatedProductsResponse> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) qs.set(k, v);
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const data = await publicFetch<PaginatedProductsResponse>(
    `/v1/public/storefront/products${suffix}`,
    { tags: ['website:all', 'website:products'] }
  );
  return data ?? { items: [], meta: { page: 1, limit: 20, total: 0 } };
}

export async function fetchProductDetail(
  slug: string
): Promise<{ product: PublicProduct; relatedProducts: PublicProduct[] } | null> {
  return publicFetch<{ product: PublicProduct; relatedProducts: PublicProduct[] }>(
    `/v1/public/storefront/products/${encodeURIComponent(slug)}`,
    { tags: ['website:all', 'website:products'] }
  );
}

export async function fetchSearch(q: string): Promise<SearchResponse> {
  const trimmed = q.trim();
  if (!trimmed) return { products: [], categories: [], collections: [] };
  const data = await publicFetch<SearchResponse>(
    `/v1/public/storefront/search?q=${encodeURIComponent(trimmed)}`,
    { noStore: true }
  );
  return data ?? { products: [], categories: [], collections: [] };
}
