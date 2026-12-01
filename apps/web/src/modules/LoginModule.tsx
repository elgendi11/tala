import React, { useEffect, useState } from 'react';
import {
  Lock,
  Mail,
  Languages,
  Sun,
  Moon,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { TalaLogo } from '../components/brand/TalaLogo';
import { ApiError, apiRequest } from '../services/apiClient';

interface QuickRoleItem {
  code: string;
  name: string;
  nameAr: string;
  userName: string;
  userNameAr: string;
  email: string;
}

interface QuickRolesResponse {
  enabled: boolean;
  roles: QuickRoleItem[];
}

export const LoginModule: React.FC = () => {
  const { lang, toggleLang, theme, toggleTheme, t } = useApp();
  const { login, quickLogin, sessionMessage } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activeQuickRole, setActiveQuickRole] = useState<string | null>(null);
  const [quickRoles, setQuickRoles] = useState<QuickRoleItem[]>([]);
  const [showManualForm, setShowManualForm] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    apiRequest<QuickRolesResponse>('/v1/auth/quick-roles', {}, false)
      .then((res) => {
        if (!mounted) return;
        if (res.enabled && res.roles.length > 0) {
          setQuickRoles(res.roles);
          setShowManualForm(false);
        }
      })
      .catch(() => {
        // Ignore if quick-roles endpoint is unavailable; standard login remains visible
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleQuickLogin = async (roleCode: string) => {
    if (submitting) return;
    setSubmitting(true);
    setActiveQuickRole(roleCode);
    setError(null);
    try {
      await quickLogin(roleCode);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : lang === 'ar'
          ? 'تعذر الدخول السريع لهذا المنصب.'
          : 'Quick role login failed.'
      );
    } finally {
      setSubmitting(false);
      setActiveQuickRole(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(
        lang === 'ar'
          ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور.'
          : 'Please enter your email and password.'
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          err.status === 401
            ? lang === 'ar'
              ? 'بيانات الدخول غير صحيحة أو الحساب معطّل.'
              : 'Invalid credentials or account disabled.'
            : err.message
        );
      } else {
        setError(
          lang === 'ar'
            ? 'تعذر الاتصال بخادم المصادقة.'
            : 'Unable to reach authentication server.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tala-login-stage">
      <div className="tala-login-orb tala-login-orb--gold" aria-hidden="true" />
      <div className="tala-login-orb tala-login-orb--bronze" aria-hidden="true" />

      <div
        style={{
          position: 'fixed',
          top: 20,
          insetInlineEnd: 20,
          display: 'flex',
          gap: 8,
          zIndex: 2,
        }}
      >
        <Button variant="glass" size="sm" icon={<Languages size={15} />} onClick={toggleLang}>
          {t.language}
        </Button>
        <Button
          variant="glass"
          size="sm"
          icon={theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? t.lightMode : t.darkMode}
        </Button>
      </div>

      <div
        className="glass-elevated tala-login-card"
        style={{ maxWidth: quickRoles.length > 0 ? 480 : 430 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <div className="tala-hero-aura">
            <span className="tala-hero-orbit" aria-hidden="true" />
            <TalaLogo size={104} animated interactive glow alt={t.brandName} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: '0.1em' }}>
              {t.brandName}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 11.5, fontWeight: 400, color: 'var(--gold-primary)', letterSpacing: '0.12em' }}>
              {t.brandSubtitle}
            </p>
          </div>
        </div>

        {(error || sessionMessage) && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--status-danger-bg)',
              border: '1px solid rgba(224, 108, 117, 0.35)',
              color: 'var(--status-danger)',
              fontSize: 12.5,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <ShieldAlert size={16} style={{ flexShrink: 0 }} />
            <span>{error || (sessionMessage ? (lang === 'ar' ? sessionMessage.ar : sessionMessage.en) : '')}</span>
          </div>
        )}

        {quickRoles.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--gold-primary)' }}>
                {lang === 'ar' ? 'دخول سريع حسب المنصب' : 'Quick Role Access'}
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {lang === 'ar' ? 'اضغط للدخول الفوري' : 'One-click login'}
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {quickRoles.map((role, index) => {
                const isBusy = activeQuickRole === role.code;
                const isAdminLead = index === 0 && quickRoles.length % 2 === 1;
                return (
                  <button
                    key={role.code}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleQuickLogin(role.code)}
                    style={{
                      gridColumn: isAdminLead ? 'span 2' : undefined,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: `1px solid ${
                        isAdminLead ? 'var(--border-gold)' : 'var(--border-metallic)'
                      }`,
                      background: isAdminLead
                        ? 'var(--gold-soft)'
                        : 'var(--bg-secondary)',
                      color: 'var(--text-primary)',
                      fontFamily: 'var(--font-active)',
                      textAlign: 'start',
                      cursor: submitting ? 'not-allowed' : 'pointer',
                      opacity: submitting && !isBusy ? 0.55 : 1,
                      transition: 'border-color 150ms ease, background-color 150ms ease, transform 150ms ease',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          color: isAdminLead ? 'var(--gold-primary)' : 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {isBusy
                          ? lang === 'ar'
                            ? 'جاري الدخول...'
                            : 'Signing in...'
                          : lang === 'ar'
                          ? role.nameAr
                          : role.name}
                      </div>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {lang === 'ar' ? role.userNameAr : role.userName}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              style={{
                marginTop: 4,
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-active)',
                fontSize: 11.5,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                cursor: 'pointer',
                padding: '4px 0',
              }}
            >
              <span>
                {lang === 'ar'
                  ? 'أو الدخول بالبريد الإلكتروني وكلمة المرور'
                  : 'Or sign in with email & password'}
              </span>
              {showManualForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        )}

        {showManualForm && (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Input
              label={lang === 'ar' ? 'البريد الإلكتروني' : 'Work Email'}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@tala.store"
              icon={<Mail size={15} />}
              autoComplete="username"
            />

            <Input
              label={lang === 'ar' ? 'كلمة المرور' : 'Password'}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              icon={<Lock size={15} />}
              autoComplete="current-password"
            />

            <Button type="submit" variant="primary" size="lg" disabled={submitting} style={{ marginTop: 6 }}>
              {submitting
                ? lang === 'ar'
                  ? 'جاري التحقق...'
                  : 'Authenticating...'
                : lang === 'ar'
                ? 'تسجيل الدخول'
                : 'Sign In'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
};
