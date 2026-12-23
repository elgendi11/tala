'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from './LanguageProvider';

export function NotFoundView() {
  const { lang } = useLanguage();

  return (
    <section className="tala-container tala-section" style={{ textAlign: 'center' }}>
      <div
        className="liquid-glass"
        style={{ maxWidth: 620, marginInline: 'auto', padding: '56px 32px', borderRadius: 28 }}
      >
        <div
          className="font-editorial"
          style={{ fontSize: 64, fontWeight: 700, color: 'var(--cherry-rich)', lineHeight: 1 }}
        >
          404
        </div>
        <h1 className="font-editorial" style={{ margin: '14px 0 10px', fontSize: 32 }}>
          {lang === 'ar' ? 'هذه الصفحة غير متاحة' : 'Piece Not Found'}
        </h1>
        <p style={{ margin: '0 0 26px', color: 'var(--text-secondary)', fontSize: 15 }}>
          {lang === 'ar'
            ? 'قد تكون هذه القطعة أو المجموعة أُرشفت أو تغيّر رابطها.'
            : 'The requested piece, category, or collection is unavailable or no longer published.'}
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/" className="btn-cherry">
            {lang === 'ar' ? 'العودة للرئيسية' : 'Return Home'}
          </Link>
          <Link href="/categories" className="btn-glass">
            {lang === 'ar' ? 'تصفح الأقسام' : 'Browse Categories'}
          </Link>
        </div>
      </div>
    </section>
  );
}
