'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { resolveMediaUrl } from '@/lib/navigation';
import type { SearchResponse } from '@/lib/types';
import { useLanguage } from './LanguageProvider';
import { ProductCard } from './ProductCard';

export function SearchResultsView({
  initialQuery,
  results,
}: {
  initialQuery: string;
  results: SearchResponse;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  const totalCount =
    results.products.length + results.categories.length + results.collections.length;

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      router.push('/search');
      return;
    }
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <section className="tala-container tala-section">
      <div style={{ marginBottom: 28 }}>
        <h1 className="font-editorial" style={{ margin: 0, fontSize: 'clamp(30px, 4vw, 48px)' }}>
          {lang === 'ar' ? 'البحث في تالا' : 'Search TALA'}
        </h1>
        <p style={{ margin: '8px 0 0', color: 'var(--text-secondary)', fontSize: 15 }}>
          {initialQuery
            ? lang === 'ar'
              ? `نتائج البحث عن "${initialQuery}" (${totalCount})`
              : `Search results for "${initialQuery}" (${totalCount})`
            : lang === 'ar'
              ? 'ابحثي في الإكسسوارات النسائية والأقسام والمجموعات.'
              : 'Search across fine accessories, categories, and collections.'}
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        className="liquid-glass"
        style={{
          padding: 12,
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          maxWidth: 680,
          marginBottom: 34,
        }}
      >
        <Search size={18} style={{ color: 'var(--cherry-rich)', marginInlineStart: 8, flexShrink: 0 }} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            lang === 'ar'
              ? 'ابحثي عن حقيبة، سوار، مجموعة...'
              : 'Search pieces, categories, collections...'
          }
          aria-label={lang === 'ar' ? 'كلمة البحث' : 'Search query'}
          style={{
            flex: 1,
            border: 'none',
            background: 'transparent',
            outline: 'none',
            fontSize: 15,
            color: 'var(--cherry-deep)',
          }}
        />
        <button type="submit" className="btn-cherry" style={{ minHeight: 40, padding: '0 20px' }}>
          {lang === 'ar' ? 'بحث' : 'Search'}
        </button>
      </form>

      {initialQuery && totalCount === 0 && (
        <div className="liquid-glass" style={{ padding: 42, borderRadius: 26, textAlign: 'center' }}>
          <p style={{ margin: '0 0 16px', color: 'var(--text-secondary)' }}>
            {lang === 'ar'
              ? 'لم نعثر على نتائج مطابقة لكلمة البحث الحالية.'
              : 'No public pieces, categories, or collections matched your query.'}
          </p>
          <Link href="/categories" className="btn-cherry">
            {lang === 'ar' ? 'تصفحي الأقسام' : 'Browse Categories'}
          </Link>
        </div>
      )}

      {(results.categories.length > 0 || results.collections.length > 0) && (
        <div style={{ marginBottom: 36 }}>
          <h2 className="font-editorial" style={{ margin: '0 0 16px', fontSize: 26 }}>
            {lang === 'ar' ? 'الأقسام والمجموعات المطابقة' : 'Matching Categories & Collections'}
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {results.categories.map((cat) => (
              <Link
                key={`cat-${cat.slug}`}
                href={`/categories/${cat.slug}`}
                className="liquid-glass"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 16px',
                  borderRadius: 999,
                  fontWeight: 600,
                  fontSize: 14,
                }}
              >
                {cat.coverImageUrl && (
                  <img
                    src={resolveMediaUrl(cat.coverImageUrl)}
                    alt={lang === 'ar' ? cat.nameAr : cat.name}
                    style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }}
                  />
                )}
                <span>{lang === 'ar' ? cat.nameAr : cat.name}</span>
              </Link>
            ))}

            {results.collections.map((col) => (
              <Link
                key={`col-${col.slug}`}
                href={`/collections/${col.slug}`}
                className="liquid-glass-dark"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 16px',
                  borderRadius: 999,
                  fontWeight: 600,
                  fontSize: 14,
                }}
              >
                {col.coverImageUrl && (
                  <img
                    src={resolveMediaUrl(col.coverImageUrl)}
                    alt={lang === 'ar' ? col.titleAr : col.title}
                    style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }}
                  />
                )}
                <span>{lang === 'ar' ? col.titleAr : col.title}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {results.products.length > 0 && (
        <div>
          <h2 className="font-editorial" style={{ margin: '0 0 20px', fontSize: 28 }}>
            {lang === 'ar' ? 'القطع المطابقة' : 'Matching Pieces'}
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
              gap: 22,
            }}
          >
            {results.products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
