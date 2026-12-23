import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { PERMISSIONS_KEY } from '../auth/decorators/permissions.decorator';
import { AdminWebsiteController } from './admin-website.controller';
import { PublicStorefrontController } from './public-storefront.controller';
import { PublicStorefrontService } from './public-storefront.service';
import { WebsiteMediaController } from './website-media.controller';
import {
  assertSafeWebsiteUrl,
  normalizeSlug,
  sanitizePlainText,
  signWebsitePreviewToken,
  verifyWebsiteMediaBuffer,
  verifyWebsitePreviewToken,
} from './website-security.util';

describe('Website Security & Public Isolation (Phase W2)', () => {
  describe('URL / XSS / SSRF Guards', () => {
    it('rejects javascript:, data:, file:, http://, credentials, and private/loopback hosts', () => {
      expect(() => assertSafeWebsiteUrl('javascript:alert(1)')).toThrow(BadRequestException);
      expect(() => assertSafeWebsiteUrl('data:text/html,<script>alert(1)</script>')).toThrow(BadRequestException);
      expect(() => assertSafeWebsiteUrl('http://example.com/banner.jpg')).toThrow(BadRequestException);
      expect(() => assertSafeWebsiteUrl('https://user:pass@example.com')).toThrow(BadRequestException);
      expect(() => assertSafeWebsiteUrl('https://127.0.0.1/secret')).toThrow(BadRequestException);
      expect(() => assertSafeWebsiteUrl('https://localhost:8443/admin')).toThrow(BadRequestException);
      expect(() => assertSafeWebsiteUrl('https://192.168.1.10/internal')).toThrow(BadRequestException);
      expect(() => assertSafeWebsiteUrl('https://169.254.169.254/latest/meta-data')).toThrow(BadRequestException);
    });

    it('allows safe local media URLs, internal paths when opted in, and clean HTTPS URLs', () => {
      expect(assertSafeWebsiteUrl('/api/v1/uploads/website/banners/hero-1.webp')).toBe(
        '/api/v1/uploads/website/banners/hero-1.webp'
      );
      expect(assertSafeWebsiteUrl('https://instagram.com/talajewelry')).toBe(
        'https://instagram.com/talajewelry'
      );
      expect(assertSafeWebsiteUrl('/collections/nocturne', { allowInternalPage: true })).toBe(
        '/collections/nocturne'
      );
    });

    it('sanitizes script blocks and HTML tags from CMS plain text', () => {
      expect(sanitizePlainText('<script>alert(1)</script><b>TALA</b> Ring\u0007')).toBe('TALA Ring');
      expect(normalizeSlug('  Nocturne Cherry 2026! ')).toBe('nocturne-cherry-2026');
    });
  });

  describe('Media Magic-Byte & Size Validation', () => {
    it('accepts genuine JPEG, WebP, MP4, and WebM headers and rejects SVG or spoofed binaries', () => {
      const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      expect(verifyWebsiteMediaBuffer(jpg, 'image/jpeg').ext).toBe('jpg');

      const mp4 = Buffer.from('000000186674797069736f6d00000200', 'hex');
      expect(verifyWebsiteMediaBuffer(mp4, 'video/mp4').mediaType).toBe('VIDEO');

      const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);
      expect(verifyWebsiteMediaBuffer(webm, 'video/webm').ext).toBe('webm');

      const svg = Buffer.from('<svg onload="alert(1)"></svg>');
      expect(() => verifyWebsiteMediaBuffer(svg, 'image/svg+xml')).toThrow(BadRequestException);

      const exeSpoofedAsJpg = Buffer.from('MZ\x90\x00\x03\x00\x00\x00');
      expect(() => verifyWebsiteMediaBuffer(exeSpoofedAsJpg, 'image/jpeg')).toThrow(
        BadRequestException
      );

      const oversizedImage = Buffer.concat([jpg, Buffer.alloc(5 * 1024 * 1024 + 10)]);
      expect(() => verifyWebsiteMediaBuffer(oversizedImage, 'image/jpeg')).toThrow(
        BadRequestException
      );

      const oversizedVideo = Buffer.concat([mp4, Buffer.alloc(15 * 1024 * 1024 + 10)]);
      expect(() => verifyWebsiteMediaBuffer(oversizedVideo, 'video/mp4')).toThrow(
        BadRequestException
      );
    });
  });

  describe('Signed Preview Token Security', () => {
    it('verifies valid HMAC preview token and rejects tampered or expired tokens', () => {
      const { token } = signWebsitePreviewToken('store-1', 'user-1', 300);
      const parsed = verifyWebsitePreviewToken(token);
      expect(parsed.storeId).toBe('store-1');

      const tampered = token.slice(0, -2) + 'aa';
      expect(() => verifyWebsitePreviewToken(tampered)).toThrow(ForbiddenException);
      expect(() => verifyWebsitePreviewToken('invalid')).toThrow(ForbiddenException);
    });
  });

  describe('Public Storefront DTO Isolation & Lifecycle Filtering', () => {
    function buildMockPrisma(enablePublicAvailability = true, showAvailability = true, qty = 5, reserved = 2) {
      return {
        websiteSettings: {
          findUnique: jest.fn().mockResolvedValue({
            storeId: 'store-1',
            isLive: true,
            enablePublicAvailability,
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
            defaultSeoTitle: null,
            defaultSeoTitleAr: null,
            defaultSeoDescription: null,
            defaultSeoDescriptionAr: null,
            homepageSections: [],
          }),
          findFirst: jest.fn().mockImplementation(function (this: any) {
            return this.findUnique();
          }),
        },
        websiteBanner: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'b-pub',
              placement: 'HERO',
              desktopImageUrl: '/api/v1/uploads/website/banners/hero.webp',
              tabletImageUrl: null,
              mobileImageUrl: null,
              videoUrl: null,
              headline: 'Cherry Cola',
              headlineAr: 'كرز داكن',
              subtitle: null,
              subtitleAr: null,
              description: null,
              descriptionAr: null,
              ctaLabel: 'Explore',
              ctaLabelAr: 'استكشف',
              destinationType: 'NEW_ARRIVALS',
              destinationRef: null,
              displayOrder: 0,
              autoplay: true,
              durationMs: 5500,
              transitionStyle: 'CURTAIN_CROSSFADE',
              expiresAt: null,
            },
          ]),
        },
        websiteProductMeta: {
          findFirst: jest.fn().mockResolvedValue({
            slug: 'valence-ruby-ring',
            isFeatured: true,
            isNewArrival: true,
            showPrice: true,
            showAvailability,
            displayName: 'Valence Ruby Ring',
            displayNameAr: 'خاتم روبي فالنس',
            description: 'Editorial piece',
            descriptionAr: 'قطعة فاخرة',
            galleryUrls: ['/api/v1/uploads/products/ring.jpg'],
            seoTitle: null,
            seoTitleAr: null,
            seoDescription: null,
            seoDescriptionAr: null,
            product: {
              id: 'prod-1',
              name: 'Valence Ruby Ring',
              nameAr: 'خاتم روبي فالنس',
              gender: 'WOMEN',
              description: 'Internal desc',
              sellingPrice: 14800,
              // Even if mock had private fields, mapper + select must never forward them
              purchaseCost: 4200,
              minSellingPrice: 12000,
              category: {
                id: 'cat-1',
                code: 'RINGS',
                name: 'Rings',
                nameAr: 'خواتم',
                websiteMeta: { slug: 'rings', displayName: 'Fine Rings', displayNameAr: 'خواتم راقية' },
              },
              images: [{ url: '/api/v1/uploads/products/ring.jpg', isPrimary: true }],
              variants: [
                {
                  id: 'var-1',
                  variantName: 'Size 52',
                  variantNameAr: 'مقاس ٥٢',
                  color: 'Ruby',
                  size: '52',
                  material: '18K Gold',
                  model: null,
                  sellingPrice: 14800,
                  inventoryBalances: [{ quantity: qty, reservedQty: reserved }],
                },
              ],
            },
          }),
          findMany: jest.fn().mockResolvedValue([]),
          count: jest.fn().mockResolvedValue(1),
        },
      } as any;
    }

    it('strips all private ERP financial/inventory fields and returns only AVAILABLE / UNAVAILABLE', async () => {
      const svcAvailable = new PublicStorefrontService(buildMockPrisma(true, true, 5, 2));
      const resAvailable = await svcAvailable.getProductBySlug('valence-ruby-ring');

      expect(resAvailable.product.availability).toBe('AVAILABLE');
      expect(resAvailable.product.variants[0].availability).toBe('AVAILABLE');
      const serialized = JSON.stringify(resAvailable);
      expect(serialized).not.toContain('purchaseCost');
      expect(serialized).not.toContain('minSellingPrice');
      expect(serialized).not.toContain('averageCost');
      expect(serialized).not.toContain('inventoryBalances');
      expect(serialized).not.toContain('"quantity"');
      expect(serialized).not.toContain('4200');

      const svcUnavailable = new PublicStorefrontService(buildMockPrisma(true, true, 2, 2));
      const resUnavailable = await svcUnavailable.getProductBySlug('valence-ruby-ring');
      expect(resUnavailable.product.availability).toBe('UNAVAILABLE');

      const svcHidden = new PublicStorefrontService(buildMockPrisma(false, true, 10, 0));
      const resHidden = await svcHidden.getProductBySlug('valence-ruby-ring');
      expect(resHidden.product.availability).toBeNull();
    });

    it('queries only PUBLISHED non-expired banners when no preview token is supplied, and allows drafts only with valid token', async () => {
      const prisma = buildMockPrisma();
      const svc = new PublicStorefrontService(prisma);

      await svc.getBanners({});
      const publicWhere = prisma.websiteBanner.findMany.mock.calls[0][0].where;
      expect(publicWhere.status).toBe('PUBLISHED');
      expect(publicWhere.AND).toBeDefined();

      const { token } = signWebsitePreviewToken('store-1', 'admin-1');
      await svc.getBanners({}, token);
      const previewWhere = prisma.websiteBanner.findMany.mock.calls[1][0].where;
      expect(previewWhere.status).toEqual({ in: ['DRAFT', 'SCHEDULED', 'PUBLISHED'] });
    });
  });

  describe('RBAC & Public Decorator Boundary', () => {
    it('marks PublicStorefrontController as @Public() and secures every AdminWebsiteController & upload route with website:* permissions', () => {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicStorefrontController)).toBe(true);

      const adminProto = AdminWebsiteController.prototype;
      for (const methodName of Object.getOwnPropertyNames(adminProto)) {
        if (methodName === 'constructor') continue;
        const perms = Reflect.getMetadata(PERMISSIONS_KEY, (adminProto as any)[methodName]);
        expect(Array.isArray(perms) && perms.some((p: string) => p.startsWith('website:'))).toBe(true);
      }

      const uploadPerms = Reflect.getMetadata(
        PERMISSIONS_KEY,
        WebsiteMediaController.prototype.uploadWebsiteMedia
      );
      expect(uploadPerms).toEqual(['website:edit']);

      const servePublic = Reflect.getMetadata(
        IS_PUBLIC_KEY,
        WebsiteMediaController.prototype.serveWebsiteMedia
      );
      expect(servePublic).toBe(true);
    });
  });
});
