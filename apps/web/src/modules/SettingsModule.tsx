import React, { useEffect, useState } from 'react';
import { Check, Building2, Palette, Receipt, MapPin } from 'lucide-react';
import { StoreFiscalMeta, useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../services/apiClient';
import { PageHeader } from '../components/ui/PageHeader';
import { Input, Select } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { syncDeviceLocationDetailed } from '../utils/deviceLocation';

interface StoreSettingsApiResponse extends StoreFiscalMeta {
  storeId: string;
  storeCode: string;
  storeAddress?: string | null;
}

export const SettingsModule: React.FC = () => {
  const { t, lang, setLang, theme, setTheme, currency, applyStoreSettings, pushNotification } = useApp();
  const { hasPermission } = useAuth();

  const [storeName, setStoreName] = useState('');
  const [storeNameAr, setStoreNameAr] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [syncingLoc, setSyncingLoc] = useState(false);
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRatePercent, setTaxRatePercent] = useState('0');
  const [taxNumber, setTaxNumber] = useState('');
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit = hasPermission('settings:edit');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<StoreSettingsApiResponse>('/v1/settings')
      .then((res) => {
        if (!active) return;
        setStoreName(res.storeName ?? '');
        setStoreNameAr(res.storeNameAr ?? '');
        setStoreAddress(res.storeAddress ?? '');
        setTaxEnabled(res.defaultTaxRate > 0);
        setTaxRatePercent(String(Math.round(res.defaultTaxRate * 10000) / 100));
        setTaxNumber(res.taxNumber ?? '');
        setAllowNegativeStock(Boolean(res.allowNegativeStock));
        applyStoreSettings(res, false);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Failed to load settings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyStoreSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    setError(null);

    const parsedPct = taxEnabled ? Math.min(100, Math.max(0, Number(taxRatePercent) || 0)) : 0;

    try {
      const updated = await apiRequest<StoreSettingsApiResponse>('/v1/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          storeName: storeName.trim(),
          storeNameAr: storeNameAr.trim(),
          storeAddress: storeAddress.trim() || null,
          defaultLanguage: lang,
          taxEnabled,
          defaultTaxRate: parsedPct / 100,
          taxNumber: taxNumber.trim() || null,
          allowNegativeStock,
        }),
      });

      setTaxEnabled(updated.defaultTaxRate > 0);
      setTaxRatePercent(String(Math.round(updated.defaultTaxRate * 10000) / 100));
      setTaxNumber(updated.taxNumber ?? '');
      setAllowNegativeStock(Boolean(updated.allowNegativeStock));
      applyStoreSettings(updated, false);

      setSaved(true);
      pushNotification({
        title: 'Settings Updated',
        titleAr: 'تم تحديث الإعدادات',
        message: t.settings.savedNotice,
        messageAr: t.settings.savedNotice,
        type: 'success',
      });
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title={t.settings.title}
        subtitle={t.settings.subtitle}
        actions={
          saved && (
            <Badge tone="success">
              <Check size={13} />
              {t.settings.savedNotice}
            </Badge>
          )
        }
      />

      {error && (
        <div
          className="glass-panel"
          style={{ padding: 14, borderColor: 'var(--status-danger)', color: 'var(--status-danger)', fontSize: 13 }}
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
        <div className="glass-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="luxury-section-head">
            <div className="luxury-section-title-group">
              <span className="luxury-section-icon"><Building2 size={15} /></span>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>{t.settings.general}</h3>
            </div>
          </div>
          <Input
            label={lang === 'ar' ? 'اسم المتجر (إنجليزي)' : 'Store Name (EN)'}
            value={storeName}
            disabled={loading || !canEdit}
            onChange={(e) => setStoreName(e.target.value)}
          />
          <Input
            label={lang === 'ar' ? 'اسم المتجر (عربي)' : 'Store Name (AR)'}
            value={storeNameAr}
            disabled={loading || !canEdit}
            onChange={(e) => setStoreNameAr(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <Input
                label={lang === 'ar' ? 'موقع / عنوان المتجر' : 'Store Location / Address'}
                value={storeAddress}
                disabled={loading || !canEdit}
                placeholder={lang === 'ar' ? 'حي الجامعة، الفيوم' : 'Hay Al-Gamea, Fayoum'}
                onChange={(e) => setStoreAddress(e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="glass"
              size="sm"
              icon={<MapPin size={14} />}
              disabled={loading || !canEdit || syncingLoc}
              onClick={async () => {
                setSyncingLoc(true);
                try {
                  const result = await syncDeviceLocationDetailed(true);
                  if (result.location) {
                    const label = lang === 'ar' ? result.location.labelAr : result.location.labelEn;
                    const sourceSuffixEn = result.location.source === 'gps' ? ' (GPS)' : ' (Network)';
                    const sourceSuffixAr = result.location.source === 'gps' ? ' (GPS)' : ' (الشبكة)';
                    setStoreAddress(label);
                    pushNotification({
                      title: 'Location Synced',
                      titleAr: 'تمت مزامنة موقع الجهاز',
                      message: `${result.location.labelEn}${sourceSuffixEn}`,
                      messageAr: `تم تحديد الموقع: ${result.location.labelAr}${sourceSuffixAr}`,
                      type: 'success',
                    });
                  } else {
                    pushNotification({
                      title: 'Location Unavailable',
                      titleAr: 'تعذر تحديد موقع الجهاز',
                      message: result.error || 'Please allow location permission or check your connection.',
                      messageAr: result.errorAr || 'يرجى السماح بصلاحية الموقع أو التحقق من الاتصال بالإنترنت.',
                      type: 'warning',
                    });
                  }
                } finally {
                  setSyncingLoc(false);
                }
              }}
            >
              {syncingLoc
                ? lang === 'ar'
                  ? 'جاري التحديد...'
                  : 'Syncing...'
                : lang === 'ar'
                ? 'مزامنة موقع الجهاز'
                : 'Sync Location'}
            </Button>
          </div>
          <Input
            label={lang === 'ar' ? 'الرقم الضريبي (اختياري)' : 'Tax Registration Number (Optional)'}
            value={taxNumber}
            disabled={loading || !canEdit}
            placeholder={lang === 'ar' ? 'يُترك فارغاً إذا لم يكن مطلوباً' : 'Leave blank if not tax-registered'}
            onChange={(e) => setTaxNumber(e.target.value)}
          />
        </div>

        <div className="glass-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="luxury-section-head">
            <div className="luxury-section-title-group">
              <span className="luxury-section-icon"><Palette size={15} /></span>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>{t.settings.appearance}</h3>
            </div>
          </div>
          <Select
            label={lang === 'ar' ? 'المظهر' : 'Theme'}
            value={theme}
            onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
            options={[
              { value: 'dark', label: lang === 'ar' ? 'داكن فاخر (افتراضي)' : 'Dark Luxury (Default)' },
              { value: 'light', label: lang === 'ar' ? 'فاتح مرمر' : 'Alabaster Light' },
            ]}
          />
          <Select
            label={lang === 'ar' ? 'اللغة الافتراضية والاتجاه' : 'Default Language & Direction'}
            value={lang}
            onChange={(e) => setLang(e.target.value as 'en' | 'ar')}
            options={[
              { value: 'ar', label: 'العربية (RTL)' },
              { value: 'en', label: 'English (LTR)' },
            ]}
          />
        </div>

        <div className="glass-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="luxury-section-head">
            <div className="luxury-section-title-group">
              <span className="luxury-section-icon"><Receipt size={15} /></span>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>{t.settings.fiscal}</h3>
            </div>
          </div>
          <Input
            label={lang === 'ar' ? 'العملة الأساسية' : 'Base Currency'}
            value={`${currency} — ${lang === 'ar' ? 'جنيه مصري' : 'Egyptian Pound'}`}
            readOnly
          />

          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, cursor: canEdit ? 'pointer' : 'default' }}>
            <input
              type="checkbox"
              checked={taxEnabled}
              disabled={loading || !canEdit}
              onChange={(e) => {
                const enabled = e.target.checked;
                setTaxEnabled(enabled);
                if (!enabled) {
                  setTaxRatePercent('0');
                } else if (Number(taxRatePercent) <= 0) {
                  setTaxRatePercent('14');
                }
              }}
            />
            <span>{lang === 'ar' ? 'تفعيل الضريبة الاختيارية للمتجر' : 'Enable Optional Store Tax'}</span>
          </label>

          {taxEnabled && (
            <Input
              label={lang === 'ar' ? 'نسبة الضريبة الافتراضية (%)' : 'Default Tax Rate (%)'}
              type="number"
              step="0.01"
              min={0}
              max={100}
              disabled={loading || !canEdit}
              value={taxRatePercent}
              onChange={(e) => setTaxRatePercent(e.target.value)}
            />
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, cursor: canEdit ? 'pointer' : 'default' }}>
            <input
              type="checkbox"
              checked={allowNegativeStock}
              disabled={loading || !canEdit}
              onChange={(e) => setAllowNegativeStock(e.target.checked)}
            />
            <span>{lang === 'ar' ? 'السماح بالبيع مع رصيد مخزون سالب' : 'Allow Negative Stock Checkout'}</span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto', paddingTop: 10 }}>
            <Button type="submit" variant="primary" disabled={loading || saving || !canEdit}>
              {saving ? t.common.loading : t.common.save}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
};
