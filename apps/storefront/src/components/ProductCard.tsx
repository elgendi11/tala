'use client';

import React from 'react';
import Link from 'next/link';
import { formatEgpPrice, resolveMediaUrl } from '@/lib/navigation';
import type { PublicProduct } from '@/lib/types';
import { useLanguage } from './LanguageProvider';

export function ProductCard({ product }: { product: PublicProduct }) {
  const { lang } = useLanguage();
  const title = lang === 'ar' ? product.nameAr : product.name;
  const catName = lang === 'ar' ? product.category.nameAr : product.category.name;
  const primaryImg = resolveMediaUrl(product.images[0]);

  return (
    <article
      className="editorial-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <Link
        href={`/products/${product.slug}`}
        style={{
          position: 'relative',
          display: 'block',
          aspectRatio: '3 / 4',
          borderRadius: 20,
          overflow: 'hidden',
          background: 'var(--warm-cream)',
          border: '1px solid var(--glass-border)',
        }}
      >
        {primaryImg ? (
          <img
            src={primaryImg}
            alt={title}
            loading="lazy"
            className="editorial-card-img"
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--cherry-rich)',
              fontSize: 13,
            }}
          >
            TALA
          </div>
        )}

        <div
          style={{
            position: 'absolute',
            top: 12,
            insetInlineStart: 12,
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          {product.isNewArrival && (
            <span
              className="liquid-glass-pill"
              style={{
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: 700,
                color: 'var(--cherry-deep)',
              }}
            >
              {lang === 'ar' ? 'جديد' : 'New'}
            </span>
          )}
          {product.availability && (
            <span
              className="liquid-glass-dark"
              style={{
                padding: '4px 10px',
                fontSize: 11,
                borderRadius: 999,
                color:
                  product.availability === 'AVAILABLE'
                    ? 'var(--cherry-blush)'
                    : 'rgba(255,231,234,0.65)',
              }}
            >
              {product.availability === 'AVAILABLE'
                ? lang === 'ar'
                  ? 'متاح'
                  : 'Available'
                : lang === 'ar'
                  ? 'غير متاح'
                  : 'Unavailable'}
            </span>
          )}
        </div>
      </Link>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingInline: 4 }}>
        <span style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 500 }}>
          {catName}
        </span>
        <Link
          href={`/products/${product.slug}`}
          style={{ fontSize: 16, fontWeight: 600, color: 'var(--cherry-deep)' }}
        >
          {title}
        </Link>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginTop: 2,
          }}
        >
          {product.price !== null ? (
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--cherry-rich)' }}>
              {formatEgpPrice(product.price, lang)}
            </span>
          ) : (
            <span />
          )}
          <Link
            href={`/products/${product.slug}`}
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--cherry-red)',
            }}
          >
            {lang === 'ar' ? 'عرض التفاصيل' : 'View Details'}
          </Link>
        </div>
      </div>
    </article>
  );
}
