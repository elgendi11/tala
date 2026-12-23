import type { BannerDestinationType } from './types';

export const PUBLIC_API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api';

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const origin = (() => {
    try {
      return new URL(PUBLIC_API_BASE).origin;
    } catch {
      return '';
    }
  })();
  if (url.startsWith('/')) {
    return origin ? `${origin}${url}` : url;
  }
  return url;
}

export function safeDestinationHref(
  type?: BannerDestinationType | null,
  ref?: string | null
): { href: string; external: boolean } {
  if (!type) return { href: '/categories', external: false };
  const cleanRef = (ref || '').trim();

  switch (type) {
    case 'PRODUCT':
      return cleanRef
        ? { href: `/products/${encodeURIComponent(cleanRef)}`, external: false }
        : { href: '/new-arrivals', external: false };
    case 'CATEGORY':
      return cleanRef
        ? { href: `/categories/${encodeURIComponent(cleanRef)}`, external: false }
        : { href: '/categories', external: false };
    case 'COLLECTION':
      return cleanRef
        ? { href: `/collections/${encodeURIComponent(cleanRef)}`, external: false }
        : { href: '/collections', external: false };
    case 'NEW_ARRIVALS':
      return { href: '/new-arrivals', external: false };
    case 'INTERNAL_PAGE':
      if (cleanRef.startsWith('/') && !cleanRef.startsWith('//')) {
        return { href: cleanRef, external: false };
      }
      return { href: '/', external: false };
    case 'EXTERNAL_URL': {
      try {
        const parsed = new URL(cleanRef);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return { href: parsed.toString(), external: true };
        }
      } catch {
        // reject malformed or unsafe protocols (e.g. javascript:)
      }
      return { href: '/', external: false };
    }
    default:
      return { href: '/', external: false };
  }
}

export function formatEgpPrice(price: number | null, lang: 'ar' | 'en'): string {
  if (price === null || Number.isNaN(price)) return '';
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-EG', {
    maximumFractionDigits: 2,
  }).format(price);
  return lang === 'ar' ? `${formatted} ج.م` : `${formatted} EGP`;
}
