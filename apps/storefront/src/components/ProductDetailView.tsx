'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Maximize2, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { formatEgpPrice, resolveMediaUrl } from '@/lib/navigation';
import type { PublicProduct } from '@/lib/types';
import { useLanguage } from './LanguageProvider';
import { LUXURY_EASE } from './MotionPrimitives';
import { ProductCard } from './ProductCard';

export function ProductDetailView({
  product,
  relatedProducts,
}: {
  product: PublicProduct;
  relatedProducts: PublicProduct[];
}) {
  const { lang } = useLanguage();
  const reduced = useReducedMotion();
  const [imgIdx, setImgIdx] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState(product.variants[0]?.id || '');
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0] ?? null;

  const displayPrice = selectedVariant?.price ?? product.price;
  const displayAvailability = selectedVariant?.availability ?? product.availability;
  const activeImage = resolveMediaUrl(product.images[imgIdx] || product.images[0]);

  const title = lang === 'ar' ? product.nameAr : product.name;
  const description = lang === 'ar' ? product.descriptionAr || product.description : product.description || product.descriptionAr;

  return (
    <section className="tala-container tala-section">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link href="/">{lang === 'ar' ? 'الرئيسية' : 'Home'}</Link>
        <span>/</span>
        <Link href={`/categories/${product.category.slug}`}>
          {lang === 'ar' ? product.category.nameAr : product.category.name}
        </Link>
        <span>/</span>
        <span style={{ color: 'var(--cherry-deep)', fontWeight: 600 }}>{title}</span>
      </nav>

      <div className="pdp-grid">
        {/* Gallery */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              position: 'relative',
              aspectRatio: '3 / 4',
              borderRadius: 26,
              overflow: 'hidden',
              background: 'var(--warm-cream)',
              border: '1px solid var(--glass-border)',
            }}
          >
            {activeImage ? (
              <img
                src={activeImage}
                alt={title}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div style={{ height: '100%', display: 'grid', placeItems: 'center' }}>TALA</div>
            )}
            {activeImage && (
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label={lang === 'ar' ? 'تكبير الصورة' : 'Zoom image'}
                className="btn-glass-dark"
                style={{ position: 'absolute', bottom: 14, insetInlineEnd: 14, minHeight: 38, width: 38, padding: 0 }}
              >
                <Maximize2 size={15} />
              </button>
            )}
          </div>

          {product.images.length > 1 && (
            <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
              {product.images.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => setImgIdx(idx)}
                  style={{
                    flex: '0 0 auto',
                    width: 74,
                    height: 92,
                    padding: 0,
                    borderRadius: 14,
                    overflow: 'hidden',
                    border: idx === imgIdx ? '2px solid var(--cherry-red)' : '1px solid var(--glass-border)',
                    cursor: 'pointer',
                    background: 'transparent',
                  }}
                >
                  <img
                    src={resolveMediaUrl(url)}
                    alt={`${title} ${idx + 1}`}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Luxury Editorial Product Info (Discovery Only — No Cart / Checkout) */}
        <div className="liquid-glass" style={{ borderRadius: 28, padding: 'clamp(22px, 3.5vw, 38px)', alignSelf: 'start', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link
              href={`/categories/${product.category.slug}`}
              className="liquid-glass-pill"
              style={{ padding: '4px 12px', fontSize: 12, fontWeight: 600 }}
            >
              {lang === 'ar' ? product.category.nameAr : product.category.name}
            </Link>
            {product.isNewArrival && (
              <span className="liquid-glass-pill" style={{ padding: '4px 12px', fontSize: 12, fontWeight: 700, color: 'var(--cherry-red)' }}>
                {lang === 'ar' ? 'وصل حديثاً' : 'New Arrival'}
              </span>
            )}
          </div>

          <h1 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(28px, 3.5vw, 44px)', lineHeight: 1.15 }}>
            {title}
          </h1>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            {displayPrice !== null && (
              <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--cherry-rich)' }}>
                {formatEgpPrice(displayPrice, lang)}
              </span>
            )}
            {displayAvailability && (
              <span
                style={{
                  padding: '4px 12px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  background:
                    displayAvailability === 'AVAILABLE'
                      ? 'rgba(143, 0, 26, 0.1)'
                      : 'rgba(43, 1, 11, 0.08)',
                  color:
                    displayAvailability === 'AVAILABLE'
                      ? 'var(--cherry-rich)'
                      : 'var(--text-secondary)',
                }}
              >
                {displayAvailability === 'AVAILABLE'
                  ? lang === 'ar'
                    ? 'متاح في البوتيك'
                    : 'Available in Boutique'
                  : lang === 'ar'
                    ? 'غير متاح حالياً'
                    : 'Currently Unavailable'}
              </span>
            )}
          </div>

          {description && (
            <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.75 }}>
              {description}
            </p>
          )}

          {product.variants.length > 0 && (
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
                {lang === 'ar' ? 'الخيارات والألوان المتوفرة' : 'Available Options & Finishes'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {product.variants.map((v) => {
                  const selected = v.id === selectedVariant?.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className={selected ? 'btn-cherry' : 'btn-glass'}
                      style={{ minHeight: 38, padding: '6px 14px', fontSize: 13 }}
                    >
                      {lang === 'ar' ? v.variantNameAr : v.variantName}
                      {v.color ? ` · ${v.color}` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div
            style={{
              marginTop: 8,
              paddingTop: 16,
              borderTop: '1px solid var(--glass-border)',
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <Link href={`/categories/${product.category.slug}`} className="btn-cherry">
              {lang === 'ar' ? 'تصفح المزيد من القسم' : 'Discover More in Category'}
            </Link>
            <Link href="/collections" className="btn-glass">
              {lang === 'ar' ? 'اكتشف المجموعات' : 'Explore Collections'}
            </Link>
          </div>
        </div>
      </div>

      {relatedProducts.length > 0 && (
        <div style={{ marginTop: 64 }}>
          <h2 className="font-editorial" style={{ margin: '0 0 22px', fontSize: 30 }}>
            {lang === 'ar' ? 'قطع مقترحة لكِ' : 'Curated Pairings'}
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 20 }}>
            {relatedProducts.map((rp) => (
              <ProductCard key={rp.id} product={rp} />
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {zoomOpen && activeImage && (
          <motion.div
            key="pdp-zoom-modal"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.14 : 0.24, ease: LUXURY_EASE }}
            onClick={() => setZoomOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 80,
              background: 'rgba(22,4,9,0.9)',
              backdropFilter: 'blur(16px)',
              display: 'grid',
              placeItems: 'center',
              padding: 20,
            }}
          >
            <button
              type="button"
              onClick={() => setZoomOpen(false)}
              aria-label={lang === 'ar' ? 'إغلاق التكبير' : 'Close zoom'}
              className="btn-glass-dark"
              style={{ position: 'absolute', top: 20, insetInlineEnd: 20, minHeight: 40, width: 40, padding: 0 }}
            >
              <X size={18} />
            </button>
            <motion.img
              src={activeImage}
              alt={title}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              transition={{ duration: reduced ? 0.14 : 0.28, ease: LUXURY_EASE }}
              onClick={(e) => e.stopPropagation()}
              style={{ maxHeight: '90vh', maxWidth: '92vw', objectFit: 'contain', borderRadius: 16 }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <style jsx>{`
        .pdp-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
          gap: clamp(22px, 4vw, 48px);
          align-items: start;
        }
        @media (max-width: 860px) {
          .pdp-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </section>
  );
}
