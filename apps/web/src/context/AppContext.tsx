import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Lang, ModuleId, translations } from '../i18n/translations';

export type Theme = 'dark' | 'light';
export type Currency = 'EGP';

export const roundMoney = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export interface NotificationItem {
  id: string;
  title: string;
  titleAr: string;
  message: string;
  messageAr: string;
  time: string;
  type: 'gold' | 'success' | 'warning' | 'danger';
  read: boolean;
}

export interface StoreFiscalMeta {
  storeName: string;
  storeNameAr: string;
  defaultCurrency?: Currency;
  defaultLanguage?: Lang;
  defaultTaxRate: number;
  taxNumber: string | null;
  allowNegativeStock: boolean;
}

interface AppContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  lang: Lang;
  dir: 'ltr' | 'rtl';
  toggleLang: () => void;
  setLang: (l: Lang) => void;
  currency: Currency;
  vatRate: number;
  setVatRate: (r: number) => void;
  storeName: string;
  storeNameAr: string;
  taxNumber: string | null;
  allowNegativeStock: boolean;
  applyStoreSettings: (meta: StoreFiscalMeta, syncLang?: boolean) => void;
  formatMoney: (amount: number) => string;
  activeModule: ModuleId;
  setActiveModule: (m: ModuleId) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (v: boolean) => void;
  notifications: NotificationItem[];
  pushNotification: (n: Omit<NotificationItem, 'id' | 'read' | 'time'>) => void;
  markAllRead: () => void;
  clearNotifications: () => void;
  t: (typeof translations)[Lang];
  globalSearch: string;
  setGlobalSearch: (s: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_STORAGE_KEY = 'tala_lang';
const THEME_STORAGE_KEY = 'tala_theme';

function readStoredLang(): Lang | null {
  try {
    const val = localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'en' || val === 'ar' ? val : null;
  } catch {
    return null;
  }
}

function readStoredTheme(): Theme {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : 'dark';
  } catch {
    return 'dark';
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>(() => readStoredTheme());
  const [lang, setLangState] = useState<Lang>(() => readStoredLang() ?? 'ar');
  const [currency] = useState<Currency>('EGP');
  const [vatRate, setVatRate] = useState<number>(0);
  const [storeName, setStoreName] = useState<string>('TALA');
  const [storeNameAr, setStoreNameAr] = useState<string>('تلا');
  const [taxNumber, setTaxNumber] = useState<string | null>(null);
  const [allowNegativeStock, setAllowNegativeStock] = useState<boolean>(false);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [globalSearch, setGlobalSearch] = useState('');

  const setTheme = useCallback((nextTheme: Theme) => {
    setThemeState(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const setLang = useCallback((nextLang: Lang) => {
    setLangState(nextLang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const applyStoreSettings = useCallback((meta: StoreFiscalMeta, syncLang = false) => {
    setStoreName(meta.storeName);
    setStoreNameAr(meta.storeNameAr);
    setVatRate(Number(meta.defaultTaxRate ?? 0));
    setTaxNumber(meta.taxNumber ?? null);
    setAllowNegativeStock(Boolean(meta.allowNegativeStock));
    if (syncLang && !readStoredLang() && (meta.defaultLanguage === 'ar' || meta.defaultLanguage === 'en')) {
      setLangState(meta.defaultLanguage);
    }
  }, []);

  const dir: 'ltr' | 'rtl' = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#F6F4EF' : '#08090B');
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
    document.documentElement.setAttribute('dir', dir);
  }, [lang, dir]);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: Lang = prev === 'en' ? 'ar' : 'en';
      try {
        localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  const formatMoney = useCallback(
    (amount: number) => {
      const safeAmount = roundMoney(amount);
      const formatted = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-EG', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(safeAmount);
      return lang === 'ar' ? `${formatted} ج.م` : `${formatted} EGP`;
    },
    [lang]
  );

  const pushNotification = useCallback(
    (n: Omit<NotificationItem, 'id' | 'read' | 'time'>) => {
      const item: NotificationItem = {
        ...n,
        id: `n-${Date.now()}`,
        time: lang === 'ar' ? 'الآن' : 'Just now',
        read: false,
      };
      setNotifications((prev) => [item, ...prev]);
    },
    [lang]
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        lang,
        dir,
        toggleLang,
        setLang,
        currency,
        vatRate,
        setVatRate,
        storeName,
        storeNameAr,
        taxNumber,
        allowNegativeStock,
        applyStoreSettings,
        formatMoney,
        activeModule,
        setActiveModule,
        sidebarCollapsed,
        setSidebarCollapsed,
        mobileMenuOpen,
        setMobileMenuOpen,
        notifications,
        pushNotification,
        markAllRead,
        clearNotifications,
        t: translations[lang],
        globalSearch,
        setGlobalSearch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
