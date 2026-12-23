'use client';

import React from 'react';
import Link from 'next/link';
import { Globe } from 'lucide-react';
import { resolveMediaUrl } from '@/lib/navigation';
import type { PublicCategory, PublicCollection, PublicSettings } from '@/lib/types';
import { useLanguage } from './LanguageProvider';

export function StorefrontFooter({
  settings,
  categories,
  collections,
}: {
  settings: PublicSettings;
  categories: PublicCategory[];
  collections: PublicCollection[];
}) {
  const { lang, toggleLang } = useLanguage();
  const socialEntries = Object.entries(settings.socialLinks || {}).filter(
    ([, url]) => typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))
  );

  const logoSrc = resolveMediaUrl(settings.logoUrl);

  return (
    <footer
      style={{
        background: 'linear-gradient(180deg, var(--cherry-burgundy) 0%, var(--cherry-deep) 100%)',
        color: 'var(--text-on-dark)',
        paddingBlock: '56px 28px',
        borderTop: '1px solid rgba(255, 231, 234, 0.16)',
      }}
    >
      <div className="tala-container">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 32,
            marginBottom: 40,
          }}
        >
          {/* Brand */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={lang === 'ar' ? settings.siteNameAr : settings.siteName}
                style={{ height: 34, width: 'auto', objectFit: 'contain', alignSelf: 'flex-start' }}
              />
            ) : (
              <div className="font-editorial" style={{ fontSize: 28, fontWeight: 700, letterSpacing: '0.12em' }}>
                {lang === 'ar' ? settings.siteNameAr : settings.siteName}
              </div>
            )}
            {(settings.storeAddress || settings.storeAddressAr) && (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted-dark)' }}>
                {lang === 'ar' ? settings.storeAddressAr || settings.storeAddress : settings.storeAddress}
              </p>
            )}
            <button
              type="button"
              onClick={toggleLang}
              className="btn-glass-dark"
              style={{ alignSelf: 'flex-start', marginTop: 4 }}
            >
              <Globe size={14} />
              <span>{lang === 'ar' ? 'English Version' : 'النسخة العربية'}</span>
            </button>
          </div>

          {/* Categories */}
          <div>
            <h3 style={{ margin: '0 0 14px', fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--cherry-coral)' }}>
              {lang === 'ar' ? 'الأقسام' : 'Categories'}
            </h3>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {categories.slice(0, 6).map((cat) => (
                <li key={cat.slug}>
                  <Link href={`/categories/${cat.slug}`} style={{ fontSize: 14, color: 'var(--text-muted-dark)' }}>
                    {lang === 'ar' ? cat.nameAr : cat.name}
                  </Link>
                </li>
              ))}
              {categories.length === 0 && (
                <li>
                  <Link href="/categories" style={{ fontSize: 14, color: 'var(--text-muted-dark)' }}>
                    {lang === 'ar' ? 'تصفح الأقسام' : 'Browse Categories'}
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Collections */}
          <div>
            <h3 style={{ margin: '0 0 14px', fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--cherry-coral)' }}>
              {lang === 'ar' ? 'المجموعات' : 'Collections'}
            </h3>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {collections.slice(0, 6).map((col) => (
                <li key={col.slug}>
                  <Link href={`/collections/${col.slug}`} style={{ fontSize: 14, color: 'var(--text-muted-dark)' }}>
                    {lang === 'ar' ? col.titleAr : col.title}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/new-arrivals" style={{ fontSize: 14, color: 'var(--text-muted-dark)' }}>
                  {lang === 'ar' ? 'وصل حديثاً' : 'New Arrivals'}
                </Link>
              </li>
            </ul>
          </div>

          {/* Configured Contact & Social Only */}
          {(settings.contactPhone || settings.contactEmail || socialEntries.length > 0) && (
            <div>
              <h3 style={{ margin: '0 0 14px', fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--cherry-coral)' }}>
                {lang === 'ar' ? 'التواصل' : 'Contact'}
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, color: 'var(--text-muted-dark)' }}>
                {settings.contactPhone && <span>{settings.contactPhone}</span>}
                {settings.contactEmail && (
                  <a href={`mailto:${settings.contactEmail}`}>{settings.contactEmail}</a>
                )}
                {socialEntries.map(([name, url]) => (
                  <a
                    key={name}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ textTransform: 'capitalize' }}
                  >
                    {name}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            borderTop: '1px solid rgba(255, 231, 234, 0.14)',
            paddingTop: 18,
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            fontSize: 12,
            color: 'var(--text-muted-dark)',
          }}
        >
          <span>
            © {new Date().getFullYear()} {lang === 'ar' ? settings.siteNameAr : settings.siteName}
          </span>
          <span>
            {lang === 'ar' ? 'معرض الإكسسوارات النسائية الفاخرة' : 'Luxury Women’s Accessories Flagship'}
          </span>
        </div>
      </div>
    </footer>
  );
}
