'use client';

import React, { useMemo, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { PublicProduct } from '@/lib/types';
import { useLanguage } from './LanguageProvider';
import { LUXURY_EASE, StaggerCard } from './MotionPrimitives';
import { ProductCard } from './ProductCard';

export function CatalogBrowser({
  titleAr,
  titleEn,
  descriptionAr,
  descriptionEn,
  products,
}: {
  titleAr: string;
  titleEn: string;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
  products: PublicProduct[];
}) {
  const { lang } = useLanguage();
  const reduced = useReducedMotion();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'featured' | 'newest' | 'price_asc' | 'price_desc'>('featured');
  const [color, setColor] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const colors = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) =>
      p.variants.forEach((v) => {
        if (v.color) set.add(v.color);
      })
    );
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (availableOnly && p.availability !== 'AVAILABLE') return false;
      if (color && !p.variants.some((v) => v.color?.toLowerCase() === color.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.nameAr.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.descriptionAr || '').toLowerCase().includes(q)
      );
    });

    if (sort === 'price_asc') {
      return list.slice().sort((a, b) => (a.price ?? 9e9) - (b.price ?? 9e9));
    }
    if (sort === 'price_desc') {
      return list.slice().sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    }
    if (sort === 'newest') {
      return list.slice().sort((a, b) => Number(b.isNewArrival) - Number(a.isNewArrival));
    }
    return list;
  }, [products, search, sort, color, availableOnly]);

  const FilterControls = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={lang === 'ar' ? 'تصفية بالاسم...' : 'Filter by name...'}
        style={{
          padding: '9px 14px',
          borderRadius: 999,
          border: '1px solid var(--glass-border)',
          background: 'rgba(255,255,255,0.8)',
          minWidth: 180,
          fontSize: 13,
        }}
      />

      {colors.length > 0 && (
        <select
          value={color}
          onChange={(e) => setColor(e.target.value)}
          aria-label={lang === 'ar' ? 'اللون' : 'Color'}
          style={{
            padding: '9px 14px',
            borderRadius: 999,
            border: '1px solid var(--glass-border)',
            background: 'rgba(255,255,255,0.8)',
            fontSize: 13,
          }}
        >
          <option value="">{lang === 'ar' ? 'كل الألوان' : 'All Colors'}</option>
          {colors.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}

      <select
        value={sort}
        onChange={(e) => setSort(e.target.value as typeof sort)}
        aria-label={lang === 'ar' ? 'الترتيب' : 'Sort'}
        style={{
          padding: '9px 14px',
          borderRadius: 999,
          border: '1px solid var(--glass-border)',
          background: 'rgba(255,255,255,0.8)',
          fontSize: 13,
        }}
      >
        <option value="featured">{lang === 'ar' ? 'المميزة' : 'Featured'}</option>
        <option value="newest">{lang === 'ar' ? 'الأحدث' : 'Newest'}</option>
        <option value="price_asc">{lang === 'ar' ? 'السعر: الأقل للأعلى' : 'Price: Low to High'}</option>
        <option value="price_desc">{lang === 'ar' ? 'السعر: الأعلى للأقل' : 'Price: High to Low'}</option>
      </select>

      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={availableOnly}
          onChange={(e) => setAvailableOnly(e.target.checked)}
        />
        {lang === 'ar' ? 'المتاح فقط' : 'Available Only'}
      </label>
    </div>
  );

  return (
    <section className="tala-container tala-section">
      <div style={{ marginBottom: 28 }}>
        <h1 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(30px, 4vw, 48px)' }}>
          {lang === 'ar' ? titleAr : titleEn}
        </h1>
        {(descriptionAr || descriptionEn) && (
          <p style={{ margin: '10px 0 0', maxWidth: 680, color: 'var(--text-secondary)', fontSize: 15 }}>
            {lang === 'ar' ? descriptionAr || descriptionEn : descriptionEn || descriptionAr}
          </p>
        )}
      </div>

      <div
        className="liquid-glass"
        style={{
          padding: 14,
          borderRadius: 20,
          marginBottom: 24,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cherry-rich)' }}>
          {lang === 'ar' ? `${filtered.length} قطعة` : `${filtered.length} Pieces`}
        </span>

        <div className="desktop-filters">{FilterControls}</div>

        <button
          type="button"
          className="btn-glass mobile-filter-btn"
          style={{ minHeight: 38, padding: '0 14px', fontSize: 13 }}
          onClick={() => setDrawerOpen(true)}
        >
          <SlidersHorizontal size={15} />
          <span>{lang === 'ar' ? 'تصفية وترتيب' : 'Filter & Sort'}</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="liquid-glass" style={{ padding: 40, borderRadius: 24, textAlign: 'center' }}>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {lang === 'ar' ? 'لا توجد قطع مطابقة لخيارات البحث الحالية.' : 'No pieces match the selected filters.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 22 }}>
          {filtered.map((p, idx) => (
            <StaggerCard key={p.id} index={idx}>
              <ProductCard product={p} />
            </StaggerCard>
          ))}
        </div>
      )}

      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            key="filter-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.14 : 0.22 }}
            onClick={() => setDrawerOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 70,
              background: 'rgba(22,4,9,0.6)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'flex-end',
            }}
          >
            <motion.div
              className="liquid-glass"
              initial={reduced ? { opacity: 0 } : { y: '100%' }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: '100%' }}
              transition={{ duration: reduced ? 0.14 : 0.32, ease: LUXURY_EASE }}
              onClick={(e) => e.stopPropagation()}
              style={{ width: '100%', borderRadius: '24px 24px 0 0', padding: 20 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <strong>{lang === 'ar' ? 'تصفية المنتجات' : 'Filter Products'}</strong>
                <button type="button" onClick={() => setDrawerOpen(false)} className="btn-glass" style={{ minHeight: 34, width: 34, padding: 0 }}>
                  <X size={16} />
                </button>
              </div>
              {FilterControls}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style jsx>{`
        .mobile-filter-btn {
          display: none;
        }
        @media (max-width: 768px) {
          .desktop-filters {
            display: none;
          }
          .mobile-filter-btn {
            display: inline-flex;
          }
        }
      `}</style>
    </section>
  );
}
