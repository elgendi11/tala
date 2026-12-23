'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { resolveMediaUrl, safeDestinationHref } from '@/lib/navigation';
import type { PublicStoryGroup } from '@/lib/types';
import { useLanguage } from './LanguageProvider';
import { LUXURY_EASE } from './MotionPrimitives';

export function StoriesStrip({ groups }: { groups: PublicStoryGroup[] }) {
  const { lang, dir } = useLanguage();
  const reduced = useReducedMotion();

  const [activeGroupIdx, setActiveGroupIdx] = useState<number | null>(null);
  const [activeItemIdx, setActiveItemIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [muted, setMuted] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);
  const [progress, setProgress] = useState(0);
  const [viewedGroupIds, setViewedGroupIds] = useState<Record<string, boolean>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerRef = useRef<{ x: number; y: number; downAt: number; held: boolean } | null>(null);
  const elapsedMsRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const activeGroups = useMemo(() => {
    const isNotExpired = (iso?: string | null) => {
      if (!iso) return true;
      const ts = Date.parse(iso);
      return Number.isNaN(ts) || ts > nowMs;
    };
    return groups
      .filter((g) => isNotExpired(g.expiresAt))
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => isNotExpired(item.expiresAt)),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, nowMs]);

  const activeGroup = activeGroupIdx !== null ? activeGroups[activeGroupIdx] ?? null : null;
  const activeItem = activeGroup?.items[activeItemIdx] ?? null;

  const closeViewer = useCallback(() => {
    setActiveGroupIdx(null);
    setActiveItemIdx(0);
    setIsPaused(false);
    setIsHolding(false);
    setProgress(0);
    elapsedMsRef.current = 0;
  }, []);

  const openGroup = useCallback(
    (idx: number) => {
      const target = activeGroups[idx];
      if (!target) return;
      setActiveGroupIdx(idx);
      setActiveItemIdx(0);
      setIsPaused(false);
      setIsHolding(false);
      setProgress(0);
      elapsedMsRef.current = 0;
      setViewedGroupIds((prev) => ({ ...prev, [target.id]: true }));
    },
    [activeGroups]
  );

  const nextItem = useCallback(() => {
    if (!activeGroup || activeGroupIdx === null) return;
    setProgress(0);
    elapsedMsRef.current = 0;
    if (activeItemIdx + 1 < activeGroup.items.length) {
      setActiveItemIdx((i) => i + 1);
    } else if (activeGroupIdx + 1 < activeGroups.length) {
      const nextG = activeGroups[activeGroupIdx + 1];
      setActiveGroupIdx(activeGroupIdx + 1);
      setActiveItemIdx(0);
      if (nextG) setViewedGroupIds((prev) => ({ ...prev, [nextG.id]: true }));
    } else {
      closeViewer();
    }
  }, [activeGroup, activeGroupIdx, activeItemIdx, activeGroups, closeViewer]);

  const prevItem = useCallback(() => {
    if (!activeGroup || activeGroupIdx === null) return;
    setProgress(0);
    elapsedMsRef.current = 0;
    if (activeItemIdx > 0) {
      setActiveItemIdx((i) => i - 1);
    } else if (activeGroupIdx > 0) {
      const prevG = activeGroups[activeGroupIdx - 1];
      setActiveGroupIdx(activeGroupIdx - 1);
      setActiveItemIdx(Math.max(0, prevG.items.length - 1));
      if (prevG) setViewedGroupIds((prev) => ({ ...prev, [prevG.id]: true }));
    }
  }, [activeGroup, activeGroupIdx, activeItemIdx, activeGroups]);

  const nextGroup = useCallback(() => {
    if (activeGroupIdx === null) return;
    if (activeGroupIdx + 1 < activeGroups.length) {
      openGroup(activeGroupIdx + 1);
    } else {
      closeViewer();
    }
  }, [activeGroupIdx, activeGroups.length, openGroup, closeViewer]);

  const prevGroup = useCallback(() => {
    if (activeGroupIdx === null) return;
    if (activeGroupIdx > 0) {
      openGroup(activeGroupIdx - 1);
    } else {
      setActiveItemIdx(0);
      setProgress(0);
      elapsedMsRef.current = 0;
    }
  }, [activeGroupIdx, openGroup]);

  // Reset item progress when active item changes
  useEffect(() => {
    setProgress(0);
    elapsedMsRef.current = 0;
    lastFrameRef.current = null;
  }, [activeGroup?.id, activeItem?.id]);

  // Keyboard navigation while Story modal is open
  useEffect(() => {
    if (!activeGroup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeViewer();
      } else if (e.key === 'ArrowLeft') {
        (dir === 'rtl' ? nextItem : prevItem)();
      } else if (e.key === 'ArrowRight') {
        (dir === 'rtl' ? prevItem : nextItem)();
      } else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLAnchorElement)) {
        e.preventDefault();
        setIsPaused((p) => !p);
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((m) => !m);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeGroup, dir, closeViewer, nextItem, prevItem]);

  // Image auto-progression timer (respects reduced-motion, pause, hold, and tab visibility)
  const effectivePaused = isPaused || isHolding || tabHidden;

  useEffect(() => {
    if (!activeItem || activeItem.mediaType !== 'IMAGE' || effectivePaused || reduced) {
      lastFrameRef.current = null;
      return;
    }

    const totalMs = Math.max(2000, activeItem.durationMs || 5000);
    let rafId = 0;

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const delta = now - lastFrameRef.current;
      lastFrameRef.current = now;
      elapsedMsRef.current += delta;
      const pct = Math.min(1, elapsedMsRef.current / totalMs);
      setProgress(pct);
      if (pct >= 1) {
        nextItem();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [activeItem, effectivePaused, reduced, nextItem]);

  // Sync HTML5 video play/pause & mute state
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || activeItem?.mediaType !== 'VIDEO') return;
    vid.muted = muted;
    if (effectivePaused) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [activeItem?.id, activeItem?.mediaType, effectivePaused, muted]);

  if (activeGroups.length === 0) return null;

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    pointerRef.current = { x: e.clientX, y: e.clientY, downAt: Date.now(), held: false };
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      if (pointerRef.current) {
        pointerRef.current.held = true;
        setIsHolding(true);
      }
    }, 150);
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const start = pointerRef.current;
    pointerRef.current = null;
    if (isHolding) {
      setIsHolding(false);
    }
    if (!start || start.held) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Vertical swipe down closes Story viewer
    if (dy > 90 && Math.abs(dy) > Math.abs(dx)) {
      closeViewer();
      return;
    }

    // Horizontal swipe switches Story groups
    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) (dir === 'rtl' ? nextGroup : prevGroup)();
      else (dir === 'rtl' ? prevGroup : nextGroup)();
      return;
    }

    // Tap left / right 35% zones navigates prev / next item
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14 && Date.now() - start.downAt < 250) {
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (ratio < 0.35) {
        (dir === 'rtl' ? nextItem : prevItem)();
      } else if (ratio > 0.65) {
        (dir === 'rtl' ? prevItem : nextItem)();
      } else {
        setIsPaused((p) => !p);
      }
    }
  };

  const handleStagePointerCancel = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pointerRef.current = null;
    setIsHolding(false);
  };

  return (
    <section className="tala-container" style={{ paddingBlock: '18px 8px' }}>
      <div
        role="list"
        aria-label={lang === 'ar' ? 'قصص تالا' : 'TALA Stories'}
        style={{
          display: 'flex',
          gap: 16,
          overflowX: 'auto',
          paddingBlock: 8,
          scrollbarWidth: 'thin',
        }}
      >
        {activeGroups.map((g, idx) => {
          const isViewed = Boolean(viewedGroupIds[g.id]);
          const hasVideo = g.items.some((it) => it.mediaType === 'VIDEO');
          return (
            <button
              key={g.id}
              type="button"
              role="listitem"
              onClick={() => openGroup(idx)}
              style={{
                flex: '0 0 auto',
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                width: 96,
              }}
            >
              <span
                style={{
                  position: 'relative',
                  width: 84,
                  height: 84,
                  borderRadius: '26px',
                  padding: 3,
                  background: isViewed
                    ? 'linear-gradient(135deg, rgba(143,0,26,0.34), rgba(84,0,18,0.28))'
                    : 'linear-gradient(135deg, var(--cherry-coral), var(--cherry-red), var(--cherry-burgundy))',
                  boxShadow: isViewed ? 'none' : '0 10px 24px rgba(143, 0, 26, 0.24)',
                  transition: 'transform 220ms var(--ease-luxury), box-shadow 220ms var(--ease-luxury)',
                }}
              >
                <img
                  src={resolveMediaUrl(g.coverImageUrl)}
                  alt={lang === 'ar' ? g.titleAr : g.title}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: '22px',
                    border: '2px solid var(--ivory)',
                  }}
                />
                {hasVideo && (
                  <span
                    aria-hidden="true"
                    className="liquid-glass-dark"
                    style={{
                      position: 'absolute',
                      bottom: 5,
                      insetInlineEnd: 5,
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <Play size={10} fill="currentColor" />
                  </span>
                )}
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--cherry-deep)',
                  textAlign: 'center',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {lang === 'ar' ? g.titleAr : g.title}
              </span>
            </button>
          );
        })}
      </div>

      {/* Full Interactive 9:16 Multi-Group Story Viewer */}
      <AnimatePresence>
        {activeGroup && activeItem && (
          <motion.div
            key="story-viewer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'ar' ? activeGroup.titleAr : activeGroup.title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.16 : 0.28, ease: LUXURY_EASE }}
            onClick={closeViewer}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 75,
              background: 'rgba(22, 4, 9, 0.88)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              display: 'grid',
              placeItems: 'center',
              padding: 16,
            }}
          >
            <motion.div
              key={activeGroup.id}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 14 }}
              animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: reduced ? 0.16 : 0.34, ease: LUXURY_EASE }}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleStagePointerDown}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerCancel}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: 420,
                aspectRatio: '9 / 16',
                maxHeight: '88vh',
                borderRadius: 28,
                overflow: 'hidden',
                background: '#120307',
                border: '1px solid rgba(255, 231, 234, 0.26)',
                boxShadow: '0 28px 80px rgba(0, 0, 0, 0.55)',
                touchAction: 'none',
                userSelect: 'none',
              }}
            >
              {/* Multi-Segment Real-Time Progress Bars */}
              <div
                style={{
                  position: 'absolute',
                  top: 12,
                  insetInline: 12,
                  zIndex: 6,
                  display: 'flex',
                  gap: 4,
                  opacity: isHolding ? 0.35 : 1,
                  transition: 'opacity 180ms ease',
                }}
              >
                {activeGroup.items.map((item, i) => {
                  const fill =
                    i < activeItemIdx ? 1 : i === activeItemIdx ? progress : 0;
                  return (
                    <div
                      key={item.id}
                      style={{
                        flex: 1,
                        height: 3,
                        borderRadius: 99,
                        overflow: 'hidden',
                        background: 'rgba(255, 231, 234, 0.28)',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.round(fill * 1000) / 10}%`,
                          height: '100%',
                          borderRadius: 99,
                          background: 'var(--cherry-coral)',
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Story Header Controls: Group Identity, Pause, Sound Toggle, Close */}
              <div
                style={{
                  position: 'absolute',
                  top: 24,
                  insetInline: 12,
                  zIndex: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  opacity: isHolding ? 0.25 : 1,
                  transition: 'opacity 180ms ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <img
                    src={resolveMediaUrl(activeGroup.coverImageUrl)}
                    alt={lang === 'ar' ? activeGroup.titleAr : activeGroup.title}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 12,
                      objectFit: 'cover',
                      border: '1px solid rgba(255, 231, 234, 0.45)',
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ minWidth: 0, color: '#fff' }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {lang === 'ar' ? activeGroup.titleAr : activeGroup.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'rgba(255, 231, 234, 0.72)' }}>
                      {activeItemIdx + 1} / {activeGroup.items.length}
                      {effectivePaused
                        ? lang === 'ar'
                          ? ' · متوقف'
                          : ' · Paused'
                        : ''}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  {activeItem.mediaType === 'VIDEO' && (
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      aria-label={
                        muted
                          ? lang === 'ar'
                            ? 'تشغيل الصوت'
                            : 'Unmute'
                          : lang === 'ar'
                            ? 'كتم الصوت'
                            : 'Mute'
                      }
                      className="btn-glass-dark"
                      style={{ minHeight: 34, width: 34, padding: 0 }}
                    >
                      {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsPaused((p) => !p)}
                    aria-label={
                      isPaused
                        ? lang === 'ar'
                          ? 'تشغيل'
                          : 'Play'
                        : lang === 'ar'
                          ? 'إيقاف مؤقت'
                          : 'Pause'
                    }
                    className="btn-glass-dark"
                    style={{ minHeight: 34, width: 34, padding: 0 }}
                  >
                    {isPaused ? <Play size={14} /> : <Pause size={14} />}
                  </button>

                  <button
                    type="button"
                    onClick={closeViewer}
                    aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                    className="btn-glass-dark"
                    style={{ minHeight: 34, width: 34, padding: 0 }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Active Media */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeItem.id}
                  initial={{ opacity: 0.45 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0.45 }}
                  transition={{ duration: reduced ? 0.12 : 0.24 }}
                  style={{ width: '100%', height: '100%' }}
                >
                  {activeItem.mediaType === 'VIDEO' ? (
                    <video
                      ref={videoRef}
                      key={activeItem.id}
                      src={resolveMediaUrl(activeItem.mediaUrl)}
                      poster={resolveMediaUrl(activeItem.thumbnailUrl)}
                      autoPlay
                      muted={muted}
                      playsInline
                      onTimeUpdate={(e) => {
                        const vid = e.currentTarget;
                        if (vid.duration && Number.isFinite(vid.duration)) {
                          setProgress(Math.min(1, vid.currentTime / vid.duration));
                        }
                      }}
                      onEnded={nextItem}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <img
                      key={activeItem.id}
                      src={resolveMediaUrl(activeItem.mediaUrl)}
                      alt={
                        lang === 'ar'
                          ? activeItem.titleAr || activeGroup.titleAr
                          : activeItem.title || activeGroup.title
                      }
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  )}
                </motion.div>
              </AnimatePresence>

              {/* Editorial Caption & Safe Destination CTA */}
              <div
                style={{
                  position: 'absolute',
                  insetInline: 0,
                  bottom: 0,
                  zIndex: 5,
                  padding: '54px 18px 18px',
                  background:
                    'linear-gradient(180deg, transparent 0%, rgba(43,1,11,0.72) 45%, rgba(43,1,11,0.94) 100%)',
                  color: '#fff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  opacity: isHolding ? 0.25 : 1,
                  transition: 'opacity 180ms ease',
                }}
              >
                {(activeItem.title || activeItem.titleAr) && (
                  <div className="font-editorial" style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.2 }}>
                    {lang === 'ar'
                      ? activeItem.titleAr || activeItem.title
                      : activeItem.title || activeItem.titleAr}
                  </div>
                )}

                {(activeItem.description || activeItem.descriptionAr) && (
                  <p style={{ margin: 0, fontSize: 13, color: 'rgba(255, 231, 234, 0.86)' }}>
                    {lang === 'ar'
                      ? activeItem.descriptionAr || activeItem.description
                      : activeItem.description || activeItem.descriptionAr}
                  </p>
                )}

                {(activeItem.ctaLabel || activeItem.ctaLabelAr) && (() => {
                  const dest = safeDestinationHref(
                    activeItem.destinationType,
                    activeItem.destinationRef
                  );
                  const ctaText =
                    lang === 'ar'
                      ? activeItem.ctaLabelAr || activeItem.ctaLabel
                      : activeItem.ctaLabel || activeItem.ctaLabelAr;
                  return dest.external ? (
                    <a
                      href={dest.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-cherry liquid-glass-specular"
                      style={{ alignSelf: 'flex-start', marginTop: 4 }}
                    >
                      {ctaText}
                    </a>
                  ) : (
                    <Link
                      href={dest.href}
                      onClick={closeViewer}
                      className="btn-cherry liquid-glass-specular"
                      style={{ alignSelf: 'flex-start', marginTop: 4 }}
                    >
                      {ctaText}
                    </Link>
                  );
                })()}
              </div>

              {/* Manual Navigation Arrows */}
              <button
                type="button"
                onClick={prevItem}
                aria-label={lang === 'ar' ? 'القصة السابقة' : 'Previous Story'}
                className="btn-glass-dark"
                style={{
                  position: 'absolute',
                  top: '50%',
                  insetInlineStart: 10,
                  transform: 'translateY(-50%)',
                  zIndex: 6,
                  minHeight: 36,
                  width: 36,
                  padding: 0,
                  opacity: isHolding ? 0 : 0.85,
                  transition: 'opacity 180ms ease',
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={nextItem}
                aria-label={lang === 'ar' ? 'القصة التالية' : 'Next Story'}
                className="btn-glass-dark"
                style={{
                  position: 'absolute',
                  top: '50%',
                  insetInlineEnd: 10,
                  transform: 'translateY(-50%)',
                  zIndex: 6,
                  minHeight: 36,
                  width: 36,
                  padding: 0,
                  opacity: isHolding ? 0 : 0.85,
                  transition: 'opacity 180ms ease',
                }}
              >
                <ChevronRight size={16} />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
