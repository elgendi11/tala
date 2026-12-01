import React, { useEffect, useMemo, useState } from 'react';
import { MessageCircle, Download, Copy, Check, Sparkles } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Select } from '../ui/Input';
import { apiRequest, ApiError } from '../../services/apiClient';
import { useApp } from '../../context/AppContext';
import {
  buildWhatsAppOfferMessage,
  buildWhatsAppUrl,
  normalizeWhatsAppPhone,
} from '../../utils/whatsappInvoice';

interface MarketingContact {
  id: string;
  name: string;
  nameAr: string;
  phone: string;
  tier: string;
  visitsCount: number;
  lifetimeSpend: string | number;
}

interface ActiveOffer {
  id: string;
  productName: string;
  productNameAr: string;
  title: string | null;
  originalPrice: number;
  offerPrice: number;
  discountPercent: number | null;
  endsAt: string;
}

interface OffersBroadcastModalProps {
  open: boolean;
  onClose: () => void;
}

/** CSV export with UTF-8 BOM so Excel opens Arabic customer names cleanly. */
function downloadContactsCsv(contacts: MarketingContact[]) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Name', 'Name (AR)', 'Phone', 'Tier', 'Visits', 'Lifetime Spend'].map(esc).join(',');
  const rows = contacts.map((c) =>
    [c.name, c.nameAr, c.phone, c.tier, c.visitsCount, c.lifetimeSpend].map(esc).join(','),
  );
  const blob = new Blob(['\uFEFF' + [header, ...rows].join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tala-offers-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const OffersBroadcastModal: React.FC<OffersBroadcastModalProps> = ({ open, onClose }) => {
  const { lang, formatMoney, storeName, storeNameAr } = useApp();
  const displayStore = (lang === 'ar' ? storeNameAr : storeName) || 'TALA';

  const [contacts, setContacts] = useState<MarketingContact[]>([]);
  const [offers, setOffers] = useState<ActiveOffer[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [selectedOfferId, setSelectedOfferId] = useState<string>('custom');
  const [customBody, setCustomBody] = useState('');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setErr(null);
    setSentIds(new Set());
    setCopied(false);

    Promise.all([
      apiRequest<{ items: MarketingContact[] }>('/v1/customers/marketing-contacts'),
      apiRequest<{ items: ActiveOffer[] }>('/v1/offers').catch(() => ({ items: [] as ActiveOffer[] })),
    ])
      .then(([cRes, oRes]) => {
        if (cancelled) return;
        setContacts(cRes.items);
        setOffers(oRes.items);
        if (oRes.items.length > 0) {
          setSelectedOfferId(oRes.items[0].id);
        } else {
          setSelectedOfferId('custom');
        }
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof ApiError ? e.message : 'Failed to load contacts');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const filteredContacts = useMemo(
    () => (tierFilter === 'all' ? contacts : contacts.filter((c) => c.tier === tierFilter)),
    [contacts, tierFilter],
  );

  const selectedOffer = offers.find((o) => o.id === selectedOfferId);

  const buildMsg = (customerName?: string) =>
    buildWhatsAppOfferMessage({
      lang,
      customerName,
      storeName: displayStore,
      offerTitle: selectedOffer?.title || undefined,
      productName: selectedOffer
        ? lang === 'ar'
          ? selectedOffer.productNameAr
          : selectedOffer.productName
        : undefined,
      originalPrice: selectedOffer?.originalPrice,
      offerPrice: selectedOffer?.offerPrice,
      discountPercent: selectedOffer?.discountPercent,
      endsAt: selectedOffer?.endsAt,
      customBody:
        selectedOfferId === 'custom'
          ? customBody.trim() ||
            (lang === 'ar' ? '(اكتب نص العرض أو الخصم أعلاه للمعاينة)' : '(Type your offer message above to preview)')
          : undefined,
      formatMoney,
    });

  const previewText = buildMsg(filteredContacts[0] ? (lang === 'ar' ? filteredContacts[0].nameAr : filteredContacts[0].name) : undefined);

  const sendToContact = (c: MarketingContact) => {
    const digits = normalizeWhatsAppPhone(c.phone);
    if (!digits) return;
    const msg = buildMsg(lang === 'ar' ? c.nameAr : c.name);
    window.open(buildWhatsAppUrl(digits, msg), '_blank', 'noopener,noreferrer');
    setSentIds((prev) => new Set(prev).add(c.id));
  };

  const handleCopyNumbers = async () => {
    const list = filteredContacts.map((c) => c.phone).join('\n');
    try {
      await navigator.clipboard.writeText(list);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked without HTTPS/focus; ignore silently
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lang === 'ar' ? 'إرسال العروض والخصومات عبر واتساب' : 'Send Offers & Discounts via WhatsApp'}
      maxWidth={720}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {err && <div className="field-error">{err}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Select
            label={lang === 'ar' ? 'اختر عرضاً أو رسالة مخصصة' : 'Select Offer or Custom Message'}
            value={selectedOfferId}
            onChange={(e) => setSelectedOfferId(e.target.value)}
            options={[
              ...offers.map((o) => ({
                value: o.id,
                label: `${lang === 'ar' ? o.productNameAr : o.productName} (${o.discountPercent ? `-${Math.round(o.discountPercent)}%` : formatMoney(o.offerPrice)})`,
              })),
              { value: 'custom', label: lang === 'ar' ? 'رسالة عرض / خصم مخصصة' : 'Custom Offer Message' },
            ]}
          />
          <Select
            label={lang === 'ar' ? 'الفئة المستهدفة' : 'Audience Tier'}
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            options={[
              { value: 'all', label: lang === 'ar' ? `الكل (${contacts.length})` : `All (${contacts.length})` },
              { value: 'vip', label: 'VIP' },
              { value: 'gold', label: lang === 'ar' ? 'الفئة الذهبية' : 'Gold' },
              { value: 'silver', label: lang === 'ar' ? 'الفئة الفضية' : 'Silver' },
            ]}
          />
        </div>

        {selectedOfferId === 'custom' && (
          <div className="field-group">
            <label className="field-label">
              {lang === 'ar' ? 'نص العرض أو الخصم' : 'Offer / Discount Message'}
            </label>
            <textarea
              className="luxury-input"
              rows={3}
              value={customBody}
              onChange={(e) => setCustomBody(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'مثال: خصم 20% على جميع الساعات والأساور هذا الأسبوع بمناسبة التشكيلة الجديدة ✨'
                  : 'Example: Enjoy 20% OFF all watches and bracelets this week ✨'
              }
              style={{ resize: 'vertical', minHeight: 74, paddingTop: 10 }}
            />
          </div>
        )}

        <div
          className="glass-panel"
          style={{
            padding: 12,
            background: 'rgba(212, 175, 55, 0.05)',
            borderColor: 'var(--border-gold)',
            fontSize: 12.5,
            whiteSpace: 'pre-wrap',
            lineHeight: 1.55,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--gold-primary)', fontWeight: 700, marginBottom: 6 }}>
            <Sparkles size={13} />
            {lang === 'ar' ? 'معاينة رسالة الواتساب' : 'WhatsApp Message Preview'}
          </div>
          {previewText}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {lang === 'ar'
              ? `العملاء الموافقون على العروض: ${filteredContacts.length}`
              : `Opted-in contacts: ${filteredContacts.length}`}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              type="button"
              variant="glass"
              size="sm"
              icon={copied ? <Check size={14} /> : <Copy size={14} />}
              disabled={filteredContacts.length === 0}
              onClick={handleCopyNumbers}
            >
              {copied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ الأرقام' : 'Copy Phones'}
            </Button>
            <Button
              type="button"
              variant="glass"
              size="sm"
              icon={<Download size={14} />}
              disabled={filteredContacts.length === 0}
              onClick={() => downloadContactsCsv(filteredContacts)}
            >
              {lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}
            </Button>
          </div>
        </div>

        <div
          style={{
            maxHeight: 260,
            overflowY: 'auto',
            border: '1px solid var(--border-subtle)',
            borderRadius: 12,
          }}
        >
          {loading ? (
            <div style={{ padding: 18, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              {lang === 'ar' ? 'جاري تحميل قائمة العملاء...' : 'Loading contacts...'}
            </div>
          ) : filteredContacts.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              {lang === 'ar'
                ? 'لا يوجد عملاء موافقون على العروض في هذه الفئة بعد. سجّل بيانات العميل من شاشة البيع (POS).'
                : 'No opted-in clients yet. Capture client details in Point of Sale.'}
            </div>
          ) : (
            filteredContacts.map((c) => {
              const sent = sentIds.has(c.id);
              const disabledSend = selectedOfferId === 'custom' && !customBody.trim();
              return (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 14px',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 13.5 }}>{lang === 'ar' ? c.nameAr : c.name}</strong>
                      <Badge tone={c.tier === 'vip' ? 'gold' : 'neutral'} dot={false}>
                        {c.tier.toUpperCase()}
                      </Badge>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      <span className="tabular-nums" dir="ltr" style={{ unicodeBidi: 'isolate' }}>
                        {c.phone}
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant={sent ? 'glass' : 'primary'}
                    size="sm"
                    disabled={disabledSend}
                    icon={sent ? <Check size={14} /> : <MessageCircle size={14} />}
                    onClick={() => sendToContact(c)}
                  >
                    {sent
                      ? lang === 'ar'
                        ? 'تم الفتح'
                        : 'Opened'
                      : lang === 'ar'
                        ? 'إرسال واتساب'
                        : 'WhatsApp'}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
};
