import React, { useState, useEffect, useCallback } from 'react';
import { UserPlus, MessageCircle, Megaphone, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input, Select } from '../components/ui/Input';
import { OffersBroadcastModal } from '../components/customers/OffersBroadcastModal';
import { apiRequest, ApiError } from '../services/apiClient';
import { formatLocalizedDate } from '../utils/i18nFormatters';
import {
  buildWhatsAppOfferMessage,
  buildWhatsAppUrl,
  normalizeWhatsAppPhone,
} from '../utils/whatsappInvoice';

interface ApiCustomer {
  id: string;
  name: string;
  nameAr: string;
  phone: string;
  email: string | null;
  tier: 'vip' | 'gold' | 'silver';
  visitsCount: number;
  lifetimeSpend: string | number;
  marketingConsent?: boolean;
  source?: string | null;
  updatedAt: string;
}

export const CustomersModule: React.FC = () => {
  const { t, lang, formatMoney, storeName, storeNameAr, globalSearch, setGlobalSearch } = useApp();
  const { user, hasPermission } = useAuth();
  const canBroadcast = Boolean(
    user?.roles.some((r) => ['OWNER', 'SUPER_ADMIN', 'STORE_MANAGER'].includes(r)),
  );
  const canEdit = hasPermission('customers:edit');

  const [customers, setCustomers] = useState<ApiCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState(globalSearch);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (globalSearch) {
      setFilter('all');
      setSearch(globalSearch);
      setGlobalSearch('');
    }
  }, [globalSearch, setGlobalSearch]);
  const [open, setOpen] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [newTier, setNewTier] = useState<'vip' | 'gold' | 'silver'>('gold');
  const [marketingConsent, setMarketingConsent] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', '100');
      if (search.trim()) params.set('search', search.trim());
      if (filter === 'optin') params.set('marketingOnly', 'true');
      else if (filter !== 'all') params.set('tier', filter);
      const res = await apiRequest<{ items: ApiCustomer[] }>(`/v1/customers?${params.toString()}`);
      setCustomers(res.items);
    } catch (e) {
      setApiError(e instanceof ApiError ? e.message : 'Failed to load customers');
    } finally {
      setLoading(false);
    }
  }, [search, filter]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const toggleConsent = async (c: ApiCustomer) => {
    if (!canEdit) return;
    try {
      const updated = await apiRequest<ApiCustomer>(`/v1/customers/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ marketingConsent: !c.marketingConsent }),
      });
      setCustomers((prev) => prev.map((x) => (x.id === c.id ? { ...x, ...updated } : x)));
    } catch (e) {
      setApiError(e instanceof ApiError ? e.message : 'Failed to update client');
    }
  };

  const quickMessageCustomer = (c: ApiCustomer) => {
    const digits = normalizeWhatsAppPhone(c.phone);
    if (!digits) return;
    const msg = buildWhatsAppOfferMessage({
      lang,
      customerName: lang === 'ar' ? c.nameAr : c.name,
      storeName: (lang === 'ar' ? storeNameAr : storeName) || 'TALA',
      customBody:
        lang === 'ar'
          ? 'نود إعلامكم بأحدث العروض والخصومات الحصرية المتاحة لدينا حالياً في البوتيك 🎁'
          : 'We would love to share our latest exclusive boutique offers & discounts with you 🎁',
    });
    window.open(buildWhatsAppUrl(digits, msg), '_blank', 'noopener,noreferrer');
  };

  const columns: Column<ApiCustomer>[] = [
    {
      key: 'name',
      header: t.dashboard.client,
      render: (r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{lang === 'ar' ? r.nameAr : r.name}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {r.email || (r.source === 'POS' ? (lang === 'ar' ? 'مسجل من نقطة البيع' : 'Captured at POS') : '—')}
          </div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: t.customers.phone,
      render: (r) => (
        <span className="cell-nowrap tabular-nums" dir="ltr" style={{ unicodeBidi: 'isolate' }}>
          {r.phone}
        </span>
      ),
    },
    {
      key: 'tier',
      header: t.customers.tier,
      align: 'center',
      render: (r) => (
        <Badge tone={r.tier === 'vip' ? 'gold' : r.tier === 'gold' ? 'warning' : 'neutral'}>
          {t.status[r.tier] || r.tier}
        </Badge>
      ),
    },
    {
      key: 'offers',
      header: lang === 'ar' ? 'العروض والخصومات' : 'Offers Opt-in',
      align: 'center',
      render: (r) => (
        <div className="table-actions" style={{ justifyContent: 'center' }}>
          <Badge tone={r.marketingConsent ? 'success' : 'neutral'}>
            {r.marketingConsent
              ? lang === 'ar'
                ? 'مشترك بالعروض'
                : 'Subscribed'
              : lang === 'ar'
                ? 'غير مشترك'
                : 'Not Opted-in'}
          </Badge>
          {canEdit && (
            <Button
              variant="glass"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                toggleConsent(r);
              }}
              title={lang === 'ar' ? 'تبديل حالة الاشتراك' : 'Toggle opt-in'}
              style={{ padding: '0 8px' }}
            >
              <CheckCircle2 size={13} />
            </Button>
          )}
        </div>
      ),
    },
    {
      key: 'visits',
      header: t.customers.visits,
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{r.visitsCount}</span>,
    },
    {
      key: 'spend',
      header: t.customers.lifetimeSpend,
      align: 'end',
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600 }}>
          {formatMoney(Number(r.lifetimeSpend))}
        </span>
      ),
    },
    {
      key: 'lastVisit',
      header: t.customers.lastVisit,
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          {formatLocalizedDate(r.updatedAt, lang)}
        </span>
      ),
    },
    ...(canBroadcast
      ? [
          {
            key: 'actions',
            header: t.common.actions,
            align: 'end' as const,
            render: (r: ApiCustomer) => (
              <div className="table-actions">
                <Button
                  variant="glass"
                  size="sm"
                  icon={<MessageCircle size={13} color="#25D366" />}
                  disabled={!r.marketingConsent}
                  title={
                    r.marketingConsent
                      ? lang === 'ar'
                        ? 'مراسلة العميل على واتساب'
                        : 'Message on WhatsApp'
                      : lang === 'ar'
                        ? 'العميل غير موافق على رسائل العروض'
                        : 'Customer did not opt in'
                  }
                  onClick={() => quickMessageCustomer(r)}
                >
                  {lang === 'ar' ? 'واتساب' : 'WhatsApp'}
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.customers.title}
        subtitle={t.customers.subtitle}
        actions={
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {canBroadcast && (
              <Button variant="glass" icon={<Megaphone size={16} />} onClick={() => setBroadcastOpen(true)}>
                {lang === 'ar' ? 'إرسال العروض للعملاء' : 'Send Offers (WhatsApp)'}
              </Button>
            )}
            {hasPermission('customers:create') && (
              <Button variant="primary" icon={<UserPlus size={16} />} onClick={() => setOpen(true)}>
                {t.customers.addCustomer}
              </Button>
            )}
          </div>
        }
      />

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder={
          lang === 'ar'
            ? 'ابحث باسم العميل، رقم الجوال (010 / ٠١٠)، أو البريد...'
            : 'Search client name, mobile (010 / ٠١٠), or email...'
        }
        pills={[
          { id: 'all', label: t.common.all },
          { id: 'optin', label: lang === 'ar' ? 'مشتركو العروض' : 'Offers Opt-in' },
          { id: 'vip', label: t.status.vip },
          { id: 'gold', label: t.status.gold },
          { id: 'silver', label: t.status.silver },
        ]}
        activePill={filter}
        onPillChange={setFilter}
      />

      {apiError && (
        <div
          className="glass-panel"
          style={{ padding: 14, borderColor: 'var(--status-danger)', color: 'var(--status-danger)', fontSize: 13 }}
        >
          {apiError}
        </div>
      )}

      <DataTable
        columns={columns}
        data={customers}
        rowKey={(r) => r.id}
        loading={loading}
        onResetFilters={() => {
          setSearch('');
          setFilter('all');
        }}
      />

      <OffersBroadcastModal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} />

      <Modal open={open} onClose={() => setOpen(false)} title={t.customers.addCustomer}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErr(null);
            try {
              const cleanEn = name.trim() || nameAr.trim();
              const cleanAr = nameAr.trim() || name.trim();
              await apiRequest('/v1/customers', {
                method: 'POST',
                body: JSON.stringify({
                  name: cleanEn,
                  nameAr: cleanAr,
                  phone,
                  email: email || undefined,
                  tier: newTier,
                  marketingConsent,
                }),
              });
              setName('');
              setNameAr('');
              setPhone('');
              setEmail('');
              setMarketingConsent(true);
              setOpen(false);
              await loadCustomers();
            } catch (error) {
              setErr(error instanceof ApiError ? error.message : 'Failed to create customer');
            }
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          {err && <div className="field-error">{err}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label={lang === 'ar' ? 'الاسم (بالإنجليزية)' : 'Name (EN)'} value={name} onChange={(e) => setName(e.target.value)} />
            <Input label={lang === 'ar' ? 'الاسم (بالعربية)' : 'Name (AR)'} value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
          </div>
          <Input label={t.customers.phone} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01012345678" dir="ltr" />
          <Input label={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Select
            label={t.customers.tier}
            value={newTier}
            onChange={(e) => setNewTier(e.target.value as 'vip' | 'gold' | 'silver')}
            options={[
              { value: 'vip', label: t.status.vip },
              { value: 'gold', label: t.status.gold },
              { value: 'silver', label: t.status.silver },
            ]}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={marketingConsent}
              onChange={(e) => setMarketingConsent(e.target.checked)}
            />
            <span>{lang === 'ar' ? 'موافق على استلام العروض والخصومات عبر واتساب' : 'Opt-in to receive offers & discounts'}</span>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
