import React, { useState, useRef, useEffect } from 'react';
import {
  Bell,
  Sun,
  Moon,
  Languages,
  Menu,
  CheckCheck,
  Trash2,
  User as UserIcon,
  LogOut,
  KeyRound,
  ShieldOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Badge } from '../ui/Badge';
import { Dropdown } from '../ui/Dropdown';
import { Modal } from '../ui/Modal';
import { ApiError } from '../../services/apiClient';
import { GlobalSearchBox } from './GlobalSearchBox';
import './layout.css';

export const TopNav: React.FC = () => {
  const {
    t,
    lang,
    theme,
    toggleTheme,
    toggleLang,
    currency,
    setMobileMenuOpen,
    notifications,
    markAllRead,
    clearNotifications,
  } = useApp();
  const { user, logout, logoutAll, changePassword } = useAuth();

  const [notifOpen, setNotifOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwErr, setPwErr] = useState<string | null>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(null);
    try {
      await changePassword(currentPw, newPw);
      setPwOpen(false);
      setCurrentPw('');
      setNewPw('');
    } catch (err) {
      setPwErr(err instanceof ApiError ? err.message : 'Failed to update password');
    }
  };

  return (
    <header className="topbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, maxWidth: 520 }}>
        <Button
          variant="glass"
          size="sm"
          className="mobile-menu-btn"
          onClick={() => setMobileMenuOpen(true)}
          aria-label={lang === 'ar' ? 'فتح القائمة' : 'Open menu'}
        >
          <Menu size={18} />
        </Button>

        <GlobalSearchBox />
      </div>

      <div className="topbar-actions">
        <Badge tone="gold" dot={false}>
          <span>{lang === 'ar' ? 'ج.م' : currency}</span>
        </Badge>

        <Button
          variant="glass"
          size="sm"
          icon={<Languages size={15} />}
          onClick={toggleLang}
          aria-label={lang === 'ar' ? 'تغيير اللغة' : 'Switch Language'}
        >
          {t.language}
        </Button>

        <Button
          variant="glass"
          size="sm"
          icon={theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          onClick={toggleTheme}
          aria-label={lang === 'ar' ? 'تبديل المظهر' : 'Toggle Theme'}
        >
          {theme === 'dark' ? t.lightMode : t.darkMode}
        </Button>

        <div className="dropdown-wrap" ref={notifRef}>
          <Button
            variant="glass"
            size="sm"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label={t.notifications}
            style={{ position: 'relative' }}
          >
            <Bell size={16} />
            {unreadCount > 0 && (
              <span
                className="tabular-nums"
                style={{
                  position: 'absolute',
                  top: -4,
                  insetInlineEnd: -4,
                  minWidth: 17,
                  height: 17,
                  borderRadius: '999px',
                  background: 'var(--gold-primary)',
                  color: 'var(--text-inverse)',
                  fontSize: 10,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0 4px',
                }}
              >
                {unreadCount}
              </span>
            )}
          </Button>

          {notifOpen && (
            <div
              className="dropdown-menu glass-elevated"
              style={{ width: 340, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingBottom: 8,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>{t.notifications}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <Button variant="ghost" size="sm" onClick={markAllRead} title={lang === 'ar' ? 'تحديد الكل كمقروء' : 'Mark all read'}>
                    <CheckCheck size={14} />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={clearNotifications} title={t.clearAll}>
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>

              {notifications.length === 0 ? (
                <div style={{ padding: '20px 8px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
                  {t.noNotifications}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: n.read ? 'transparent' : 'var(--gold-soft)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                          {lang === 'ar' ? n.titleAr : n.title}
                        </span>
                        <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{n.time}</span>
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                        {lang === 'ar' ? n.messageAr : n.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {user && (
          <Dropdown
            label={lang === 'ar' ? user.fullNameAr : user.fullName}
            icon={<UserIcon size={14} />}
            items={[
              {
                label: lang === 'ar' ? 'تغيير كلمة المرور' : 'Change Password',
                icon: <KeyRound size={14} />,
                onClick: () => setPwOpen(true),
              },
              {
                label: lang === 'ar' ? 'تسجيل الخروج من كل الأجهزة' : 'Revoke All Sessions',
                icon: <ShieldOff size={14} />,
                onClick: () => logoutAll(),
              },
              {
                label: lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out',
                icon: <LogOut size={14} />,
                danger: true,
                onClick: () => logout(),
              },
            ]}
          />
        )}
      </div>

      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title={lang === 'ar' ? 'تغيير كلمة المرور' : 'Change Password'}
        maxWidth={420}
      >
        <form onSubmit={handlePasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {pwErr && <div className="field-error">{pwErr}</div>}
          <Input
            label={lang === 'ar' ? 'كلمة المرور الحالية' : 'Current Password'}
            type="password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
          />
          <Input
            label={lang === 'ar' ? 'كلمة المرور الجديدة' : 'New Password'}
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setPwOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>
    </header>
  );
};
