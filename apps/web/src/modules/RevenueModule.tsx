import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { TrendingUp, Receipt, Wallet, RotateCcw, Plus, CheckCircle2, Printer } from 'lucide-react';
import { useApp, roundMoney } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { KpiCard } from '../components/ui/KpiCard';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { InvoicePreviewModal } from '../components/pos/InvoicePreviewModal';
import { Input, Select } from '../components/ui/Input';
import { apiRequest, ApiError } from '../services/apiClient';
import {
  formatCodeLabel,
  formatCompactDateTime,
  formatStatusLabel,
} from '../utils/i18nFormatters';
import {
  localDateInputValue,
  localDaysAgoInputValue,
  localMonthStartInputValue,
  localDateToStartIso,
  localDateToEndIso,
} from '../utils/dateRange';

type InvoiceStatusFilter = 'ALL' | 'COMPLETED' | 'PARTIALLY_RETURNED' | 'RETURNED';
type RevenuePeriodPreset = 'all' | 'today' | '7d' | 'month';

interface ApiInvoiceItem {
  id: string;
  variantId: string;
  quantity: number;
  lineTotal: string | number;
  variant: { sku: string; product: { name: string; nameAr: string } };
  returnItems?: { quantity: number }[];
}

interface ApiInvoiceReturn {
  id: string;
  returnNumber?: string;
  refundTotal: string | number;
  items?: {
    salesInvoiceItemId: string;
    quantity: number;
    refundAmount?: string | number;
  }[];
}

interface ApiSalesInvoice {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  subtotal: string | number;
  discountTotal: string | number;
  taxTotal: string | number;
  grandTotal: string | number;
  returnedTotal?: string | number;
  netGrandTotal?: string | number;
  status: 'COMPLETED' | 'PENDING' | 'CANCELLED' | 'RETURNED' | 'PARTIALLY_RETURNED';
  customer: { name: string; nameAr: string; phone?: string | null } | null;
  items: ApiInvoiceItem[];
  returns?: ApiInvoiceReturn[];
}

interface RevenueSummary {
  invoicesCount: number;
  returnsCount: number;
  grossSales: number;
  discounts: number;
  returnsTotal: number;
  returnsExVat: number;
  returnTax: number;
  returnRatePct: number;
  netSales: number;
  taxCollected: number;
  cogs: number;
  grossProfit: number;
  otherOperatingRevenue: number;
  otherOperatingRevenueCount: number;
  totalNetRevenue: number;
}

const EMPTY_SUMMARY: RevenueSummary = {
  invoicesCount: 0,
  returnsCount: 0,
  grossSales: 0,
  discounts: 0,
  returnsTotal: 0,
  returnsExVat: 0,
  returnTax: 0,
  returnRatePct: 0,
  netSales: 0,
  taxCollected: 0,
  cogs: 0,
  grossProfit: 0,
  otherOperatingRevenue: 0,
  otherOperatingRevenueCount: 0,
  totalNetRevenue: 0,
};

function normalizeRevenueSummary(raw: Partial<RevenueSummary> | null | undefined): RevenueSummary {
  if (!raw) return EMPTY_SUMMARY;
  const grossSales = roundMoney(Number(raw.grossSales ?? 0));
  const discounts = roundMoney(Number(raw.discounts ?? 0));
  const returnsTotal = roundMoney(Number(raw.returnsTotal ?? 0));
  const returnsExVat = roundMoney(Number(raw.returnsExVat ?? 0));
  const returnTax =
    raw.returnTax !== undefined && raw.returnTax !== null
      ? roundMoney(Number(raw.returnTax))
      : Math.max(0, roundMoney(returnsTotal - returnsExVat));
  const returnRatePct =
    raw.returnRatePct !== undefined && raw.returnRatePct !== null
      ? roundMoney(Number(raw.returnRatePct))
      : grossSales > 0
      ? roundMoney((returnsExVat / grossSales) * 100)
      : 0;
  const netSales = roundMoney(Number(raw.netSales ?? grossSales - discounts - returnsExVat));
  const taxCollected = roundMoney(Number(raw.taxCollected ?? 0));
  const cogs = roundMoney(Number(raw.cogs ?? 0));
  const grossProfit = roundMoney(Number(raw.grossProfit ?? netSales - cogs));
  const otherOperatingRevenue = roundMoney(Number(raw.otherOperatingRevenue ?? 0));
  const totalNetRevenue =
    raw.totalNetRevenue !== undefined && raw.totalNetRevenue !== null
      ? roundMoney(Number(raw.totalNetRevenue))
      : roundMoney(netSales + otherOperatingRevenue);

  return {
    invoicesCount: Number(raw.invoicesCount ?? 0),
    returnsCount: Number(raw.returnsCount ?? 0),
    grossSales,
    discounts,
    returnsTotal,
    returnsExVat,
    returnTax,
    returnRatePct,
    netSales,
    taxCollected,
    cogs,
    grossProfit,
    otherOperatingRevenue,
    otherOperatingRevenueCount: Number(raw.otherOperatingRevenueCount ?? 0),
    totalNetRevenue,
  };
}

function getInvoiceReturnTotals(inv: ApiSalesInvoice): {
  grandTotal: number;
  returnedTotal: number;
  netGrandTotal: number;
} {
  const grandTotal = roundMoney(Number(inv.grandTotal ?? 0));
  const fallbackReturned = roundMoney(
    (inv.returns ?? []).reduce((sum, ret) => sum + Number(ret.refundTotal ?? 0), 0)
  );
  const returnedTotal =
    inv.returnedTotal !== undefined && inv.returnedTotal !== null
      ? roundMoney(Number(inv.returnedTotal))
      : fallbackReturned;
  const netGrandTotal =
    inv.netGrandTotal !== undefined && inv.netGrandTotal !== null
      ? roundMoney(Number(inv.netGrandTotal))
      : Math.max(0, roundMoney(grandTotal - returnedTotal));
  return { grandTotal, returnedTotal, netGrandTotal };
}

function getItemReturnedQty(inv: ApiSalesInvoice, item: ApiInvoiceItem): number {
  if (Array.isArray(item.returnItems)) {
    return item.returnItems.reduce((sum, ri) => sum + Number(ri.quantity ?? 0), 0);
  }
  return (inv.returns ?? []).reduce((sum, ret) => {
    const matched = (ret.items ?? []).filter((ri) => ri.salesInvoiceItemId === item.id);
    return sum + matched.reduce((s, ri) => s + Number(ri.quantity ?? 0), 0);
  }, 0);
}

interface ApiRevenueCategory {
  id: string;
  name: string;
  nameAr: string;
}

interface ApiRevenueEntry {
  id: string;
  sourceType: string;
  sourceId?: string | null;
  referenceNumber: string | null;
  payerName: string | null;
  netAmount: string | number;
  taxAmount: string | number;
  grossAmount: string | number;
  channel: 'CASH' | 'BANK' | null;
  paymentMethodCode: string | null;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REVERSED';
  recognizedAt: string;
  category: ApiRevenueCategory | null;
}

export const RevenueModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification, globalSearch, setGlobalSearch } = useApp();
  const { hasPermission } = useAuth();
  const canViewRevenue = hasPermission('revenue.view');
  const canViewReports = hasPermission('reports:view');

  const [tab, setTab] = useState<'pos' | 'manual'>('pos');
  const [invoices, setInvoices] = useState<ApiSalesInvoice[]>([]);
  const [summary, setSummary] = useState<RevenueSummary>(EMPTY_SUMMARY);
  const [manualEntries, setManualEntries] = useState<ApiRevenueEntry[]>([]);
  const [revCategories, setRevCategories] = useState<ApiRevenueCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>('ALL');
  const [periodPreset, setPeriodPreset] = useState<RevenuePeriodPreset>('all');

  useEffect(() => {
    if (globalSearch) {
      setTab('pos');
      setStatusFilter('ALL');
      setSearch(globalSearch);
      setGlobalSearch('');
    }
  }, [globalSearch, setGlobalSearch]);

  // Manual Revenue modal
  const [manualOpen, setManualOpen] = useState(false);
  const [revCategoryId, setRevCategoryId] = useState('');
  const [payerName, setPayerName] = useState('');
  const [netAmount, setNetAmount] = useState('');
  const [taxAmount, setTaxAmount] = useState('0');
  const [revChannel, setRevChannel] = useState<'CASH' | 'BANK'>('BANK');
  const [revMethod, setRevMethod] = useState('BANK_TRANSFER');
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [revNotes, setRevNotes] = useState('');
  const [manualErr, setManualErr] = useState<string | null>(null);

  // Return modal
  const [previewInvoice, setPreviewInvoice] = useState<ApiSalesInvoice | null>(null);
  const [returnTarget, setReturnTarget] = useState<ApiSalesInvoice | null>(null);
  const [returnItemId, setReturnItemId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [disposition, setDisposition] = useState<'RESELLABLE' | 'DAMAGED' | 'QUARANTINED'>('RESELLABLE');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [returnReason, setReturnReason] = useState('');
  const [returnErr, setReturnErr] = useState<string | null>(null);

  const returnableItems = useMemo(() => {
    if (!returnTarget) return [];
    return returnTarget.items
      .map((item) => {
        const returned = getItemReturnedQty(returnTarget, item);
        const rem = Math.max(0, item.quantity - returned);
        return { item, returned, rem };
      })
      .filter((entry) => entry.rem > 0);
  }, [returnTarget]);

  const selectedReturnable = useMemo(
    () => returnableItems.find((entry) => entry.item.id === returnItemId) ?? returnableItems[0] ?? null,
    [returnableItems, returnItemId]
  );

  const maxReturnQty = selectedReturnable?.rem ?? 1;

  const loadSales = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const dateRange = (() => {
        if (periodPreset === 'all') return { fromIso: '', toIso: '' };
        const today = localDateInputValue();
        const fromYmd =
          periodPreset === 'today'
            ? today
            : periodPreset === '7d'
            ? localDaysAgoInputValue(6)
            : localMonthStartInputValue();
        return {
          fromIso: localDateToStartIso(fromYmd),
          toIso: localDateToEndIso(today),
        };
      })();

      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (dateRange.fromIso) params.set('from', dateRange.fromIso);
      if (dateRange.toIso) params.set('to', dateRange.toIso);
      const qs = params.toString() ? `?${params.toString()}` : '';

      const dateParams = new URLSearchParams();
      if (dateRange.fromIso) dateParams.set('from', dateRange.fromIso);
      if (dateRange.toIso) dateParams.set('to', dateRange.toIso);
      const dateQs = dateParams.toString() ? `?${dateParams.toString()}` : '';

      const fetchSummary = async (): Promise<RevenueSummary> => {
        if (canViewRevenue) {
          try {
            const sumRes = await apiRequest<Partial<RevenueSummary>>(`/v1/revenues/summary${dateQs}`);
            return normalizeRevenueSummary(sumRes);
          } catch (err) {
            if (
              !(err instanceof ApiError && (err.status === 403 || err.status === 404)) ||
              !canViewReports
            ) {
              throw err;
            }
          }
        }
        if (canViewReports) {
          const repRes = await apiRequest<Partial<RevenueSummary>>(`/v1/reports/sales${dateQs}`);
          return normalizeRevenueSummary(repRes);
        }
        return EMPTY_SUMMARY;
      };

      const [invRes, sumRes] = await Promise.all([
        apiRequest<{ items: ApiSalesInvoice[] }>(`/v1/invoices${qs}`),
        fetchSummary(),
      ]);
      setInvoices(invRes.items);
      setSummary(sumRes);

      if (canViewRevenue) {
        const revParams = new URLSearchParams({ limit: '50' });
        if (dateRange.fromIso) revParams.set('from', dateRange.fromIso);
        if (dateRange.toIso) revParams.set('to', dateRange.toIso);
        const [revRes, catRes] = await Promise.all([
          apiRequest<{ items: ApiRevenueEntry[] }>(`/v1/revenues?${revParams.toString()}`),
          apiRequest<ApiRevenueCategory[]>('/v1/revenue-categories'),
        ]);
        setManualEntries(revRes.items);
        setRevCategories(catRes);
        setRevCategoryId((prev) => prev || catRes[0]?.id || '');
      }
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Failed to load revenues');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, periodPreset, canViewRevenue, canViewReports]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualErr(null);
    const netNum = Number(netAmount);
    const taxNum = Number(taxAmount) || 0;
    if (!revCategoryId || Number.isNaN(netNum) || netNum <= 0) {
      setManualErr(lang === 'ar' ? 'أدخل الفئة والمبلغ الصافي بشكل صحيح' : 'Select a category and valid net amount');
      return;
    }

    try {
      await apiRequest('/v1/revenues', {
        method: 'POST',
        body: JSON.stringify({
          revenueCategoryId: revCategoryId,
          payerName: payerName.trim() || undefined,
          netAmount: netNum,
          taxAmount: taxNum,
          channel: revChannel,
          paymentMethodCode: revMethod,
          requiresApproval,
          notes: revNotes.trim() || undefined,
        }),
      });
      setManualOpen(false);
      setPayerName('');
      setNetAmount('');
      setTaxAmount('0');
      setRevNotes('');
      pushNotification({
        title: 'Revenue Recorded',
        titleAr: 'تم تسجيل الإيراد',
        message: `Manual revenue of ${formatMoney(netNum + taxNum)} recorded.`,
        messageAr: `تم تسجيل إيراد بمبلغ ${formatMoney(netNum + taxNum)}.`,
        type: 'success',
      });
      await loadSales();
    } catch (err) {
      setManualErr(err instanceof ApiError ? err.message : 'Failed to create manual revenue');
    }
  };

  const handleRevAction = async (id: string, action: 'approve' | 'reverse') => {
    try {
      await apiRequest(`/v1/revenues/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(action === 'reverse' ? { reason: 'Controlled revenue reversal' } : {}),
      });
      await loadSales();
    } catch (err) {
      pushNotification({
        title: 'Revenue Action Failed',
        titleAr: 'فشل الإجراء',
        message: err instanceof ApiError ? err.message : 'Action rejected',
        messageAr: err instanceof ApiError ? err.message : 'تعذر تنفيذ الإجراء',
        type: 'danger',
      });
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget || !selectedReturnable) return;
    setReturnErr(null);

    const qtyNum = Number(returnQty);
    if (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > selectedReturnable.rem) {
      setReturnErr(t.revenue.invalidReturnQty);
      return;
    }

    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `ret-${Date.now()}`;

      await apiRequest('/v1/sales-returns', {
        method: 'POST',
        body: JSON.stringify({
          salesInvoiceId: returnTarget.id,
          idempotencyKey,
          refundMethodCode: refundMethod,
          reason: returnReason || undefined,
          items: [
            {
              salesInvoiceItemId: selectedReturnable.item.id,
              quantity: qtyNum,
              disposition,
            },
          ],
        }),
      });
      setReturnTarget(null);
      setReturnReason('');
      pushNotification({
        title: 'Sales Return Processed',
        titleAr: 'تم تسجيل مرتجع المبيعات',
        message: `Return recorded for ${returnTarget.invoiceNumber}`,
        messageAr: `تم تسجيل المرتجع للفاتورة ${returnTarget.invoiceNumber}`,
        type: 'warning',
      });
      await loadSales();
    } catch (err) {
      setReturnErr(err instanceof ApiError ? err.message : 'Return failed');
    }
  };

  const columns: Column<ApiSalesInvoice>[] = [
    {
      key: 'invoiceNo',
      header: t.dashboard.invoiceNo,
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
          {r.invoiceNumber}
        </span>
      ),
    },
    {
      key: 'date',
      header: t.common.date,
      render: (r) => (
        <span
          className="cell-nowrap tabular-nums"
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          style={{ color: 'var(--text-secondary)', fontSize: 13 }}
        >
          {formatCompactDateTime(r.createdAt, lang)}
        </span>
      ),
    },
    {
      key: 'client',
      header: t.dashboard.client,
      render: (r) =>
        r.customer ? (
          <div className="cell-nowrap" style={{ lineHeight: 1.35 }}>
            <div style={{ fontWeight: 500 }}>{lang === 'ar' ? r.customer.nameAr : r.customer.name}</div>
            {r.customer.phone && (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                <span className="tabular-nums" dir="ltr" style={{ unicodeBidi: 'isolate' }}>
                  {r.customer.phone}
                </span>
              </div>
            )}
          </div>
        ) : (
          <span className="cell-nowrap" style={{ fontWeight: 500 }}>
            {t.pos.walkIn}
          </span>
        ),
    },
    {
      key: 'subtotal',
      header: t.common.subtotal,
      align: 'end',
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          {formatMoney(Number(r.subtotal))}
        </span>
      ),
    },
    {
      key: 'vat',
      header: t.common.tax,
      align: 'end',
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ color: 'var(--text-muted)' }}>
          {formatMoney(Number(r.taxTotal))}
        </span>
      ),
    },
    {
      key: 'total',
      header: t.common.total,
      align: 'end',
      render: (r) => {
        const { grandTotal, returnedTotal, netGrandTotal } = getInvoiceReturnTotals(r);
        if (returnedTotal <= 0) {
          return (
            <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>
              {formatMoney(grandTotal)}
            </span>
          );
        }
        return (
          <div className="cell-nowrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, lineHeight: 1.25 }}>
            <span
              className="tabular-nums"
              style={{ fontSize: 11.5, color: 'var(--text-muted)', textDecoration: 'line-through' }}
            >
              {formatMoney(grandTotal)}
            </span>
            <span
              className="tabular-nums"
              style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--status-danger)' }}
            >
              {t.revenue.returnedLabel}: -{formatMoney(returnedTotal)}
            </span>
            <span className="tabular-nums" style={{ fontWeight: 700 }}>
              {t.revenue.netAfterReturn}: {formatMoney(netGrandTotal)}
            </span>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: t.common.status,
      align: 'center',
      render: (r) => (
        <Badge
          tone={
            r.status === 'COMPLETED'
              ? 'success'
              : r.status === 'PARTIALLY_RETURNED'
              ? 'warning'
              : 'danger'
          }
        >
          {formatStatusLabel(r.status, lang)}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) => {
        const firstReturnable = r.items.find((it) => it.quantity - getItemReturnedQty(r, it) > 0);
        return (
          <div className="table-actions">
            <Button
              variant="glass"
              size="sm"
              icon={<Printer size={13} />}
              onClick={() => setPreviewInvoice(r)}
            >
              {t.revenue.viewPrint}
            </Button>
            {(r.status === 'COMPLETED' || r.status === 'PARTIALLY_RETURNED') &&
            hasPermission('sales_returns:create') &&
            firstReturnable ? (
              <Button
                variant="danger"
                size="sm"
                icon={<RotateCcw size={13} />}
                onClick={() => {
                  setReturnTarget(r);
                  setReturnItemId(firstReturnable.id);
                  setReturnQty('1');
                  setReturnErr(null);
                }}
              >
                {t.revenue.processReturn}
              </Button>
            ) : null}
          </div>
        );
      },
    },
  ];

  const manualColumns: Column<ApiRevenueEntry>[] = [
    {
      key: 'ref',
      header: lang === 'ar' ? 'المرجع' : 'Reference',
      render: (r) => (
        <div className="cell-nowrap">
          <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
            {r.referenceNumber || (r.sourceId ? r.sourceId.slice(0, 8) : r.id.slice(0, 8))}
          </span>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {formatCodeLabel(r.sourceType, lang)}
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: lang === 'ar' ? 'التصنيف' : 'Category',
      render: (r) => (
        <span className="cell-nowrap" style={{ fontWeight: 500 }}>
          {r.category ? (lang === 'ar' ? r.category.nameAr : r.category.name) : formatCodeLabel(r.sourceType, lang)}
        </span>
      ),
    },
    {
      key: 'payer',
      header: lang === 'ar' ? 'الجهة / العميل' : 'Payer',
      render: (r) => <span className="cell-nowrap">{r.payerName || '—'}</span>,
    },
    {
      key: 'channel',
      header: t.revenue.channel,
      align: 'center',
      render: (r) => (
        <Badge tone={r.channel === 'CASH' ? 'warning' : 'neutral'}>
          {formatCodeLabel(r.channel || r.paymentMethodCode || 'POS', lang)}
        </Badge>
      ),
    },
    {
      key: 'gross',
      header: t.common.total,
      align: 'end',
      render: (r) => {
        const amt = Number(r.grossAmount);
        const isContra =
          amt < 0 ||
          r.sourceType === 'SALES_RETURN' ||
          r.sourceType === 'MANUAL_REVENUE_REVERSAL';
        return (
          <span
            className="cell-nowrap tabular-nums"
            style={{
              fontWeight: 700,
              color: isContra ? 'var(--status-danger)' : undefined,
            }}
          >
            {isContra ? `-${formatMoney(Math.abs(amt))}` : formatMoney(amt)}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: t.common.status,
      align: 'center',
      render: (r) => (
        <Badge
          tone={
            r.status === 'APPROVED'
              ? 'success'
              : r.status === 'PENDING_APPROVAL'
              ? 'warning'
              : 'danger'
          }
        >
          {formatStatusLabel(r.status, lang)}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) => {
        const isPos = r.sourceType === 'SALES_INVOICE' || r.sourceType === 'SALES_RETURN' || r.sourceType === 'MANUAL_REVENUE_REVERSAL';
        if (isPos) return null;
        return (
          <div className="table-actions">
            {r.status === 'PENDING_APPROVAL' && hasPermission('revenue.approve') && (
              <Button variant="primary" size="sm" icon={<CheckCircle2 size={13} />} onClick={() => handleRevAction(r.id, 'approve')}>
                {lang === 'ar' ? 'اعتماد' : 'Approve'}
              </Button>
            )}
            {r.status === 'APPROVED' && Number(r.grossAmount) > 0 && hasPermission('revenue.approve') && (
              <Button variant="danger" size="sm" icon={<RotateCcw size={13} />} onClick={() => handleRevAction(r.id, 'reverse')}>
                {lang === 'ar' ? 'عكس القيد' : 'Reverse'}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.revenue.title}
        subtitle={t.revenue.subtitle}
        actions={
          hasPermission('revenue.create') && (
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setManualOpen(true)}>
              {t.revenue.recordOther}
            </Button>
          )
        }
      />

      <div className="glass-panel" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
          {lang === 'ar' ? 'الفترة:' : 'Period:'}
        </span>
        {(
          [
            { id: 'all', label: lang === 'ar' ? 'الكل (الإجمالي)' : 'All Time' },
            { id: 'today', label: lang === 'ar' ? 'اليوم' : 'Today' },
            { id: '7d', label: lang === 'ar' ? '٧ أيام' : '7 Days' },
            { id: 'month', label: lang === 'ar' ? 'هذا الشهر' : 'This Month' },
          ] as const
        ).map((p) => (
          <Button
            key={p.id}
            type="button"
            size="sm"
            variant={periodPreset === p.id ? 'primary' : 'glass'}
            onClick={() => setPeriodPreset(p.id)}
          >
            {p.label}
          </Button>
        ))}
      </div>

      <div className="kpi-grid">
        <KpiCard
          label={t.revenue.netSales}
          value={formatMoney(summary.netSales)}
          subtitle={`${t.revenue.grossProfit}: ${formatMoney(summary.grossProfit)}`}
          icon={<TrendingUp size={18} />}
          accent
        />
        <KpiCard
          label={t.revenue.grossSales}
          value={formatMoney(summary.grossSales)}
          subtitle={
            summary.discounts > 0
              ? `${summary.invoicesCount} ${t.revenue.invoicesCount} • ${t.revenue.discounts}: ${formatMoney(summary.discounts)}`
              : `${summary.invoicesCount} ${t.revenue.invoicesCount}`
          }
          icon={<Receipt size={18} />}
        />
        <KpiCard
          label={t.revenue.salesReturns}
          value={formatMoney(summary.returnsExVat)}
          subtitle={
            summary.returnTax > 0
              ? `${summary.returnsCount} ${t.revenue.returnsOps} (${summary.returnRatePct}%) • ${t.revenue.refundsInclTax}: ${formatMoney(summary.returnsTotal)}`
              : `${summary.returnsCount} ${t.revenue.returnsOps} (${summary.returnRatePct}%)`
          }
          positive={false}
          icon={<RotateCcw size={18} />}
        />
        <KpiCard
          label={t.revenue.totalNetRevenue}
          value={formatMoney(summary.totalNetRevenue)}
          subtitle={
            summary.taxCollected > 0
              ? `${t.revenue.otherRevenue}: ${formatMoney(summary.otherOperatingRevenue)} • ${t.revenue.netTax}: ${formatMoney(summary.taxCollected)}`
              : `${t.revenue.otherRevenue}: ${formatMoney(summary.otherOperatingRevenue)}`
          }
          icon={<Wallet size={18} />}
        />
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button variant={tab === 'pos' ? 'primary' : 'glass'} size="sm" onClick={() => setTab('pos')}>
          {t.revenue.posTab}
        </Button>
        {canViewRevenue && (
          <Button variant={tab === 'manual' ? 'primary' : 'glass'} size="sm" onClick={() => setTab('manual')}>
            {t.revenue.manualTab}
          </Button>
        )}
      </div>

      {tab === 'pos' && (
        <SearchFilterBar
          search={search}
          onSearchChange={setSearch}
          placeholder={t.revenue.searchPlaceholder}
          pills={[
            { id: 'ALL', label: t.revenue.statusAll },
            { id: 'COMPLETED', label: t.revenue.statusCompleted },
            { id: 'PARTIALLY_RETURNED', label: t.revenue.statusPartiallyReturned },
            { id: 'RETURNED', label: t.revenue.statusReturned },
          ]}
          activePill={statusFilter}
          onPillChange={(id) => setStatusFilter(id as InvoiceStatusFilter)}
        />
      )}

      {apiError && (
        <div
          className="glass-panel"
          style={{ padding: 14, borderColor: 'var(--status-danger)', color: 'var(--status-danger)', fontSize: 13 }}
        >
          {apiError}
        </div>
      )}

      {tab === 'pos' ? (
        <DataTable
          columns={columns}
          data={invoices}
          rowKey={(r) => r.id}
          loading={loading}
          onResetFilters={() => {
            setSearch('');
            setStatusFilter('ALL');
          }}
        />
      ) : (
        <DataTable
          columns={manualColumns}
          data={manualEntries}
          rowKey={(r) => r.id}
          loading={loading}
        />
      )}

      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title={lang === 'ar' ? 'تسجيل إيراد تشغيلي يدوي' : 'Record Manual / Other Operating Revenue'}
        maxWidth={480}
      >
        <form onSubmit={handleManualSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {manualErr && <div className="field-error">{manualErr}</div>}
          <Select
            label={lang === 'ar' ? 'تصنيف الإيراد' : 'Revenue Category'}
            value={revCategoryId}
            onChange={(e) => setRevCategoryId(e.target.value)}
            options={revCategories.map((c) => ({ value: c.id, label: lang === 'ar' ? c.nameAr : c.name }))}
          />
          <Input
            label={lang === 'ar' ? 'العميل / الجهة الدافعة' : 'Payer / Client'}
            value={payerName}
            onChange={(e) => setPayerName(e.target.value)}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input
              label={lang === 'ar' ? 'المبلغ الصافي (ج.م)' : 'Net Amount (EGP)'}
              type="number"
              step="0.01"
              value={netAmount}
              onChange={(e) => setNetAmount(e.target.value)}
              required
            />
            <Input
              label={lang === 'ar' ? 'الضريبة (ج.م)' : 'Tax Amount (EGP)'}
              type="number"
              step="0.01"
              value={taxAmount}
              onChange={(e) => setTaxAmount(e.target.value)}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Select
              label={lang === 'ar' ? 'القناة المالية' : 'Channel'}
              value={revChannel}
              onChange={(e) => {
                const ch = e.target.value as 'CASH' | 'BANK';
                setRevChannel(ch);
                setRevMethod(ch === 'CASH' ? 'CASH' : 'BANK_TRANSFER');
              }}
              options={[
                { value: 'BANK', label: lang === 'ar' ? 'بنك / تحويل / بطاقة' : 'Bank / Card / Transfer' },
                { value: 'CASH', label: lang === 'ar' ? 'خزينة نقدية' : 'Cash Drawer' },
              ]}
            />
            <Input
              label={lang === 'ar' ? 'طريقة التحصيل' : 'Payment Method'}
              value={revMethod}
              onChange={(e) => setRevMethod(e.target.value)}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={requiresApproval}
              onChange={(e) => setRequiresApproval(e.target.checked)}
            />
            {lang === 'ar' ? 'إرسال للاعتماد المالي أولاً' : 'Require approval before posting collection'}
          </label>
          <Input label={lang === 'ar' ? 'ملاحظات' : 'Notes'} value={revNotes} onChange={(e) => setRevNotes(e.target.value)} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setManualOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary">{t.common.confirm}</Button>
          </div>
        </form>
      </Modal>

      {previewInvoice && (() => {
        const previewTotals = getInvoiceReturnTotals(previewInvoice);
        return (
          <InvoicePreviewModal
            open={true}
            onClose={() => setPreviewInvoice(null)}
            invoiceNo={previewInvoice.invoiceNumber}
            date={previewInvoice.createdAt}
            clientName={
              previewInvoice.customer
                ? lang === 'ar'
                  ? previewInvoice.customer.nameAr
                  : previewInvoice.customer.name
                : t.pos.walkIn
            }
            clientPhone={previewInvoice.customer?.phone ?? undefined}
            lines={previewInvoice.items.map((it) => {
              const lineTotal = Number(it.lineTotal);
              return {
                sku: it.variant.sku,
                name: it.variant.product.name,
                nameAr: it.variant.product.nameAr,
                qty: it.quantity,
                unitPrice: it.quantity > 0 ? lineTotal / it.quantity : lineTotal,
                lineTotal,
              };
            })}
            subtotal={Number(previewInvoice.subtotal)}
            discount={Number(previewInvoice.discountTotal)}
            vat={Number(previewInvoice.taxTotal)}
            total={previewTotals.grandTotal}
            returnedTotal={previewTotals.returnedTotal}
            netGrandTotal={previewTotals.netGrandTotal}
          />
        );
      })()}

      <Modal
        open={!!returnTarget}
        onClose={() => setReturnTarget(null)}
        title={lang === 'ar' ? 'تسجيل مرتجع مبيعات' : 'Process Sales Return'}
        maxWidth={460}
      >
        <form onSubmit={handleReturnSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {returnErr && <div className="field-error">{returnErr}</div>}
          <div style={{ fontWeight: 600 }}>{returnTarget?.invoiceNumber}</div>
          {returnTarget && returnableItems.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {t.revenue.allItemsReturned}
            </div>
          ) : (
            <>
              {returnTarget && (
                <Select
                  label={t.products.name}
                  value={selectedReturnable?.item.id ?? ''}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setReturnItemId(nextId);
                    const nextEntry = returnableItems.find((entry) => entry.item.id === nextId);
                    if (nextEntry) {
                      const currentQty = Number(returnQty) || 1;
                      setReturnQty(String(Math.min(Math.max(1, currentQty), nextEntry.rem)));
                    }
                    setReturnErr(null);
                  }}
                  options={returnableItems.map(({ item, rem }) => ({
                    value: item.id,
                    label: `${item.variant.sku} — ${lang === 'ar' ? item.variant.product.nameAr : item.variant.product.name} (${lang === 'ar' ? `متبقي ${rem}` : `${rem} left`})`,
                  }))}
                />
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Input
                  label={t.pos.qty}
                  type="number"
                  min={1}
                  max={maxReturnQty}
                  step={1}
                  value={returnQty}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setReturnQty('');
                      return;
                    }
                    const parsed = Number(raw);
                    if (Number.isNaN(parsed)) return;
                    const clamped = Math.min(Math.max(1, Math.floor(parsed)), maxReturnQty);
                    setReturnQty(String(clamped));
                    setReturnErr(null);
                  }}
                />
                <Select
                  label={lang === 'ar' ? 'حالة المرتجع' : 'Disposition'}
                  value={disposition}
                  onChange={(e) => setDisposition(e.target.value as 'RESELLABLE' | 'DAMAGED' | 'QUARANTINED')}
                  options={[
                    { value: 'RESELLABLE', label: lang === 'ar' ? 'صالح لإعادة البيع (يرد للمخزون)' : 'Resellable (Restore Stock)' },
                    { value: 'DAMAGED', label: lang === 'ar' ? 'تالف' : 'Damaged' },
                    { value: 'QUARANTINED', label: lang === 'ar' ? 'محجوز للفحص' : 'Quarantined' },
                  ]}
                />
              </div>
              <Select
                label={lang === 'ar' ? 'طريقة الاسترداد' : 'Refund Method'}
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                options={[
                  { value: 'CASH', label: lang === 'ar' ? 'نقدي' : 'Cash' },
                  { value: 'CARD', label: lang === 'ar' ? 'بطاقة / مدى' : 'Card' },
                ]}
              />
              <Input label={lang === 'ar' ? 'سبب المرتجع' : 'Reason'} value={returnReason} onChange={(e) => setReturnReason(e.target.value)} />
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setReturnTarget(null)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary" disabled={returnableItems.length === 0}>
              {t.common.confirm}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
