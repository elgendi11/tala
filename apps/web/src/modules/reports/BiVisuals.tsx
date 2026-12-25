import React from 'react';
import { RotateCcw, ChevronLeft, ChevronRight, BarChart3 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Input, Select } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { BiFilterState, FilterOptionsResponse } from './biTypes';
import {
  localDateInputValue,
  localDaysAgoInputValue,
  localMonthStartInputValue,
} from '../../utils/dateRange';

interface FilterPanelProps {
  filters: BiFilterState;
  options: FilterOptionsResponse | null;
  onChange: (patch: Partial<BiFilterState>) => void;
  onReset: () => void;
}

export const BiFilterPanel: React.FC<FilterPanelProps> = ({
  filters,
  options,
  onChange,
  onReset,
}) => {
  const { lang } = useApp();
  const allLabel = lang === 'ar' ? 'الكل' : 'All';
  const todayStr = localDateInputValue();
  const weekStartStr = localDaysAgoInputValue(6);
  const monthStartStr = localMonthStartInputValue();

  const isAll = !filters.from && !filters.to;
  const isToday = filters.from === todayStr && filters.to === todayStr;
  const is7d = filters.from === weekStartStr && filters.to === todayStr;
  const isMonth = filters.from === monthStartStr && filters.to === todayStr;

  return (
    <div className="glass-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
          {lang === 'ar' ? 'نطاق سريع:' : 'Quick Range:'}
        </span>
        {[
          { id: 'all', label: lang === 'ar' ? 'الكل' : 'All Time', active: isAll, from: '', to: '' },
          { id: 'today', label: lang === 'ar' ? 'اليوم' : 'Today', active: isToday, from: todayStr, to: todayStr },
          { id: '7d', label: lang === 'ar' ? '٧ أيام' : '7 Days', active: is7d, from: weekStartStr, to: todayStr },
          { id: 'month', label: lang === 'ar' ? 'هذا الشهر' : 'This Month', active: isMonth, from: monthStartStr, to: todayStr },
        ].map((p) => (
          <Button
            key={p.id}
            type="button"
            size="sm"
            variant={p.active ? 'primary' : 'glass'}
            onClick={() => onChange({ from: p.from, to: p.to, page: 1 })}
          >
            {p.label}
          </Button>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
          gap: 12,
          alignItems: 'end',
        }}
      >
      <Input
        label={lang === 'ar' ? 'من تاريخ' : 'From Date'}
        type="date"
        value={filters.from}
        onChange={(e) => onChange({ from: e.target.value, page: 1 })}
      />
      <Input
        label={lang === 'ar' ? 'إلى تاريخ' : 'To Date'}
        type="date"
        value={filters.to}
        onChange={(e) => onChange({ to: e.target.value, page: 1 })}
      />
      <Select
        label={lang === 'ar' ? 'الفئة' : 'Category'}
        value={filters.categoryId}
        onChange={(e) => onChange({ categoryId: e.target.value, page: 1 })}
        options={[
          { value: '', label: allLabel },
          ...(options?.categories ?? []).map((c) => ({
            value: c.id,
            label: lang === 'ar' ? c.nameAr : c.name,
          })),
        ]}
      />
      <Select
        label={lang === 'ar' ? 'العلامة التجارية' : 'Brand'}
        value={filters.brandId}
        onChange={(e) => onChange({ brandId: e.target.value, page: 1 })}
        options={[
          { value: '', label: allLabel },
          ...(options?.brands ?? []).map((b) => ({
            value: b.id,
            label: lang === 'ar' ? b.nameAr : b.name,
          })),
        ]}
      />
      <Select
        label={lang === 'ar' ? 'المنتج' : 'Product'}
        value={filters.productId}
        onChange={(e) => onChange({ productId: e.target.value, page: 1 })}
        options={[
          { value: '', label: allLabel },
          ...(options?.products ?? []).map((p) => ({
            value: p.id,
            label: lang === 'ar' ? p.nameAr : p.name,
          })),
        ]}
      />
      <Select
        label={lang === 'ar' ? 'المورد' : 'Supplier'}
        value={filters.supplierId}
        onChange={(e) => onChange({ supplierId: e.target.value, page: 1 })}
        options={[
          { value: '', label: allLabel },
          ...(options?.suppliers ?? []).map((s) => ({
            value: s.id,
            label: lang === 'ar' ? s.nameAr : s.name,
          })),
        ]}
      />
      <Select
        label={lang === 'ar' ? 'العميل' : 'Customer'}
        value={filters.customerId}
        onChange={(e) => onChange({ customerId: e.target.value, page: 1 })}
        options={[
          { value: '', label: allLabel },
          ...(options?.customers ?? []).map((c) => ({
            value: c.id,
            label: lang === 'ar' ? `${c.nameAr} (${c.phone})` : `${c.name} (${c.phone})`,
          })),
        ]}
      />
      <Select
        label={lang === 'ar' ? 'طريقة الدفع' : 'Payment Method'}
        value={filters.paymentMethodCode}
        onChange={(e) => onChange({ paymentMethodCode: e.target.value, page: 1 })}
        options={[
          { value: '', label: allLabel },
          ...(options?.paymentMethods ?? []).map((pm) => ({
            value: pm.code,
            label: lang === 'ar' ? pm.nameAr : pm.name,
          })),
        ]}
      />
      <Select
        label={lang === 'ar' ? 'البائع / المستخدم' : 'Salesperson / User'}
        value={filters.userId}
        onChange={(e) => onChange({ userId: e.target.value, page: 1 })}
        options={[
          { value: '', label: allLabel },
          ...(options?.users ?? []).map((u) => ({
            value: u.id,
            label: lang === 'ar' ? u.fullNameAr : u.fullName,
          })),
        ]}
      />
      <Input
        label={lang === 'ar' ? 'بحث' : 'Search'}
        placeholder={lang === 'ar' ? 'SKU أو اسم...' : 'SKU or name...'}
        value={filters.search}
        onChange={(e) => onChange({ search: e.target.value, page: 1 })}
      />
      <div>
        <Button variant="glass" size="md" icon={<RotateCcw size={14} />} onClick={onReset}>
          {lang === 'ar' ? 'إعادة ضبط' : 'Reset'}
        </Button>
      </div>
      </div>
    </div>
  );
};

interface GoldBarSeriesProps {
  title: string;
  bars: { label: string; value: number; secondary?: number }[];
  primaryLabel: string;
  secondaryLabel?: string;
}

export const GoldBarSeries: React.FC<GoldBarSeriesProps> = ({
  title,
  bars,
  primaryLabel,
  secondaryLabel,
}) => {
  const { formatMoney } = useApp();
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const max = Math.max(
    1,
    ...bars.map((b) => Math.max(Math.abs(b.value), Math.abs(b.secondary ?? 0)))
  ) * 1.15;

  return (
    <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="luxury-section-head">
        <div className="luxury-section-title-group">
          <span className="luxury-section-icon">
            <BarChart3 size={15} />
          </span>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{title}</h3>
        </div>
        {hoveredIdx !== null && bars[hoveredIdx] ? (
          <span className="badge badge-gold tabular-nums">
            {bars[hoveredIdx].label}: {formatMoney(bars[hoveredIdx].value)}
          </span>
        ) : (
          <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: 'var(--text-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 3,
                  background: 'var(--gold-gradient)',
                  boxShadow: '0 0 8px rgba(216, 180, 116, 0.45)',
                }}
              />
              {primaryLabel}
            </span>
            {secondaryLabel && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 3,
                    background: 'rgba(224, 108, 117, 0.35)',
                    border: '1px solid rgba(224, 108, 117, 0.45)',
                  }}
                />
                {secondaryLabel}
              </span>
            )}
          </div>
        )}
      </div>

      {bars.length === 0 ? (
        <div
          className="recessed-glass"
          style={{ padding: 32, borderRadius: 12, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}
        >
          —
        </div>
      ) : (
        <div
          className="glass-chart-stage"
          style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}
        >
          <div className="glass-chart-gridlines" aria-hidden="true">
            <div className="glass-chart-gridline" />
            <div className="glass-chart-gridline" />
            <div className="glass-chart-gridline" />
            <div className="glass-chart-gridline" />
          </div>

          {bars.map((b, idx) => {
            const h1 = Math.max(6, Math.round((Math.max(0, b.value) / max) * 144));
            const h2 =
              b.secondary !== undefined
                ? Math.max(4, Math.round((Math.max(0, b.secondary) / max) * 144))
                : 0;
            return (
              <div
                key={b.label}
                title={`${b.label}: ${formatMoney(b.value)}`}
                className="glass-bar-col"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{
                  position: 'relative',
                  zIndex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 7,
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 148 }}>
                  <div className="glass-bar-primary" style={{ height: h1 }} />
                  {b.secondary !== undefined && (
                    <div className="glass-bar-secondary" style={{ height: h2 }} />
                  )}
                </div>
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 10.5,
                    color: hoveredIdx === idx ? 'var(--gold-primary)' : 'var(--text-muted)',
                    fontWeight: hoveredIdx === idx ? 600 : 400,
                    maxWidth: '100%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {b.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface PaginationBarProps {
  page: number;
  limit: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}

export const BiPaginationBar: React.FC<PaginationBarProps> = ({
  page,
  limit,
  total,
  onPageChange,
}) => {
  const { lang } = useApp();
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '10px 4px',
        fontSize: 12.5,
        color: 'var(--text-muted)',
      }}
    >
      <span className="tabular-nums">
        {lang === 'ar'
          ? `صفحة ${page} من ${totalPages} (${total} سجل)`
          : `Page ${page} of ${totalPages} (${total} records)`}
      </span>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button
          variant="glass"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          icon={<ChevronLeft size={14} />}
        >
          {lang === 'ar' ? 'السابق' : 'Prev'}
        </Button>
        <Button
          variant="glass"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          icon={<ChevronRight size={14} />}
        >
          {lang === 'ar' ? 'التالي' : 'Next'}
        </Button>
      </div>
    </div>
  );
};
