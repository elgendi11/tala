import React, { useEffect, useState, useCallback, useRef } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import talaLogoBadge from '../../assets/tala-logo-badge.png';
import { useApp } from '../../context/AppContext';
import './brand.css';

export type IntroMode = 'opening' | 'login-unlock';

interface LuxuryIntroSplashProps {
  mode: IntroMode;
  holdUntilReady?: boolean;
  userName?: string | null;
  onComplete: () => void;
}

const GOLD_MOTES: Array<{
  top: string;
  left: string;
  size: number;
  dx: string;
  dy: string;
  delay: string;
  dur: string;
}> = [
  { top: '38%', left: '34%', size: 4, dx: '-24px', dy: '-72px', delay: '0.25s', dur: '2.2s' },
  { top: '62%', left: '66%', size: 5, dx: '26px', dy: '-84px', delay: '0.35s', dur: '2.5s' },
  { top: '34%', left: '62%', size: 3, dx: '18px', dy: '-64px', delay: '0.45s', dur: '2.1s' },
  { top: '66%', left: '38%', size: 4, dx: '-20px', dy: '-76px', delay: '0.30s', dur: '2.4s' },
  { top: '48%', left: '26%', size: 3, dx: '-34px', dy: '-58px', delay: '0.52s', dur: '2.0s' },
  { top: '46%', left: '74%', size: 3, dx: '32px', dy: '-60px', delay: '0.48s', dur: '2.1s' },
  { top: '26%', left: '49%', size: 4, dx: '4px', dy: '-78px', delay: '0.40s', dur: '2.3s' },
  { top: '72%', left: '52%', size: 4, dx: '-6px', dy: '-88px', delay: '0.22s', dur: '2.4s' },
];

export const LuxuryIntroSplash: React.FC<LuxuryIntroSplashProps> = ({
  mode,
  holdUntilReady = false,
  userName,
  onComplete,
}) => {
  const { lang, t, storeName, storeNameAr } = useApp();
  const [exiting, setExiting] = useState(false);
  const [minDurationElapsed, setMinDurationElapsed] = useState(false);
  const completedRef = useRef(false);

  const visibleDurationMs = mode === 'login-unlock' ? 1650 : 2150;
  const fadeDurationMs = 520;

  const triggerExit = useCallback(() => {
    if (completedRef.current) return;
    setExiting(true);
    window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
    }, fadeDurationMs);
  }, [onComplete]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMinDurationElapsed(true);
    }, visibleDurationMs);
    return () => window.clearTimeout(timer);
  }, [visibleDurationMs]);

  useEffect(() => {
    if (minDurationElapsed && !holdUntilReady) {
      triggerExit();
    }
  }, [minDurationElapsed, holdUntilReady, triggerExit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerExit]);

  const activeStore = lang === 'ar' ? storeNameAr || t.brandName : storeName || t.brandName;

  return (
    <div
      className={`tala-intro-overlay ${exiting ? 'tala-intro-overlay--exiting' : ''}`}
      style={{ '--intro-duration': `${visibleDurationMs}ms` } as React.CSSProperties}
      role="status"
      aria-live="polite"
      aria-label={mode === 'login-unlock' ? 'Welcome to TALA ERP' : 'Opening TALA ERP'}
    >
      <div className="tala-intro-grid" aria-hidden="true" />
      <div className="tala-intro-caustic" aria-hidden="true" />

      <div className="tala-intro-motes" aria-hidden="true">
        {GOLD_MOTES.map((m, idx) => (
          <span
            key={idx}
            className="tala-mote"
            style={
              {
                top: m.top,
                left: m.left,
                width: m.size,
                height: m.size,
                '--mote-dx': m.dx,
                '--mote-dy': m.dy,
                '--mote-delay': m.delay,
                '--mote-dur': m.dur,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="tala-intro-stage">
        <div className="tala-intro-crest-wrap">
          <div className="tala-intro-shockwave" aria-hidden="true" />
          {mode === 'login-unlock' && (
            <div className="tala-intro-shockwave tala-intro-shockwave--secondary" aria-hidden="true" />
          )}
          <div className="tala-intro-ring-outer" aria-hidden="true" />
          <div className="tala-intro-ring-arc" aria-hidden="true" />

          <div className="tala-intro-crest">
            <div className="tala-intro-crest-inner">
              <img
                src={talaLogoBadge}
                alt="TALA Luxury Emblem"
                className="tala-intro-crest-img"
                draggable={false}
              />
              <span className="tala-intro-crest-sheen" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="tala-intro-divider" aria-hidden="true" />

        {mode === 'login-unlock' ? (
          <>
            <div className="tala-intro-badge">
              <ShieldCheck size={14} />
              <span>{lang === 'ar' ? 'تم توثيق الدخول بنجاح' : 'Session Authenticated'}</span>
            </div>
            <h1 className="tala-intro-greeting">
              {lang === 'ar'
                ? `مرحباً بك${userName ? `، ${userName}` : ''}`
                : `Welcome back${userName ? `, ${userName}` : ''}`}
            </h1>
            <p className="tala-intro-subtitle">
              {lang === 'ar'
                ? `جاري تهيئة مساحة عمل ${activeStore}...`
                : `Opening ${activeStore} executive workspace...`}
            </p>
          </>
        ) : (
          <>
            <div className="tala-intro-badge">
              <Sparkles size={13} />
              <span>{lang === 'ar' ? 'إصدار التجزئة الفاخرة' : 'HAUTE RETAIL SUITE'}</span>
            </div>
            <h1 className="tala-intro-title">{t.brandName}</h1>
            <p className="tala-intro-subtitle">{t.brandSubtitle}</p>
          </>
        )}

        <div className="tala-intro-progress-track" aria-hidden="true">
          <div className="tala-intro-progress-fill" />
        </div>
      </div>

      <button
        type="button"
        className="tala-intro-skip"
        onClick={triggerExit}
      >
        {lang === 'ar' ? 'تخطي ↵' : 'Skip ↵'}
      </button>
    </div>
  );
};
