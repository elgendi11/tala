'use client';

import React from 'react';
import Link from 'next/link';
import { resolveMediaUrl } from '@/lib/navigation';
import { useLanguage } from './LanguageProvider';

export interface CatalogIndexCardItem {
  slug: string;
  title: string;
  titleAr: string;
  description?: string | null;
  descriptionAr?: string | null;
  imageUrl?: string | null;
}

export function CatalogIndexView({
  headingAr,
  headingEn,
  subtitleAr,
  subtitleEn,
  basePath,
  items,
  emptyAr,
  emptyEn,
}: {
  headingAr: string;
  headingEn: string;
  subtitleAr: string;
  subtitleEn: string;
  basePath: '/categories' | '/collections';
  items: CatalogIndexCardItem[];
  emptyAr: string;
  emptyEn: string;
}) {
  const { lang } = useLanguage();

  return (
    <section className="tala-container tala-section">
      <div style={{ marginBottom: 32 }}>
        <h1 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(30px, 4vw, 50px)' }}>
          {lang === 'ar' ? headingAr : headingEn}
        </h1>
        <p style={{ margin: '10px 0 0', maxWidth: 640, color: 'var(--text-secondary)', fontSize: 15 }}>
          {lang === 'ar' ? subtitleAr : subtitleEn}
        </p>
      </div>

      {items.length === 0 ? (
        <div className="liquid-glass" style={{ padding: 48, borderRadius: 26, textAlign: 'center' }}>
          <p style={{ margin: '0 0 18px', color: 'var(--text-secondary)' }}>
            {lang === 'ar' ? emptyAr : emptyEn}
          </p>
          <Link href="/" className="btn-cherry">
            {lang === 'ar' ? 'العودة للرئيسية' : 'Back to Home'}
          </Link>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: 22,
          }}
        >
          {items.map((item) => {
            const img = resolveMediaUrl(item.imageUrl);
            const title = lang === 'ar' ? item.titleAr : item.title;
            const desc =
              lang === 'ar'
                ? item.descriptionAr || item.description
                : item.description || item.descriptionAr;

            return (
              <Link
                key={item.slug}
                href={`${basePath}/${item.slug}`}
                className="editorial-card"
                style={{
                  position: 'relative',
                  borderRadius: 24,
                  overflow: 'hidden',
                  minHeight: 320,
                  background: 'var(--cherry-burgundy)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                }}
              >
                {img && (
                  <img
                    src={img}
                    alt={title}
                    loading="lazy"
                    className="editorial-card-img"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                    }}
                  />
                )}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background:
                      'linear-gradient(180deg, rgba(43,1,11,0.08) 25%, rgba(43,1,11,0.88) 100%)',
                  }}
                />
                <div style={{ position: 'relative', zIndex: 2, padding: 24, color: '#fff' }}>
                  <h2 className="font-editorial" style={{ margin: 0, fontSize: 28, lineHeight: 1.15 }}>
                    {title}
                  </h2>
                  {desc && (
                    <p
                      style={{
                        margin: '8px 0 0',
                        fontSize: 13,
                        color: 'rgba(255,231,234,0.86)',
                        lineHeight: 1.6,
                      }}
                    >
                      {desc}
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
