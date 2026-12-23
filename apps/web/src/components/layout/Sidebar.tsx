import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ScanBarcode,
  Watch,
  Boxes,
  Users,
  Building2,
  ClipboardList,
  Receipt,
  TrendingUp,
  BarChart3,
  MessageCircle,
  ShieldCheck,
  KeyRound,
  Settings,
  Layers,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { ModuleId } from '../../i18n/translations';
import { Button } from '../ui/Button';
import { TalaLogo } from '../brand/TalaLogo';
import {
  DeviceLocationInfo,
  getCachedDeviceLocation,
  subscribeDeviceLocation,
  syncDeviceLocation,
} from '../../utils/deviceLocation';
import './layout.css';

interface NavGroup {
  labelKey: 'core' | 'finance' | 'admin';
  items: { id: ModuleId; permission?: string | string[]; icon: React.ReactNode }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'core',
    items: [
      { id: 'dashboard', permission: 'dashboard:view', icon: <LayoutDashboard size={18} /> },
      { id: 'pos', permission: 'pos:view', icon: <ScanBarcode size={18} /> },
      { id: 'products', permission: 'products:view', icon: <Watch size={18} /> },
      { id: 'inventory', permission: 'inventory:view', icon: <Boxes size={18} /> },
      { id: 'customers', permission: 'customers:view', icon: <Users size={18} /> },
      { id: 'suppliers', permission: 'suppliers:view', icon: <Building2 size={18} /> },
      { id: 'purchases', permission: 'purchases:view', icon: <ClipboardList size={18} /> },
      { id: 'chat', icon: <MessageCircle size={18} /> },
    ],
  },
  {
    labelKey: 'finance',
    items: [
      { id: 'revenue', permission: ['revenue:view', 'revenues:view'], icon: <TrendingUp size={18} /> },
      { id: 'expenses', permission: 'expenses:view', icon: <Receipt size={18} /> },
      { id: 'reports', permission: ['financial_reports:view', 'reports:view'], icon: <BarChart3 size={18} /> },
    ],
  },
  {
    labelKey: 'admin',
    items: [
      { id: 'users', permission: 'users:view', icon: <ShieldCheck size={18} /> },
      { id: 'roles', permission: 'users:view', icon: <KeyRound size={18} /> },
      { id: 'settings', permission: 'settings:view', icon: <Settings size={18} /> },
      { id: 'design-system', permission: 'settings:view', icon: <Layers size={18} /> },
      { id: 'website', permission: 'website:view', icon: <Globe size={18} /> },
    ],
  },
];

export const Sidebar: React.FC = () => {
  const {
    t,
    lang,
    storeName,
    storeNameAr,
    activeModule,
    setActiveModule,
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileMenuOpen,
    setMobileMenuOpen,
  } = useApp();
  const { hasPermission } = useAuth();
  const [deviceLoc, setDeviceLoc] = useState<DeviceLocationInfo | null>(() =>
    getCachedDeviceLocation()
  );

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeDeviceLocation((loc) => {
      if (active) setDeviceLoc(loc);
    });
    syncDeviceLocation(false).then((loc) => {
      if (active && loc) setDeviceLoc(loc);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const syncedLocationLabel = deviceLoc
    ? lang === 'ar'
      ? deviceLoc.labelAr
      : deviceLoc.labelEn
    : null;
  const dynamicStoreSubtitle =
    syncedLocationLabel || (lang === 'ar' ? storeNameAr : storeName) || t.brandSubtitle;

  const handleSelect = (id: ModuleId) => {
    setActiveModule(id);
    setMobileMenuOpen(false);
  };

  return (
    <>
      {mobileMenuOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileMenuOpen(false)} />
      )}
      <aside className={`sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <TalaLogo
              size={sidebarCollapsed ? 32 : 42}
              interactive
              glow
              alt={t.brandName}
              onClick={() => handleSelect('dashboard')}
            />
            {!sidebarCollapsed && (
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
                <span
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    color: 'var(--text-primary)',
                  }}
                >
                  {t.brandName}
                </span>
                <span
                  title={dynamicStoreSubtitle}
                  style={{
                    fontSize: 9.5,
                    letterSpacing: '0.06em',
                    color: 'var(--gold-primary)',
                    maxWidth: 165,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {dynamicStoreSubtitle}
                </span>
              </div>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="desktop-collapse-btn"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label="Toggle sidebar"
            style={{ padding: '0 6px' }}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </Button>
        </div>

        <nav className="sidebar-nav" aria-label="Main Navigation">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) =>
              !item.permission
                ? true
                : Array.isArray(item.permission)
                ? item.permission.some((p) => hasPermission(p))
                : hasPermission(item.permission)
            );
            if (visibleItems.length === 0) return null;

            return (
              <div key={group.labelKey}>
                <div className="nav-group-label">{t.nav[group.labelKey]}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {visibleItems.map((item) => {
                    const isActive = activeModule === item.id;
                    return (
                      <button
                        key={item.id}
                        className={`nav-item ${isActive ? 'active' : ''}`}
                        onClick={() => handleSelect(item.id)}
                        title={t.nav[item.id]}
                      >
                        <span style={{ display: 'flex', flexShrink: 0 }}>{item.icon}</span>
                        <span className="nav-item-text">{t.nav[item.id]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
};
