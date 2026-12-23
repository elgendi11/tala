'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Globe, Menu, Search, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { resolveMediaUrl } from '@/lib/navigation';
import type { PublicSettings } from '@/lib/types';
import { useLanguage } from './LanguageProvider';
import { LUXURY_EASE } from './MotionPrimitives';
import { SearchOverlay } from './SearchOverlay';

export function StorefrontHeader({ settings }: { settings: PublicSettings }) {
  const { lang, toggleLang } = useLanguage();
  const reduced = useReducedMotion();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const navItems = [
    { href: '/', labelAr: 'الرئيسية', labelEn: 'Home' },
    { href: '/categories', labelAr: 'الأقسام', labelEn: 'Categories' },
    { href: '/collections', labelAr: 'المجموعات', labelEn: 'Collections' },
    { href: '/new-arrivals', labelAr: 'وصل حديثاً', labelEn: 'New Arrivals' },
  ];

  const logoSrc = resolveMediaUrl(settings.logoUrl);

  return (
    <>
      <a href="#main-content" className="skip-link">
        {lang === 'ar' ? 'تخطي إلى المحتوى' : 'Skip to main content'}
      </a>
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          padding: '12px clamp(12px, 3vw, 32px)',
        }}
      >
        <div
          className="liquid-glass"
          style={{
            maxWidth: 1400,
            marginInline: 'auto',
            borderRadius: 999,
            padding: '10px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          {/* Brand Logo */}
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              fontWeight: 700,
              letterSpacing: '0.16em',
              fontSize: 18,
              color: 'var(--cherry-deep)',
            }}
          >
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={lang === 'ar' ? settings.siteNameAr : settings.siteName}
                style={{ height: 32, width: 'auto', objectFit: 'contain' }}
              />
            ) : (
              <span className="font-editorial" style={{ fontSize: 24, fontWeight: 700 }}>
                {lang === 'ar' ? settings.siteNameAr : settings.siteName}
              </span>
            )}
          </Link>

          {/* Desktop Nav */}
          <nav
            aria-label={lang === 'ar' ? 'التنقل الرئيسي' : 'Primary Navigation'}
            style={{ display: 'flex', alignItems: 'center', gap: 22 }}
            className="desktop-nav"
          >
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  fontSize: 14,
                  fontWeight: 500,
                  color: 'var(--cherry-deep)',
                  padding: '6px 4px',
                  transition: 'color 180ms ease',
                }}
              >
                {lang === 'ar' ? item.labelAr : item.labelEn}
              </Link>
            ))}
          </nav>

          {/* Controls: Search + Language Switcher + Mobile Menu (No cart/account icons) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={lang === 'ar' ? 'بحث' : 'Search'}
              className="btn-glass"
              style={{ minHeight: 38, padding: '0 14px' }}
            >
              <Search size={16} />
              <span className="hide-xs" style={{ fontSize: 13 }}>
                {lang === 'ar' ? 'بحث' : 'Search'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleLang}
              aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
              className="btn-glass"
              style={{ minHeight: 38, padding: '0 12px', fontSize: 12 }}
            >
              <Globe size={15} />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={lang === 'ar' ? 'القائمة' : 'Menu'}
              aria-expanded={mobileOpen}
              className="btn-glass mobile-menu-btn"
              style={{ minHeight: 38, width: 38, padding: 0 }}
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              key="mobile-nav-drawer"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: reduced ? 0.14 : 0.24, ease: LUXURY_EASE }}
              className="liquid-glass-dark"
              style={{
                maxWidth: 1400,
                margin: '10px auto 0',
                borderRadius: 24,
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 14,
                    fontSize: 15,
                    fontWeight: 500,
                    background: 'rgba(255, 231, 234, 0.08)',
                  }}
                >
                  {lang === 'ar' ? item.labelAr : item.labelEn}
                </Link>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <style jsx>{`
        .mobile-menu-btn {
          display: none;
        }
        @media (max-width: 860px) {
          .desktop-nav {
            display: none !important;
          }
          .mobile-menu-btn {
            display: inline-flex !important;
          }
        }
        @media (max-width: 480px) {
          .hide-xs {
            display: none;
          }
        }
      `}</style>

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
