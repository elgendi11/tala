'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { resolveMediaUrl, safeDestinationHref } from '@/lib/navigation';
import type { PublicBanner } from '@/lib/types';
import { useLanguage } from './LanguageProvider';
import { LUXURY_EASE, REVEAL_EASE } from './MotionPrimitives';

export function BannerCarousel({
  banners,
  variant = 'hero',
}: {
  banners: PublicBanner[];
  variant?: 'hero' | 'side';
}) {
  const { lang, dir } = useLanguage();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [paused, setPaused] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [manualInteraction, setManualInteraction] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const touchStartX = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  const activeBanners = useMemo(
    () =>
      banners.filter((b) => {
        if (!b.expiresAt) return true;
        const ts = Date.parse(b.expiresAt);
        return Number.isNaN(ts) || ts > nowMs;
      }),
    [banners, nowMs]
  );

  const count = activeBanners.length;
  const safeIndex = count > 0 ? index % count : 0;
  const active = activeBanners[safeIndex];

  useEffect(() => {
    setIndex(0);
  }, [count]);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const canAutoplay = Boolean(
    !reduced && count > 1 && !paused && !tabHidden && active?.autoplay
  );

  useEffect(() => {
    if (!canAutoplay || !active) return;
    const ms = Math.max(2500, active.durationMs || 5500);
    const timer = setTimeout(() => {
      setManualInteraction(false);
      setDirection(1);
      setIndex((prev) => (prev + 1) % count);
    }, ms);
    return () => clearTimeout(timer);
  }, [canAutoplay, count, safeIndex, active]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (paused || tabHidden || reduced) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [paused, tabHidden, reduced, active?.id]);

  if (count === 0 || !active) return null;

  const prev = () => {
    setManualInteraction(true);
    setDirection(-1);
    setIndex((i) => (i - 1 + count) % count);
  };
  const next = () => {
    setManualInteraction(true);
    setDirection(1);
    setIndex((i) => (i + 1) % count);
  };
  const goTo = (targetIdx: number) => {
    setManualInteraction(true);
    setDirection(targetIdx >= safeIndex ? 1 : -1);
    setIndex(targetIdx);
  };

  const headline = lang === 'ar' ? active.headlineAr || active.headline : active.headline || active.headlineAr;
  const subtitle = lang === 'ar' ? active.subtitleAr || active.subtitle : active.subtitle || active.subtitleAr;
  const desc =
    lang === 'ar' ? active.descriptionAr || active.description : active.description || active.descriptionAr;
  const cta = lang === 'ar' ? active.ctaLabelAr || active.ctaLabel : active.ctaLabel || active.ctaLabelAr;
  const dest = safeDestinationHref(active.destinationType, active.destinationRef);

  const desktopSrc = resolveMediaUrl(active.desktopImageUrl);
  const tabletSrc = resolveMediaUrl(active.tabletImageUrl || active.desktopImageUrl);
  const mobileSrc = resolveMediaUrl(active.mobileImageUrl || active.tabletImageUrl || active.desktopImageUrl);
  const videoSrc = resolveMediaUrl(active.videoUrl);

  const isHero = variant === 'hero';
  const durationSec = Math.max(2500, active.durationMs || 5500) / 1000;

  const getMediaVariants = () => {
    if (reduced) {
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0.18 },
      };
    }
    switch (active.transitionStyle) {
      case 'IMAGE_MASK':
        return {
          initial: { clipPath: 'inset(0 0 100% 0)', opacity: 0.85 },
          animate: { clipPath: 'inset(0 0 0% 0)', opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.9, ease: REVEAL_EASE },
        };
      case 'EDITORIAL_SLIDE': {
        const rtlMult = dir === 'rtl' ? -1 : 1;
        return {
          initial: { opacity: 0, x: direction * rtlMult * 44 },
          animate: { opacity: 1, x: 0 },
          exit: { opacity: 0, x: -direction * rtlMult * 30 },
          transition: { duration: 0.72, ease: LUXURY_EASE },
        };
      }
      case 'DISSOLVE':
        return {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.55, ease: LUXURY_EASE },
        };
      case 'CURTAIN_CROSSFADE':
      default:
        return {
          initial: { opacity: 0, scale: 1.04 },
          animate: { opacity: 1, scale: 1 },
          exit: { opacity: 0 },
          transition: { duration: 1.1, ease: REVEAL_EASE },
        };
    }
  };

  const mediaMotion = getMediaVariants();

  return (
    <section
      aria-roledescription="carousel"
      aria-label={headline || (isHero ? 'Main Campaign' : 'Featured Campaign')}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={(e) => {
        if (count <= 1) return;
        if (e.key === 'ArrowLeft') (dir === 'rtl' ? next : prev)();
        if (e.key === 'ArrowRight') (dir === 'rtl' ? prev : next)();
      }}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (count <= 1 || touchStartX.current === null) return;
        const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(dx) > 40) {
          if (dx > 0) (dir === 'rtl' ? next : prev)();
          else (dir === 'rtl' ? prev : next)();
        }
      }}
      tabIndex={count > 1 ? 0 : undefined}
      style={{
        position: 'relative',
        borderRadius: isHero ? 28 : 22,
        overflow: 'hidden',
        minHeight: isHero ? 'clamp(380px, 60vh, 620px)' : 'clamp(220px, 28vh, 298px)',
        background: 'var(--cherry-deep)',
        boxShadow: '0 24px 60px rgba(43, 1, 11, 0.2)',
      }}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={active.id}
          initial={mediaMotion.initial}
          animate={mediaMotion.animate}
          exit={mediaMotion.exit}
          transition={mediaMotion.transition}
          style={{ position: 'absolute', inset: 0 }}
        >
          {videoSrc && !reduced ? (
            <video
              ref={videoRef}
              src={videoSrc}
              poster={desktopSrc || undefined}
              autoPlay
              loop
              muted
              playsInline
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          ) : (
            <picture>
              {mobileSrc && <source media="(max-width: 640px)" srcSet={mobileSrc} />}
              {tabletSrc && <source media="(max-width: 1024px)" srcSet={tabletSrc} />}
              <img
                src={desktopSrc}
                alt={headline || 'TALA Campaign'}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
            </picture>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Editorial Cherry Cola Vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            'linear-gradient(180deg, rgba(43,1,11,0.10) 0%, rgba(43,1,11,0.34) 48%, rgba(43,1,11,0.86) 100%)',
        }}
      />

      {/* Slide Counter Pill */}
      {count > 1 && (
        <div
          className="liquid-glass-dark"
          style={{
            position: 'absolute',
            top: isHero ? 20 : 14,
            insetInlineEnd: isHero ? 22 : 14,
            zIndex: 3,
            borderRadius: 999,
            padding: '5px 12px',
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '0.08em',
          }}
        >
          {String(safeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
        </div>
      )}

      {/* Content Overlay */}
      <div
        aria-live={manualInteraction ? 'polite' : 'off'}
        style={{
          position: 'relative',
          zIndex: 2,
          height: '100%',
          minHeight: isHero ? 'clamp(380px, 60vh, 620px)' : 'clamp(220px, 28vh, 298px)',
          padding: isHero ? 'clamp(22px, 4vw, 48px)' : '20px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          alignItems: 'flex-start',
          gap: 10,
          color: '#fff',
        }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={`copy-${active.id}`}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.16 : 0.45, ease: LUXURY_EASE }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}
          >
            {subtitle && (
              <span
                className="liquid-glass-pill"
                style={{
                  padding: '4px 12px',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  color: 'var(--cherry-deep)',
                }}
              >
                {subtitle}
              </span>
            )}

            {headline && (
              <h2
                className="font-editorial"
                style={{
                  margin: 0,
                  fontSize: isHero ? 'clamp(28px, 4.2vw, 54px)' : 'clamp(20px, 2.2vw, 28px)',
                  lineHeight: 1.12,
                  fontWeight: 600,
                  maxWidth: 680,
                }}
              >
                {headline}
              </h2>
            )}

            {desc && isHero && (
              <p style={{ margin: 0, fontSize: 15, color: 'rgba(255,231,234,0.9)', maxWidth: 540 }}>
                {desc}
              </p>
            )}

            {cta && (
              <div style={{ marginTop: 6 }}>
                {dest.external ? (
                  <a
                    href={dest.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-cherry liquid-glass-specular"
                  >
                    {cta}
                  </a>
                ) : (
                  <Link href={dest.href} className="btn-cherry liquid-glass-specular">
                    {cta}
                  </Link>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Controls shown ONLY when multiple banners exist */}
      {count > 1 && (
        <div
          style={{
            position: 'absolute',
            insetInlineEnd: 16,
            bottom: 16,
            zIndex: 3,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', gap: 6, marginInlineEnd: 4, alignItems: 'center' }}>
            {activeBanners.map((b, idx) => {
              const isCurrent = idx === safeIndex;
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-label={`${lang === 'ar' ? 'شريحة' : 'Slide'} ${idx + 1}`}
                  onClick={() => goTo(idx)}
                  style={{
                    position: 'relative',
                    width: isCurrent ? 28 : 8,
                    height: 8,
                    borderRadius: 999,
                    border: 'none',
                    padding: 0,
                    overflow: 'hidden',
                    cursor: 'pointer',
                    background: 'rgba(255,231,234,0.36)',
                    transition: 'width 260ms var(--ease-luxury)',
                  }}
                >
                  {isCurrent && (
                    <motion.span
                      key={`dot-${active.id}-${canAutoplay ? 'play' : 'stop'}`}
                      initial={{ scaleX: canAutoplay ? 0 : 1 }}
                      animate={{ scaleX: 1 }}
                      transition={
                        canAutoplay
                          ? { duration: durationSec, ease: 'linear' }
                          : { duration: 0.15 }
                      }
                      style={{
                        position: 'absolute',
                        inset: 0,
                        transformOrigin: dir === 'rtl' ? 'right center' : 'left center',
                        background: 'var(--cherry-coral)',
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {!reduced && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? (lang === 'ar' ? 'تشغيل' : 'Resume') : lang === 'ar' ? 'إيقاف مؤقت' : 'Pause'}
              className="btn-glass-dark"
              style={{ minHeight: 34, width: 34, padding: 0 }}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
            </button>
          )}

          <button
            type="button"
            onClick={prev}
            aria-label={lang === 'ar' ? 'السابق' : 'Previous'}
            className="btn-glass-dark"
            style={{ minHeight: 34, width: 34, padding: 0 }}
          >
            <ChevronLeft size={15} />
          </button>

          <button
            type="button"
            onClick={next}
            aria-label={lang === 'ar' ? 'التالي' : 'Next'}
            className="btn-glass-dark"
            style={{ minHeight: 34, width: 34, padding: 0 }}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </section>
  );
}
