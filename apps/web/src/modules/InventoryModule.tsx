import React, { useState, useEffect, useCallback } from 'react';
import { Boxes, Vault, AlertTriangle, SlidersHorizontal, PackagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import { PageHeader } from '../components/ui/PageHeader';
import { KpiCard } from '../components/ui/KpiCard';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input, Select } from '../components/ui/Input';
import { apiRequest, ApiError } from '../services/apiClient';

interface ApiInventoryOffer {
  id: string;
  title?: string | null;
  originalPrice: number;
  offerPrice: number;
  discountPercent: number | null;
  endsAt: string;
}

interface ApiInventoryRow {
  id: string;
  variantId: string;
  quantity: number;
  reservedQty: number;
  damagedQty: number;
  quarantinedQty: number;
  averageCost: number;
  valuation: number;
  sellingPrice?: number;
  originalPrice?: number;
  activeOffer?: ApiInventoryOffer | null;
  isLowStock: boolean;
  recommendedReorderQty: number;
  variant: {
    sku: string;
    reorderPoint: number;
    sellingPrice?: string | number | null;
    prices?: { retailPrice: string | number }[];
    product: {
      name: string;
      nameAr: string;
      sellingPrice?: string | number;
    };
  };
}

const INVENTORY_SYNC_EVENTS = [
  'PRODUCT_UPDATED',
  'OFFER_UPDATED',
  'SALE_CREATED',
  'SALE_COMPLETED',
  'SALE_RETURNED',
  'STOCK_ADJUSTED',
  'INVENTORY_UPDATED',
  'GOODS_RECEIVED',
] as const;

function normalizeNumericInput(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
    .trim();
}

function resolveInventorySellingPrice(row: ApiInventoryRow): number {
  const raw =
    row.sellingPrice ??
    row.variant.prices?.[0]?.retailPrice ??
    row.variant.sellingPrice ??
    row.variant.product.sellingPrice ??
    0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export const InventoryModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification, globalSearch, setGlobalSearch } = useApp();
  const { hasPermission } = useAuth();

  const [rows, setRows] = useState<ApiInventoryRow[]>([]);
  const [totalValuation, setTotalValuation] = useState(0);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState(globalSearch);
  const [filter, setFilter] = useState('all');

  const [editing, setEditing] = useState<ApiInventoryRow | null>(null);
  const [adjustMode, setAdjustMode] = useState<'SUBTRACT' | 'ADD' | 'SET'>('SUBTRACT');
  const [deltaInput, setDeltaInput] = useState('');
  const [reason, setReason] = useState('');
  const [bucket, setBucket] = useState<'AVAILABLE' | 'DAMAGED' | 'QUARANTINED'>('AVAILABLE');
  const [resetAvgCostOnZero, setResetAvgCostOnZero] = useState(false);
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [adjustErr, setAdjustErr] = useState<string | null>(null);

  const [clearingTarget, setClearingTarget] = useState<ApiInventoryRow | null>(null);
  const [clearReason, setClearReason] = useState('');
  const [clearResetCost, setClearResetCost] = useState(true);
  const [clearSaving, setClearSaving] = useState(false);
  const [clearErr, setClearErr] = useState<string | null>(null);

  const [openingTarget, setOpeningTarget] = useState<ApiInventoryRow | null>(null);
  const [openingQty, setOpeningQty] = useState('1');
  const [openingCost, setOpeningCost] = useState('');
  const [openingNotes, setOpeningNotes] = useState('');
  const [openingErr, setOpeningErr] = useState<string | null>(null);

  useEffect(() => {
    if (globalSearch) {
      setSearch(globalSearch);
      setGlobalSearch('');
    }
  }, [globalSearch, setGlobalSearch]);

  const loadInventory = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setApiError(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest<{
        items: ApiInventoryRow[];
        summary: { totalValuation: number };
      }>(`/v1/inventory?${params.toString()}`);
      setRows(res.items);
      setTotalValuation(res.summary.totalValuation);
    } catch (err) {
      if (!silent) {
        setApiError(err instanceof ApiError ? err.message : 'Failed to load inventory balances');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadInventory(false);
  }, [loadInventory]);

  useRealtimeSync({
    events: INVENTORY_SYNC_EVENTS,
    onSync: () => loadInventory(true),
  });

  const filtered = rows.filter((r) => {
    if (filter === 'low') return r.quantity > 0 && r.isLowStock;
    if (filter === 'out') return r.quantity === 0;
    return true;
  });

  const lowCount = rows.filter((r) => r.isLowStock).length;
  const outCount = rows.filter((r) => r.quantity === 0).length;

  const handleOpeningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openingTarget) return;
    setOpeningErr(null);
    try {
      await apiRequest('/v1/inventory/opening-stock', {
        method: 'POST',
        body: JSON.stringify({
          variantId: openingTarget.variantId,
          quantity: Number(openingQty),
          unitCost: Number(openingCost),
          notes: openingNotes.trim() || undefined,
        }),
      });
      setOpeningTarget(null);
      setOpeningQty('1');
      setOpeningCost('');
      setOpeningNotes('');
      pushNotification({
        title: 'Opening Stock Recorded',
        titleAr: 'تم تسجيل الرصيد الافتتاحي',
        message: `${openingTarget.variant.sku} balance & MWAC updated`,
        messageAr: `تم تحديث رصيد وتكلفة ${openingTarget.variant.sku}`,
        type: 'success',
      });
      await loadInventory();
    } catch (err) {
      setOpeningErr(err instanceof ApiError ? err.message : 'Opening stock failed');
    }
  };

  const getBucketCurrentQty = (row: ApiInventoryRow, b: 'AVAILABLE' | 'DAMAGED' | 'QUARANTINED') => {
    if (b === 'DAMAGED') return row.damagedQty;
    if (b === 'QUARANTINED') return row.quarantinedQty;
    return row.quantity;
  };

  const computeAdjustPreview = () => {
    if (!editing) return { currentQty: 0, delta: 0, nextQty: 0, valid: false };
    const currentQty = getBucketCurrentQty(editing, bucket);
    const normalized = normalizeNumericInput(deltaInput);
    if (!normalized) return { currentQty, delta: 0, nextQty: currentQty, valid: false };
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
      return { currentQty, delta: 0, nextQty: currentQty, valid: false };
    }
    let delta = 0;
    if (adjustMode === 'SUBTRACT') {
      delta = -Math.abs(parsed);
    } else if (adjustMode === 'ADD') {
      delta = Math.abs(parsed);
    } else {
      delta = parsed - currentQty;
    }
    const nextQty = currentQty + delta;
    return { currentQty, delta, nextQty, valid: delta !== 0 && nextQty >= 0 };
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || adjustSaving) return;
    setAdjustErr(null);

    const preview = computeAdjustPreview();
    if (preview.delta === 0) {
      setAdjustErr(
        lang === 'ar'
          ? 'يرجى إدخال كمية صحيحة مختلفة عن الصفر لتعديل المخزون'
          : 'Please enter a valid non-zero quantity to adjust stock'
      );
      return;
    }
    if (preview.nextQty < 0) {
      setAdjustErr(
        lang === 'ar'
          ? `لا يمكن أن يصبح الرصيد سالباً (المتوفر الحالي: ${preview.currentQty})`
          : `Resulting stock cannot be negative (current available: ${preview.currentQty})`
      );
      return;
    }

    const finalReason =
      reason.trim() ||
      (lang === 'ar' ? 'تعديل مخزون يدوي' : 'Manual stock adjustment');

    setAdjustSaving(true);
    try {
      await apiRequest('/v1/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          variantId: editing.variantId,
          quantityDelta: preview.delta,
          reason: finalReason,
          bucket,
          resetAverageCost: bucket === 'AVAILABLE' && preview.nextQty === 0 && resetAvgCostOnZero,
        }),
      });
      const updatedSku = editing.variant.sku;
      setEditing(null);
      setDeltaInput('');
      setReason('');
      setResetAvgCostOnZero(false);
      pushNotification({
        title: 'Inventory Adjusted',
        titleAr: 'تم تعديل المخزون',
        message: `${updatedSku} updated to ${preview.nextQty}`,
        messageAr: `تم تحديث رصيد ${updatedSku} إلى ${preview.nextQty}`,
        type: 'success',
      });
      await loadInventory();
    } catch (err) {
      setAdjustErr(err instanceof ApiError ? err.message : 'Adjustment failed');
    } finally {
      setAdjustSaving(false);
    }
  };

  const handleClearStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearingTarget || clearSaving) return;
    setClearErr(null);
    setClearSaving(true);
    try {
      await apiRequest('/v1/inventory/clear-stock', {
        method: 'POST',
        body: JSON.stringify({
          variantId: clearingTarget.variantId,
          reason:
            clearReason.trim() ||
            (lang === 'ar' ? 'إزالة كمية مضافة بالخطأ' : 'Removed accidental stock entry'),
          includeDamagedAndQuarantined: true,
          resetAverageCost: clearResetCost,
        }),
      });
      const clearedSku = clearingTarget.variant.sku;
      setClearingTarget(null);
      setClearReason('');
      setClearResetCost(true);
      pushNotification({
        title: 'Stock Cleared',
        titleAr: 'تمت إزالة الرصيد من المخزون',
        message: `${clearedSku} cleared to 0 without affecting cash or sales`,
        messageAr: `تم تصفير رصيد ${clearedSku} من المخزون دون التأثير على الصندوق أو المبيعات`,
        type: 'success',
      });
      await loadInventory();
    } catch (err) {
      setClearErr(err instanceof ApiError ? err.message : 'Failed to clear stock');
    } finally {
      setClearSaving(false);
    }
  };

  const columns: Column<ApiInventoryRow>[] = [
    {
      key: 'sku',
      header: t.products.sku,
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
          {r.variant.sku}
        </span>
      ),
    },
    {
      key: 'name',
      header: t.products.name,
      render: (r) => (
        <span className="cell-nowrap" style={{ fontWeight: 500 }}>
          {lang === 'ar' ? r.variant.product.nameAr : r.variant.product.name}
        </span>
      ),
    },
    {
      key: 'onHand',
      header: t.inventory.onHand,
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{r.quantity}</span>,
    },
    {
      key: 'avgCost',
      header: lang === 'ar' ? 'متوسط التكلفة' : 'Avg Cost',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.averageCost)}</span>,
    },
    {
      key: 'sellingPrice',
      header: t.inventory.sellingPrice,
      align: 'end',
      render: (r) => {
        const sellingPrice = resolveInventorySellingPrice(r);
        const offer = r.activeOffer;
        if (offer) {
          const originalPrice = Number(offer.originalPrice ?? r.originalPrice ?? sellingPrice);
          return (
            <div className="cell-nowrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Badge tone="gold" dot={false}>
                  -{Math.round(offer.discountPercent ?? 0)}%
                </Badge>
                <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--gold-primary)' }}>
                  {formatMoney(Number(offer.offerPrice ?? sellingPrice))}
                </span>
              </div>
              <span
                className="tabular-nums"
                style={{ fontSize: 11, color: 'var(--text-muted)', textDecoration: 'line-through' }}
              >
                {formatMoney(originalPrice)}
              </span>
            </div>
          );
        }
        return (
          <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600 }}>
            {formatMoney(sellingPrice)}
          </span>
        );
      },
    },
    {
      key: 'valuation',
      header: t.inventory.vaultValue,
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.valuation)}</span>,
    },
    {
      key: 'status',
      header: t.common.status,
      align: 'center',
      render: (r) => (
        <Badge tone={r.quantity === 0 ? 'danger' : r.isLowStock ? 'warning' : 'success'}>
          {r.quantity === 0 ? t.status.outOfStock : r.isLowStock ? t.status.lowStock : t.status.inStock}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) =>
        hasPermission('inventory:edit') ? (
          <div className="table-actions">
            {r.quantity === 0 && (
              <Button
                variant="primary"
                size="sm"
                icon={<PackagePlus size={13} />}
                onClick={() => {
                  setOpeningTarget(r);
                  setOpeningQty('1');
                  setOpeningCost(String(r.averageCost || 0));
                  setOpeningNotes('');
                  setOpeningErr(null);
                }}
              >
                {lang === 'ar' ? 'رصيد افتتاحي' : 'Opening Stock'}
              </Button>
            )}
            <Button
              variant="glass"
              size="sm"
              icon={<SlidersHorizontal size={13} />}
              onClick={() => {
                setEditing(r);
                setBucket('AVAILABLE');
                setAdjustMode(r.quantity > 0 ? 'SUBTRACT' : 'ADD');
                setDeltaInput(r.quantity > 0 ? String(r.quantity) : '1');
                setReason('');
                setResetAvgCostOnZero(false);
                setAdjustErr(null);
              }}
            >
              {t.inventory.adjustStock}
            </Button>
            {(r.quantity > 0 || r.damagedQty > 0 || r.quarantinedQty > 0) && (
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 size={13} />}
                onClick={() => {
                  setClearingTarget(r);
                  setClearReason(lang === 'ar' ? 'إزالة كمية مضافة بالخطأ' : 'Removed accidental stock entry');
                  setClearResetCost(true);
                  setClearErr(null);
                }}
              >
                {lang === 'ar' ? 'إزالة من المخزون' : 'Clear Stock'}
              </Button>
            )}
          </div>
        ) : null,
    },
  ];

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.inventory.title}
        subtitle={t.inventory.subtitle}
        actions={
          <Button
            variant="glass"
            size="sm"
            icon={<RefreshCw size={14} />}
            onClick={() => loadInventory(false)}
            disabled={loading}
          >
            {t.common.refresh}
          </Button>
        }
      />

      <div className="kpi-grid kpi-grid-3">
        <KpiCard
          label={t.inventory.totalSkus}
          value={String(rows.length)}
          subtitle={lang === 'ar' ? `${Math.max(0, rows.length - outCount)} متاح حالياً` : `${Math.max(0, rows.length - outCount)} in stock`}
          icon={<Boxes size={18} />}
        />
        <KpiCard
          label={t.inventory.vaultValue}
          value={formatMoney(totalValuation)}
          subtitle={lang === 'ar' ? 'بتكلفة المتوسط المرجح MWAC' : 'Weighted average cost (MWAC)'}
          icon={<Vault size={18} />}
          accent
        />
        <KpiCard
          label={t.inventory.lowAlerts}
          value={String(lowCount)}
          positive={lowCount === 0}
          delta={outCount > 0 ? (lang === 'ar' ? `${outCount} نفد كلياً` : `${outCount} out of stock`) : undefined}
          subtitle={
            lowCount === 0
              ? lang === 'ar'
                ? 'مستوى المخزون متوازن'
                : 'Stock levels balanced'
              : lang === 'ar'
                ? 'تحتاج لإعادة تزويد'
                : 'Below reorder point'
          }
          icon={<AlertTriangle size={18} />}
        />
      </div>

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder={
          lang === 'ar'
            ? 'ابحث برمز SKU، اسم الصنف، أو الباركود...'
            : 'Search SKU, product name, or barcode...'
        }
        pills={[
          { id: 'all', label: t.common.all },
          { id: 'low', label: t.status.lowStock },
          { id: 'out', label: t.status.outOfStock },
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
        data={filtered}
        rowKey={(r) => r.id}
        loading={loading}
        onResetFilters={() => {
          setSearch('');
          setFilter('all');
        }}
      />

      <Modal open={!!editing} onClose={() => setEditing(null)} title={t.inventory.adjustStock} maxWidth={450}>
        <form onSubmit={handleAdjustSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {adjustErr && <div className="field-error">{adjustErr}</div>}
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>
            {editing ? `${editing.variant.sku} — ${lang === 'ar' ? editing.variant.product.nameAr : editing.variant.product.name}` : ''}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Select
              label={lang === 'ar' ? 'نوع الرصيد' : 'Inventory Bucket'}
              value={bucket}
              onChange={(e) => setBucket(e.target.value as 'AVAILABLE' | 'DAMAGED' | 'QUARANTINED')}
              options={[
                { value: 'AVAILABLE', label: lang === 'ar' ? 'متاح / صالح للبيع' : 'Available / Resellable' },
                { value: 'DAMAGED', label: lang === 'ar' ? 'تالف' : 'Damaged' },
                { value: 'QUARANTINED', label: lang === 'ar' ? 'محجوز للفحص' : 'Quarantined' },
              ]}
            />
            <Select
              label={lang === 'ar' ? 'نوع العملية' : 'Operation'}
              value={adjustMode}
              onChange={(e) => setAdjustMode(e.target.value as 'SUBTRACT' | 'ADD' | 'SET')}
              options={[
                { value: 'SUBTRACT', label: lang === 'ar' ? 'خصم / تقليل (-)' : 'Subtract (-)' },
                { value: 'ADD', label: lang === 'ar' ? 'إضافة (+)' : 'Add (+)' },
                { value: 'SET', label: lang === 'ar' ? 'تحديد الرصيد الجديد (=)' : 'Set Exact Qty (=)' },
              ]}
            />
          </div>
          <Input
            label={
              adjustMode === 'SET'
                ? lang === 'ar'
                  ? 'الرصيد الجديد المطلوب'
                  : 'Target New Quantity'
                : adjustMode === 'SUBTRACT'
                  ? lang === 'ar'
                    ? 'الكمية المراد خصمها'
                    : 'Quantity to Subtract'
                  : lang === 'ar'
                    ? 'الكمية المراد إضافتها'
                    : 'Quantity to Add'
            }
            type="text"
            inputMode="numeric"
            value={deltaInput}
            onChange={(e) => setDeltaInput(e.target.value)}
          />
          {editing && (() => {
            const p = computeAdjustPreview();
            return (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: p.nextQty < 0 ? 'rgba(220, 38, 38, 0.08)' : 'var(--bg-subtle, rgba(148, 163, 184, 0.1))',
                  border: `1px solid ${p.nextQty < 0 ? 'rgba(220, 38, 38, 0.3)' : 'var(--border-subtle)'}`,
                  fontSize: 12.5,
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>{lang === 'ar' ? 'المتوفر الحالي' : 'Current'}: <strong className="tabular-nums">{p.currentQty}</strong></span>
                <span>{lang === 'ar' ? 'بعد التعديل' : 'After'}: <strong className="tabular-nums" style={{ color: p.nextQty < 0 ? 'var(--status-danger)' : 'var(--gold-primary)' }}>{p.nextQty}</strong></span>
              </div>
            );
          })()}
          {editing && bucket === 'AVAILABLE' && computeAdjustPreview().nextQty === 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={resetAvgCostOnZero}
                onChange={(e) => setResetAvgCostOnZero(e.target.checked)}
              />
              <span>
                {lang === 'ar'
                  ? 'تصفير متوسط التكلفة أيضاً عند وصول الرصيد إلى 0'
                  : 'Also reset average cost to 0 when balance reaches 0'}
              </span>
            </label>
          )}
          <Input
            label={lang === 'ar' ? 'السبب' : 'Adjustment Reason'}
            placeholder={lang === 'ar' ? 'تعديل مخزون يدوي' : 'Manual stock adjustment'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setEditing(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary" disabled={adjustSaving}>
              {adjustSaving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : t.common.save}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={!!clearingTarget}
        onClose={() => setClearingTarget(null)}
        title={lang === 'ar' ? 'إزالة كمية مضافة بالخطأ من المخزون' : 'Clear Accidental Stock'}
        maxWidth={450}
      >
        <form onSubmit={handleClearStockSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {clearErr && <div className="field-error">{clearErr}</div>}
          {clearingTarget && (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                {clearingTarget.variant.sku} — {lang === 'ar' ? clearingTarget.variant.product.nameAr : clearingTarget.variant.product.name}
              </div>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(220, 38, 38, 0.08)',
                  border: '1px solid rgba(220, 38, 38, 0.25)',
                  fontSize: 12.5,
                  lineHeight: 1.6,
                }}
              >
                {lang === 'ar'
                  ? `سيتم تصفير رصيد هذا الصنف بالكامل (${clearingTarget.quantity} قطعة بقيمة ${formatMoney(clearingTarget.valuation)}) وتسجيل حركة تسوية مخزنية بدون أي تأثير على الصندوق أو المبيعات أو حسابات الموردين.`
                  : `This will clear the stock balance (${clearingTarget.quantity} units, valuation ${formatMoney(clearingTarget.valuation)}) to 0 with an audited movement, without affecting cashbox, sales, or supplier balances.`}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={clearResetCost}
                  onChange={(e) => setClearResetCost(e.target.checked)}
                />
                <span>
                  {lang === 'ar'
                    ? `تصفير متوسط التكلفة (${formatMoney(clearingTarget.averageCost)} ← 0)`
                    : `Reset average cost (${formatMoney(clearingTarget.averageCost)} → 0)`}
                </span>
              </label>
              <Input
                label={lang === 'ar' ? 'السبب' : 'Reason'}
                value={clearReason}
                onChange={(e) => setClearReason(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <Button type="button" variant="glass" onClick={() => setClearingTarget(null)}>
                  {t.common.cancel}
                </Button>
                <Button type="submit" variant="danger" disabled={clearSaving}>
                  {clearSaving
                    ? lang === 'ar'
                      ? 'جاري الإزالة...'
                      : 'Clearing...'
                    : lang === 'ar'
                      ? 'تأكيد الإزالة من المخزون'
                      : 'Confirm Clear Stock'}
                </Button>
              </div>
            </>
          )}
        </form>
      </Modal>
      <Modal
        open={!!openingTarget}
        onClose={() => setOpeningTarget(null)}
        title={lang === 'ar' ? 'تسجيل رصيد افتتاحي' : 'Record Opening Stock'}
        maxWidth={420}
      >
        <form onSubmit={handleOpeningSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {openingErr && <div className="field-error">{openingErr}</div>}
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>
            {openingTarget
              ? `${openingTarget.variant.sku} — ${lang === 'ar' ? openingTarget.variant.product.nameAr : openingTarget.variant.product.name}`
              : ''}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input
              label={lang === 'ar' ? 'الكمية الافتتاحية' : 'Opening Quantity'}
              type="number"
              min={1}
              value={openingQty}
              onChange={(e) => setOpeningQty(e.target.value)}
            />
            <Input
              label={lang === 'ar' ? 'تكلفة الوحدة' : 'Unit Cost'}
              type="number"
              min={0}
              step="0.01"
              value={openingCost}
              onChange={(e) => setOpeningCost(e.target.value)}
            />
          </div>
          <Input
            label={lang === 'ar' ? 'ملاحظات' : 'Notes'}
            value={openingNotes}
            onChange={(e) => setOpeningNotes(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setOpeningTarget(null)}>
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
