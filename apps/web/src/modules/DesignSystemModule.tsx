import React, { useState } from 'react';
import { Sparkles, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { TableSkeleton, EmptyState } from '../components/ui/Feedback';

const PALETTE = [
  { name: 'Primary Background', nameAr: 'الخلفية الأساسية', hex: '#08090B', token: '--bg-primary' },
  { name: 'Secondary Background', nameAr: 'الخلفية الثانوية', hex: '#101216', token: '--bg-secondary' },
  { name: 'Surface', nameAr: 'السطح الزجاجي', hex: '#17191E', token: '--surface' },
  { name: 'Elevated Surface', nameAr: 'السطح المرتفع', hex: '#252832', token: '--surface-elevated' },
  { name: 'Primary Gold', nameAr: 'الذهبي الرئيسي', hex: '#D8B474', token: '--gold-primary' },
  { name: 'Secondary Gold', nameAr: 'الذهبي الثانوي', hex: '#A9803E', token: '--gold-secondary' },
  { name: 'Pearl White', nameAr: 'الأبيض اللؤلؤي', hex: '#F7F4ED', token: '--text-primary' },
  { name: 'Muted Text', nameAr: 'النص الثانوي', hex: '#9D9DA4', token: '--text-muted' },
];

export const DesignSystemModule: React.FC = () => {
  const { t, lang, formatMoney } = useApp();
  const [sampleInput, setSampleInput] = useState('');

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <PageHeader title={t.designSystem.title} subtitle={t.designSystem.subtitle} />

      {/* Color Tokens */}
      <div className="glass-panel" style={{ padding: 22 }}>
        <h3 style={{ margin: '0 0 16px', fontSize: 15.5, fontWeight: 600 }}>
          {lang === 'ar' ? 'رموز الألوان والهوية' : 'Color Tokens'}
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
          {PALETTE.map((c) => (
            <div
              key={c.hex}
              className="recessed-glass"
              style={{
                padding: 12,
                borderRadius: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  height: 48,
                  borderRadius: 8,
                  background: c.hex,
                  border: '1px solid var(--border-metallic)',
                }}
              />
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>{lang === 'ar' ? c.nameAr : c.name}</div>
              <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--gold-primary)' }}>
                {c.hex} • {c.token}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Buttons & Badges */}
      <div className="two-col-grid">
        <div className="glass-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>
            {lang === 'ar' ? 'الأزرار وشارات الحالة' : 'Buttons & Status Badges'}
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Button variant="primary" icon={<Sparkles size={15} />}>
              {lang === 'ar' ? 'زر ذهبي رئيسي' : 'Primary Gold'}
            </Button>
            <Button variant="glass">{lang === 'ar' ? 'زجاج سائل' : 'Liquid Glass'}</Button>
            <Button variant="ghost">{lang === 'ar' ? 'إجراء ثانوي' : 'Ghost Action'}</Button>
            <Button variant="danger">{t.common.delete}</Button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Badge tone="gold">{t.status.vip}</Badge>
            <Badge tone="success">{t.status.completed}</Badge>
            <Badge tone="warning">{t.status.lowStock}</Badge>
            <Badge tone="danger">{t.status.outOfStock}</Badge>
            <Badge tone="neutral">{t.status.draft}</Badge>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>
            {lang === 'ar' ? 'التحقق من المدخلات والأرقام المالية' : 'Validation & Tabular Numerals'}
          </h3>
          <Input
            label={lang === 'ar' ? 'حقل رقمي متحقق منه' : 'Validated Numeric Input'}
            value={sampleInput}
            onChange={(e) => setSampleInput(e.target.value)}
            placeholder={lang === 'ar' ? 'اكتب لمسح التنبيه...' : 'Type to clear validation...'}
            error={
              !sampleInput
                ? lang === 'ar'
                  ? 'المبلغ مطلوب للترحيل المحاسبي.'
                  : 'Amount is required for ledger posting.'
                : undefined
            }
          />
          <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700, color: 'var(--gold-primary)' }}>
            {formatMoney(128450)}
          </div>
        </div>
      </div>

      {/* Skeleton & Empty State */}
      <div className="two-col-grid">
        <div className="glass-panel" style={{ padding: 22 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: 15.5, fontWeight: 600 }}>
            {t.common.simulateSkeleton}
          </h3>
          <TableSkeleton rows={3} cols={4} />
        </div>
        <div className="glass-panel">
          <EmptyState
            title={t.common.noResults}
            description={t.common.noResultsDesc}
            icon={<ShieldCheck size={22} />}
          />
        </div>
      </div>
    </div>
  );
};

