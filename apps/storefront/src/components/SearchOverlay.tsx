'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Search, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { PUBLIC_API_BASE, resolveMediaUrl } from '@/lib/navigation';
import type { SearchResponse } from '@/lib/types';
import { useLanguage } from './LanguageProvider';
import { LUXURY_EASE } from './MotionPrimitives';

export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang } = useLanguage();
  const reduced = useReducedMotion();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setResults(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `${PUBLIC_API_BASE}/v1/public/storefront/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          setResults((await res.json()) as SearchResponse);
        }
      } catch {
        // ignore abort or network error
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onClose();
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="search-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'ar' ? 'البحث في المنتجات' : 'Search Products'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.16 : 0.24, ease: LUXURY_EASE }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(22, 4, 9, 0.66)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            padding: 'clamp(16px, 5vw, 56px) 16px',
            overflowY: 'auto',
          }}
        >
          <motion.div
            className="liquid-glass"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.98 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: reduced ? 0.16 : 0.28, ease: LUXURY_EASE }}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 760,
              marginInline: 'auto',
              borderRadius: 28,
              padding: 'clamp(18px, 3vw, 28px)',
            }}
          >
        <form onSubmit={handleSubmit} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Search size={18} style={{ color: 'var(--cherry-rich)', flexShrink: 0 }} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'ar'
                ? 'ابحثي عن حقيبة، مجوهرات، مجموعة...'
                : 'Search pieces, categories, collections...'
            }
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              fontSize: 16,
              color: 'var(--cherry-deep)',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            className="btn-cherry"
            style={{ minHeight: 38, padding: '0 16px', fontSize: 13 }}
          >
            {lang === 'ar' ? 'بحث' : 'Search'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="btn-glass"
            style={{ minHeight: 38, width: 38, padding: 0 }}
          >
            <X size={16} />
          </button>
        </form>

        {loading && (
          <p style={{ margin: '18px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            {lang === 'ar' ? 'جارٍ البحث...' : 'Searching...'}
          </p>
        )}

        {results && (
          <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {results.products.length === 0 &&
              results.categories.length === 0 &&
              results.collections.length === 0 && (
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                  {lang === 'ar' ? 'لا توجد نتائج مطابقة.' : 'No matching public items found.'}
                </p>
              )}

            {results.products.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--cherry-rich)', marginBottom: 8 }}>
                  {lang === 'ar' ? 'المنتجات' : 'Products'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
                  {results.products.slice(0, 6).map((p) => (
                    <Link
                      key={p.slug}
                      href={`/products/${p.slug}`}
                      onClick={onClose}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: 8,
                        borderRadius: 14,
                        background: 'rgba(255,255,255,0.65)',
                        border: '1px solid var(--glass-border)',
                      }}
                    >
                      {p.images[0] && (
                        <img
                          src={resolveMediaUrl(p.images[0])}
                          alt={lang === 'ar' ? p.nameAr : p.name}
                          style={{ width: 46, height: 46, objectFit: 'cover', borderRadius: 10 }}
                        />
                      )}
                      <span style={{ fontSize: 13, fontWeight: 600 }}>
                        {lang === 'ar' ? p.nameAr : p.name}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {(results.categories.length > 0 || results.collections.length > 0) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {results.categories.map((c) => (
                  <Link
                    key={c.slug}
                    href={`/categories/${c.slug}`}
                    onClick={onClose}
                    className="liquid-glass-pill"
                    style={{ padding: '6px 14px', fontSize: 13 }}
                  >
                    {lang === 'ar' ? c.nameAr : c.name}
                  </Link>
                ))}
                {results.collections.map((c) => (
                  <Link
                    key={c.slug}
                    href={`/collections/${c.slug}`}
                    onClick={onClose}
                    className="liquid-glass-pill"
                    style={{ padding: '6px 14px', fontSize: 13 }}
                  >
                    {lang === 'ar' ? c.titleAr : c.title}
                  </Link>
                ))}
              </div>
            )}

            <Link
              href={`/search?q=${encodeURIComponent(query.trim())}`}
              onClick={onClose}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--cherry-rich)',
              }}
            >
              <span>{lang === 'ar' ? 'عرض جميع النتائج' : 'View all results'}</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
