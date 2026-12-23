import React, { useState, useEffect, useCallback } from 'react';
import { TrendingUp, Receipt, Wallet, RotateCcw, Plus, CheckCircle2, Printer, Tags, Pencil } from 'lucide-react';
import { useApp } from '../context/AppContext';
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

interface ApiInvoiceItem {
  id: string;
  variantId: string;
  quantity: number;
  lineTotal: string | number;
  variant: { sku: string; product: { name: string; nameAr: string } };
  returnItems: { quantity: number }[];
}

interface ApiSalesInvoice {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  subtotal: string | number;
  discountTotal: string | number;
  taxTotal: string | number;
  grandTotal: string | number;
  status: 'COMPLETED' | 'PENDING' | 'CANCELLED' | 'RETURNED' | 'PARTIALLY_RETURNED';
  customer: { name: string; nameAr: string; phone?: string | null } | null;
  items: ApiInvoiceItem[];
}

interface SalesReportSummary {
  grossSales: number;
  taxCollected: number;
  netSales: number;
  grossProfit: number;
}

interface ApiRevenueCategory {
  id: string;
  name: string;
  nameAr: string;
}

interface ApiRevenueEntry {
  id: string;
  sourceType: string;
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

  const [tab, setTab] = useState<'pos' | 'manual'>('pos');
  const [invoices, setInvoices] = useState<ApiSalesInvoice[]>([]);
  const [report, setReport] = useState<SalesReportSummary>({
    grossSales: 0,
    taxCollected: 0,
    netSales: 0,
    grossProfit: 0,
  });
  const [manualEntries, setManualEntries] = useState<ApiRevenueEntry[]>([]);
  const [revCategories, setRevCategories] = useState<ApiRevenueCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState(globalSearch);

  useEffect(() => {
    if (globalSearch) {
      setTab('pos');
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

  // Revenue Categories modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catNameEn, setCatNameEn] = useState('');
  const [catNameAr, setCatNameAr] = useState('');
  const [catSubmitting, setCatSubmitting] = useState(false);
  const [catErr, setCatErr] = useState<string | null>(null);

  // Return modal
  const [previewInvoice, setPreviewInvoice] = useState<ApiSalesInvoice | null>(null);
  const [returnTarget, setReturnTarget] = useState<ApiSalesInvoice | null>(null);
  const [returnItemId, setReturnItemId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [disposition, setDisposition] = useState<'RESELLABLE' | 'DAMAGED' | 'QUARANTINED'>('RESELLABLE');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [returnReason, setReturnReason] = useState('');
  const [returnErr, setReturnErr] = useState<string | null>(null);

  const loadSales = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const [invRes, repRes] = await Promise.all([
        apiRequest<{ items: ApiSalesInvoice[] }>(`/v1/invoices${qs}`),
        apiRequest<SalesReportSummary>('/v1/reports/sales'),
      ]);
      setInvoices(invRes.items);
      setReport(repRes);

      if (hasPermission('revenue.view')) {
        const [revRes, catRes] = await Promise.all([
          apiRequest<{ items: ApiRevenueEntry[] }>('/v1/revenues?limit=50'),
          apiRequest<ApiRevenueCategory[]>('/v1/revenue-categories'),
        ]);
        setManualEntries(revRes.items);
        setRevCategories(catRes);
        if (!revCategoryId && catRes[0]) setRevCategoryId(catRes[0].id);
      }
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Failed to load revenues');
    } finally {
      setLoading(false);
    }
  }, [search, hasPermission, revCategoryId]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const resetCatForm = () => {
    setEditingCatId(null);
    setCatNameEn('');
    setCatNameAr('');
    setCatErr(null);
  };

  const openCatModal = () => {
    resetCatForm();
    setCatModalOpen(true);
  };

  const handleEditCategory = (cat: ApiRevenueCategory) => {
    setEditingCatId(cat.id);
    setCatNameEn(cat.name);
    setCatNameAr(cat.nameAr);
    setCatErr(null);
  };

  const handleCatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatErr(null);
    const trimmedEn = catNameEn.trim();
    const trimmedAr = catNameAr.trim();
    if (!trimmedEn || !trimmedAr) {
      setCatErr(
        lang === 'ar'
          ? 'يرجى إدخال اسم التصنيف بالإنجليزية والعربية'
          : 'Please enter both English and Arabic category names'
      );
      return;
    }

    setCatSubmitting(true);
    try {
      if (editingCatId) {
        const updated = await apiRequest<ApiRevenueCategory>(`/v1/revenue-categories/${editingCatId}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: trimmedEn, nameAr: trimmedAr }),
        });
        setRevCategories((prev) =>
          prev
            .map((c) => (c.id === updated.id ? updated : c))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
        pushNotification({
          title: 'Category Updated',
          titleAr: 'تم تحديث التصنيف',
          message: `Income category "${updated.name}" updated.`,
          messageAr: `تم تحديث تصنيف الإيراد "${updated.nameAr}".`,
          type: 'success',
        });
      } else {
        const created = await apiRequest<ApiRevenueCategory>('/v1/revenue-categories', {
          method: 'POST',
          body: JSON.stringify({ name: trimmedEn, nameAr: trimmedAr }),
        });
        setRevCategories((prev) =>
          [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
        );
        setRevCategoryId(created.id);
        pushNotification({
          title: 'Category Created',
          titleAr: 'تم إنشاء التصنيف',
          message: `Income category "${created.name}" created.`,
          messageAr: `تم إنشاء تصنيف الإيراد "${created.nameAr}".`,
          type: 'success',
        });
      }
      resetCatForm();
      await loadSales();
    } catch (err) {
      setCatErr(
        err instanceof ApiError
          ? err.message
          : lang === 'ar'
          ? 'فشل حفظ تصنيف الإيراد'
          : 'Failed to save income category'
      );
    } finally {
      setCatSubmitting(false);
    }
  };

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
    if (!returnTarget || !returnItemId) return;
    setReturnErr(null);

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
              salesInvoiceItemId: returnItemId,
              quantity: Number(returnQty) || 1,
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
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>
          {formatMoney(Number(r.grandTotal))}
        </span>
      ),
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
      render: (r) => (
        <div className="table-actions">
          <Button
            variant="glass"
            size="sm"
            icon={<Printer size={13} />}
            onClick={() => setPreviewInvoice(r)}
          >
            {lang === 'ar' ? 'عرض / طباعة' : 'View / Print'}
          </Button>
          {(r.status === 'COMPLETED' || r.status === 'PARTIALLY_RETURNED') &&
          hasPermission('sales_returns:create') ? (
            <Button
              variant="danger"
              size="sm"
              icon={<RotateCcw size={13} />}
              onClick={() => {
                setReturnTarget(r);
                setReturnItemId(r.items[0]?.id ?? '');
                setReturnQty('1');
                setReturnErr(null);
              }}
            >
              {lang === 'ar' ? 'مرتجع' : 'Return'}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const manualColumns: Column<ApiRevenueEntry>[] = [
    {
      key: 'ref',
      header: lang === 'ar' ? 'المرجع' : 'Reference',
      render: (r) => (
        <div className="cell-nowrap">
          <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
            {r.referenceNumber || r.id.slice(0, 8)}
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
      header: lang === 'ar' ? 'القناة' : 'Channel',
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
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>
          {formatMoney(Number(r.grossAmount))}
        </span>
      ),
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
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="glass" icon={<Tags size={16} />} onClick={openCatModal}>
                {lang === 'ar' ? 'تصنيفات الإيرادات' : 'Income Categories'}
              </Button>
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setManualOpen(true)}>
                {lang === 'ar' ? 'تسجيل إيراد آخر' : 'Record Other Revenue'}
              </Button>
            </div>
          )
        }
      />

      <div className="kpi-grid kpi-grid-3">
        <KpiCard
          label={t.revenue.grossSales}
          value={formatMoney(report.grossSales)}
          subtitle={lang === 'ar' ? `${invoices.length} فاتورة مبيعات` : `${invoices.length} POS invoices`}
          icon={<TrendingUp size={18} />}
          accent
        />
        <KpiCard
          label={t.revenue.vatCollected}
          value={formatMoney(report.taxCollected)}
          subtitle={lang === 'ar' ? 'إجمالي الضرائب المحصلة' : 'Store tax & fiscal ledger'}
          icon={<Receipt size={18} />}
        />
        <KpiCard
          label={t.revenue.netRevenue}
          value={formatMoney(report.netSales)}
          subtitle={`${lang === 'ar' ? 'مجمل الربح:' : 'Gross Profit:'} ${formatMoney(report.grossProfit)}`}
          icon={<Wallet size={18} />}
        />
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button variant={tab === 'pos' ? 'primary' : 'glass'} size="sm" onClick={() => setTab('pos')}>
          {lang === 'ar' ? 'فواتير المبيعات (POS)' : 'POS Invoices & Returns'}
        </Button>
        {hasPermission('revenue.view') && (
          <Button variant={tab === 'manual' ? 'primary' : 'glass'} size="sm" onClick={() => setTab('manual')}>
            {lang === 'ar' ? 'سجل الإيرادات والقيود الأخرى' : 'Revenue Ledger & Manual Entries'}
          </Button>
        )}
      </div>

      {tab === 'pos' && (
        <SearchFilterBar
          search={search}
          onSearchChange={setSearch}
          placeholder={
            lang === 'ar'
              ? 'ابحث برقم الفاتورة، اسم العميل، أو رقم الجوال...'
              : 'Search invoice #, client name, or mobile...'
          }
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
          onResetFilters={() => setSearch('')}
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
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
            <div style={{ flex: 1 }}>
              <Select
                label={lang === 'ar' ? 'تصنيف الإيراد' : 'Revenue Category'}
                value={revCategoryId}
                onChange={(e) => setRevCategoryId(e.target.value)}
                options={revCategories.map((c) => ({ value: c.id, label: lang === 'ar' ? c.nameAr : c.name }))}
              />
            </div>
            {hasPermission('revenue.create') && (
              <Button
                type="button"
                variant="glass"
                size="sm"
                icon={<Plus size={14} />}
                onClick={openCatModal}
                style={{ marginBottom: 2 }}
              >
                {lang === 'ar' ? 'تصنيف' : 'Category'}
              </Button>
            )}
          </div>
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

      <Modal
        open={catModalOpen}
        onClose={() => {
          setCatModalOpen(false);
          resetCatForm();
        }}
        title={lang === 'ar' ? 'إدارة تصنيفات الإيرادات الأخرى' : 'Manage Other Income Categories'}
        maxWidth={540}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form onSubmit={handleCatSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {catErr && <div className="field-error">{catErr}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Input
                label={lang === 'ar' ? 'الاسم بالإنجليزية' : 'English Name'}
                value={catNameEn}
                onChange={(e) => setCatNameEn(e.target.value)}
                placeholder="e.g. Consulting Fee"
                required
              />
              <Input
                label={lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}
                value={catNameAr}
                onChange={(e) => setCatNameAr(e.target.value)}
                placeholder="مثال: رسوم استشارات"
                required
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              {editingCatId && (
                <Button type="button" variant="glass" size="sm" onClick={resetCatForm}>
                  {t.common.cancel}
                </Button>
              )}
              <Button type="submit" variant="primary" size="sm" disabled={catSubmitting}>
                {editingCatId
                  ? lang === 'ar'
                    ? 'حفظ التعديل'
                    : 'Save Changes'
                  : lang === 'ar'
                  ? 'إضافة تصنيف'
                  : 'Add Category'}
              </Button>
            </div>
          </form>

          <div
            style={{
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              maxHeight: 280,
              overflowY: 'auto',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              {lang === 'ar'
                ? `التصنيفات الحالية (${revCategories.length})`
                : `Existing Categories (${revCategories.length})`}
            </div>
            {revCategories.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 0' }}>
                {lang === 'ar' ? 'لا توجد تصنيفات بعد' : 'No categories yet'}
              </div>
            ) : (
              revCategories.map((cat) => (
                <div
                  key={cat.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--bg-subtle, rgba(255,255,255,0.04))',
                    border:
                      editingCatId === cat.id
                        ? '1px solid var(--accent-primary)'
                        : '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{cat.name}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{cat.nameAr}</span>
                  </div>
                  <Button
                    type="button"
                    variant="glass"
                    size="sm"
                    icon={<Pencil size={13} />}
                    onClick={() => handleEditCategory(cat)}
                  >
                    {lang === 'ar' ? 'تعديل' : 'Edit'}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {previewInvoice && (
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
          total={Number(previewInvoice.grandTotal)}
        />
      )}

      <Modal
        open={!!returnTarget}
        onClose={() => setReturnTarget(null)}
        title={lang === 'ar' ? 'تسجيل مرتجع مبيعات' : 'Process Sales Return'}
        maxWidth={460}
      >
        <form onSubmit={handleReturnSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {returnErr && <div className="field-error">{returnErr}</div>}
          <div style={{ fontWeight: 600 }}>{returnTarget?.invoiceNumber}</div>
          {returnTarget && (
            <Select
              label={t.products.name}
              value={returnItemId}
              onChange={(e) => setReturnItemId(e.target.value)}
              options={(returnTarget.items ?? []).map((item) => {
                const returned = (item.returnItems ?? []).reduce((s, r) => s + r.quantity, 0);
                const rem = item.quantity - returned;
                const sku = item.variant?.sku ?? '';
                const prodName = lang === 'ar' ? (item.variant?.product?.nameAr ?? item.variant?.product?.name ?? '') : (item.variant?.product?.name ?? '');
                return {
                  value: item.id,
                  label: `${sku} — ${prodName} (${lang === 'ar' ? `متبقي ${rem}` : `${rem} left`})`,
                };
              })}
            />
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label={t.pos.qty} type="number" min={1} value={returnQty} onChange={(e) => setReturnQty(e.target.value)} />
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
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setReturnTarget(null)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary">{t.common.confirm}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
