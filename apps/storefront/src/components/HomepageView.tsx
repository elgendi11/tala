'use client';

import React from 'react';
import Link from 'next/link';
import { resolveMediaUrl } from '@/lib/navigation';
import type { HomepagePayload } from '@/lib/types';
import { BannerCarousel } from './BannerCarousel';
import { useLanguage } from './LanguageProvider';
import { RevealBlock, StaggerCard } from './MotionPrimitives';
import { ProductCard } from './ProductCard';
import { StoriesStrip } from './StoriesStrip';

export function HomepageView({ data }: { data: HomepagePayload }) {
  const { lang } = useLanguage();
  const { settings } = data;

  if (!settings.isLive && !data.previewMode) {
    return (
      <section className="tala-container tala-section" style={{ textAlign: 'center' }}>
        <div
          className="liquid-glass"
          style={{ maxWidth: 620, marginInline: 'auto', padding: 48, borderRadius: 28 }}
        >
          <h1 className="font-editorial" style={{ fontSize: 36, margin: '0 0 12px' }}>
            {lang === 'ar' ? settings.siteNameAr : settings.siteName}
          </h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {lang === 'ar'
              ? 'نستعد لإطلاق تجربة تالا الجديدة قريباً.'
              : 'Our new TALA flagship experience is being curated. Check back soon.'}
          </p>
        </div>
      </section>
    );
  }

  const sections =
    settings.homepageSections && settings.homepageSections.length > 0
      ? settings.homepageSections
      : [
          { key: 'hero', enabled: true, title: 'Campaigns', titleAr: 'الحملات' },
          { key: 'stories', enabled: true, title: 'TALA Stories', titleAr: 'قصص تالا' },
          { key: 'categories', enabled: true, title: 'Categories', titleAr: 'الأقسام' },
          { key: 'new_arrivals', enabled: true, title: 'New Arrivals', titleAr: 'وصل حديثاً' },
          { key: 'collections', enabled: true, title: 'Collections', titleAr: 'المجموعات' },
          { key: 'featured_products', enabled: true, title: 'Featured Pieces', titleAr: 'قطع مختارة' },
        ];

  const hasSide1 = data.sidePlacements.SIDE_1.length > 0;
  const hasSide2 = data.sidePlacements.SIDE_2.length > 0;
  const hasAnySide = hasSide1 || hasSide2;

  const categoriesToRender =
    data.featuredCategories.length > 0 ? data.featuredCategories : data.allCategories;

  const hasAnyContent =
    data.heroBanners.length > 0 ||
    hasAnySide ||
    data.storyGroups.length > 0 ||
    categoriesToRender.length > 0 ||
    data.newArrivals.length > 0 ||
    data.featuredCollections.length > 0 ||
    data.featuredProducts.length > 0;

  return (
    <div>
      {data.previewMode && (
        <div
          style={{
            background: 'var(--cherry-red)',
            color: '#fff',
            textAlign: 'center',
            padding: '8px 16px',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {lang === 'ar'
            ? 'وضع المعاينة الخاصة — يعرض المسودات والمحتوى المجدول قبل النشر'
            : 'Private Draft Preview Mode — Viewing unpublished & scheduled content'}
        </div>
      )}

      {!hasAnyContent && (
        <section className="tala-container tala-section">
          <div
            className="liquid-glass-dark liquid-glass-specular"
            style={{
              borderRadius: 32,
              padding: 'clamp(36px, 6vw, 72px) clamp(24px, 5vw, 56px)',
              background:
                'radial-gradient(900px 420px at 85% 10%, rgba(212, 25, 60, 0.34), transparent 60%), linear-gradient(135deg, var(--cherry-deep) 0%, var(--cherry-burgundy) 100%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 16,
            }}
          >
            <span
              className="liquid-glass-pill"
              style={{
                padding: '5px 14px',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--cherry-deep)',
              }}
            >
              {lang === 'ar' ? 'دار تالا للإكسسوارات الفاخرة' : 'TALA Luxury Accessories Flagship'}
            </span>
            <h1
              className="font-editorial"
              style={{
                margin: 0,
                fontSize: 'clamp(34px, 5vw, 60px)',
                lineHeight: 1.1,
                maxWidth: 720,
              }}
            >
              {lang === 'ar'
                ? 'أناقة هادئة وتفاصيل مصاغة بعناية'
                : 'Quiet Luxury, Sculpted for Every Moment'}
            </h1>
            <p
              style={{
                margin: 0,
                maxWidth: 560,
                fontSize: 15,
                color: 'var(--text-muted-dark)',
                lineHeight: 1.7,
              }}
            >
              {lang === 'ar'
                ? 'المتجر جاهز لعرض البانرز والقصص والمجموعات والقطع المنشورة فور ربطه بواجهة إدارة الموقع في نظام تالا.'
                : 'Your storefront is ready to showcase published banners, stories, collections, and signature pieces from TALA ERP Website Management.'}
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
              <Link href="/categories" className="btn-cherry liquid-glass-specular">
                {lang === 'ar' ? 'تصفح الأقسام' : 'Explore Categories'}
              </Link>
              <Link href="/collections" className="btn-glass-dark">
                {lang === 'ar' ? 'المجموعات' : 'Discover Collections'}
              </Link>
              <Link href="/new-arrivals" className="btn-glass-dark">
                {lang === 'ar' ? 'وصل حديثاً' : 'New Arrivals'}
              </Link>
            </div>
          </div>
        </section>
      )}

      {sections.map((sec) => {
        if (!sec.enabled) return null;

        if (sec.key === 'hero') {
          if (data.heroBanners.length === 0 && !hasAnySide) return null;
          return (
            <section key="hero" className="tala-container" style={{ paddingBlock: '12px 24px' }}>
              <div className={hasAnySide && data.heroBanners.length > 0 ? 'hero-grid-with-side' : ''}>
                {data.heroBanners.length > 0 && (
                  <BannerCarousel banners={data.heroBanners} variant="hero" />
                )}
                {hasAnySide && (
                  <div className="side-banners-stack">
                    {hasSide1 && <BannerCarousel banners={data.sidePlacements.SIDE_1} variant="side" />}
                    {hasSide2 && <BannerCarousel banners={data.sidePlacements.SIDE_2} variant="side" />}
                  </div>
                )}
              </div>
              <style jsx>{`
                .hero-grid-with-side {
                  display: grid;
                  grid-template-columns: minmax(0, 2.05fr) minmax(0, 1fr);
                  gap: 18px;
                  align-items: stretch;
                }
                .side-banners-stack {
                  display: flex;
                  flex-direction: column;
                  gap: 18px;
                }
                @media (max-width: 1024px) {
                  .hero-grid-with-side {
                    grid-template-columns: 1fr;
                  }
                  .side-banners-stack {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
                  }
                }
              `}</style>
            </section>
          );
        }

        if (sec.key === 'stories') {
          return <StoriesStrip key="stories" groups={data.storyGroups} />;
        }

        if (sec.key === 'categories' && categoriesToRender.length > 0) {
          const title = lang === 'ar' ? sec.titleAr || 'الأقسام المختارة' : sec.title || 'Editorial Categories';
          return (
            <section key="categories" className="tala-container tala-section">
              <RevealBlock>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 24, gap: 12 }}>
                  <h2 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(26px, 3vw, 40px)' }}>
                    {title}
                  </h2>
                  <Link href="/categories" style={{ fontSize: 13, fontWeight: 600, color: 'var(--cherry-rich)' }}>
                    {lang === 'ar' ? 'اكتشفي الكل' : 'Explore All'}
                  </Link>
                </div>
              </RevealBlock>
              <div className="editorial-cat-grid">
                {categoriesToRender.slice(0, 5).map((cat, idx) => {
                  const img = resolveMediaUrl(cat.coverImageUrl || cat.mobileImageUrl);
                  return (
                    <StaggerCard
                      key={cat.slug}
                      index={idx}
                      className={idx === 0 ? 'cat-lead' : undefined}
                      style={{ display: 'flex' }}
                    >
                      <Link
                        href={`/categories/${cat.slug}`}
                        className="editorial-card liquid-glass-specular"
                        style={{
                          position: 'relative',
                          borderRadius: 24,
                          overflow: 'hidden',
                          minHeight: idx === 0 ? 360 : 220,
                          width: '100%',
                          background: 'var(--cherry-burgundy)',
                        }}
                      >
                      {img && (
                        <img
                          src={img}
                          alt={lang === 'ar' ? cat.nameAr : cat.name}
                          loading="lazy"
                          className="editorial-card-img"
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      )}
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(180deg, transparent 35%, rgba(43,1,11,0.84) 100%)',
                        }}
                      />
                      <div
                        style={{
                          position: 'relative',
                          zIndex: 2,
                          height: '100%',
                          padding: 20,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'flex-end',
                          color: '#fff',
                        }}
                      >
                        <h3 className="font-editorial" style={{ margin: 0, fontSize: idx === 0 ? 30 : 22 }}>
                          {lang === 'ar' ? cat.nameAr : cat.name}
                        </h3>
                        {(cat.description || cat.descriptionAr) && (
                          <p style={{ margin: '6px 0 0', fontSize: 13, color: 'rgba(255,231,234,0.85)' }}>
                            {lang === 'ar' ? cat.descriptionAr || cat.description : cat.description}
                          </p>
                        )}
                      </div>
                    </Link>
                    </StaggerCard>
                  );
                })}
              </div>
              <style jsx>{`
                .editorial-cat-grid {
                  display: grid;
                  grid-template-columns: repeat(3, minmax(0, 1fr));
                  gap: 16px;
                }
                :global(.cat-lead) {
                  grid-row: span 2;
                }
                @media (max-width: 900px) {
                  .editorial-cat-grid {
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                  }
                  :global(.cat-lead) {
                    grid-column: span 2;
                    grid-row: span 1;
                  }
                }
                @media (max-width: 560px) {
                  .editorial-cat-grid {
                    grid-template-columns: 1fr;
                  }
                  :global(.cat-lead) {
                    grid-column: span 1;
                  }
                }
              `}</style>
            </section>
          );
        }

        if (sec.key === 'new_arrivals' && data.newArrivals.length > 0) {
          const title = lang === 'ar' ? sec.titleAr || 'وصل حديثاً' : sec.title || 'New Arrivals';
          return (
            <section key="new_arrivals" className="tala-container tala-section">
              <RevealBlock>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 24, gap: 12 }}>
                  <h2 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(26px, 3vw, 40px)' }}>
                    {title}
                  </h2>
                  <Link href="/new-arrivals" style={{ fontSize: 13, fontWeight: 600, color: 'var(--cherry-rich)' }}>
                    {lang === 'ar' ? 'تصفح المنتجات' : 'Explore Pieces'}
                  </Link>
                </div>
              </RevealBlock>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 20 }}>
                {data.newArrivals.slice(0, 8).map((p, idx) => (
                  <StaggerCard key={p.id} index={idx}>
                    <ProductCard product={p} />
                  </StaggerCard>
                ))}
              </div>
            </section>
          );
        }

        if (sec.key === 'collections' && data.featuredCollections.length > 0) {
          const title = lang === 'ar' ? sec.titleAr || 'المجموعات' : sec.title || 'Editorial Collections';
          return (
            <section
              key="collections"
              style={{
                background: 'linear-gradient(180deg, var(--cherry-deep) 0%, var(--cherry-burgundy) 100%)',
                color: 'var(--text-on-dark)',
              }}
              className="tala-section"
            >
              <div className="tala-container">
                <RevealBlock>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 26 }}>
                    <h2 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(28px, 3.2vw, 42px)' }}>
                      {title}
                    </h2>
                    <Link href="/collections" style={{ fontSize: 13, color: 'var(--cherry-coral)', fontWeight: 600 }}>
                      {lang === 'ar' ? 'اكتشف المجموعة' : 'Discover Collections'}
                    </Link>
                  </div>
                </RevealBlock>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
                  {data.featuredCollections.slice(0, 4).map((col, idx) => {
                    const img = resolveMediaUrl(col.coverImageUrl);
                    return (
                      <StaggerCard key={col.slug} index={idx}>
                        <Link
                          href={`/collections/${col.slug}`}
                          className="editorial-card liquid-glass-dark liquid-glass-specular"
                          style={{ borderRadius: 24, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '100%' }}
                        >
                          <div style={{ aspectRatio: '16 / 10', overflow: 'hidden', background: 'rgba(0,0,0,0.2)' }}>
                            {img && (
                              <img
                                src={img}
                                alt={lang === 'ar' ? col.titleAr : col.title}
                                loading="lazy"
                                className="editorial-card-img"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            )}
                          </div>
                          <div style={{ padding: 20 }}>
                            <h3 className="font-editorial" style={{ margin: 0, fontSize: 24 }}>
                              {lang === 'ar' ? col.titleAr : col.title}
                            </h3>
                            {(col.description || col.descriptionAr) && (
                              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-muted-dark)' }}>
                                {lang === 'ar' ? col.descriptionAr || col.description : col.description}
                              </p>
                            )}
                          </div>
                        </Link>
                      </StaggerCard>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        }

        if (sec.key === 'featured_products' && data.featuredProducts.length > 0) {
          const title = lang === 'ar' ? sec.titleAr || 'قطع مختارة' : sec.title || 'Featured Pieces';
          return (
            <section key="featured_products" className="tala-container tala-section">
              <RevealBlock>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 24 }}>
                  <h2 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(26px, 3vw, 40px)' }}>
                    {title}
                  </h2>
                </div>
              </RevealBlock>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 20 }}>
                {data.featuredProducts.slice(0, 8).map((p, idx) => (
                  <StaggerCard key={p.id} index={idx}>
                    <ProductCard product={p} />
                  </StaggerCard>
                ))}
              </div>
            </section>
          );
        }

        return null;
      })}
    </div>
  );
}
