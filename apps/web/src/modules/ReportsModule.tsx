import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  TrendingUp,
  Boxes,
  Truck,
  Users,
  Landmark,
  Download,
  FileSpreadsheet,
  ArrowUpDown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { KpiCard } from '../components/ui/KpiCard';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Select } from '../components/ui/Input';
import { apiRequest, ApiError } from '../services/apiClient';
import {
  formatCodeLabel,
  formatColumnKeyLabel,
  formatCompactDateTime,
  formatStatusLabel,
  formatTierLabel,
} from '../utils/i18nFormatters';
import {
  BiFilterState,
  BiTab,
  CustomerBiItem,
  CustomerBiResponse,
  FilterOptionsResponse,
  FinancialBiResponse,
  InventoryBiItem,
  InventoryBiResponse,
  ProfitabilityResponse,
  PurchasingBiResponse,
  SalesAnalyticsResponse,
  SalesBreakdownItem,
} from './reports/biTypes';
import { BiFilterPanel, BiPaginationBar, GoldBarSeries } from './reports/BiVisuals';
import { localDateToEndIso, localDateToStartIso } from '../utils/dateRange';

const INITIAL_FILTERS: BiFilterState = {
  from: '',
  to: '',
  granularity: 'daily',
  productId: '',
  categoryId: '',
  brandId: '',
  supplierId: '',
  customerId: '',
  paymentMethodCode: '',
  userId: '',
  search: '',
  groupBy: 'product',
  stockStatus: 'ALL',
  purchasingView: 'suppliers',
  page: 1,
  limit: 20,
  sortBy: 'netSales',
  sortDir: 'desc',
};

function buildQueryParams(f: BiFilterState): URLSearchParams {
  const p = new URLSearchParams();
  if (f.from) p.set('from', localDateToStartIso(f.from));
  if (f.to) p.set('to', localDateToEndIso(f.to));
  if (f.granularity) p.set('granularity', f.granularity);
  if (f.productId) p.set('productId', f.productId);
  if (f.categoryId) p.set('categoryId', f.categoryId);
  if (f.brandId) p.set('brandId', f.brandId);
  if (f.supplierId) p.set('supplierId', f.supplierId);
  if (f.customerId) p.set('customerId', f.customerId);
  if (f.paymentMethodCode) p.set('paymentMethodCode', f.paymentMethodCode);
  if (f.userId) p.set('userId', f.userId);
  if (f.search.trim()) p.set('search', f.search.trim());
  if (f.groupBy) p.set('groupBy', f.groupBy);
  if (f.stockStatus) p.set('stockStatus', f.stockStatus);
  if (f.purchasingView) p.set('purchasingView', f.purchasingView);
  p.set('page', String(f.page));
  p.set('limit', String(f.limit));
  if (f.sortBy) p.set('sortBy', f.sortBy);
  if (f.sortDir) p.set('sortDir', f.sortDir);
  return p;
}

export const ReportsModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification } = useApp();
  const { hasPermission } = useAuth();

  const [tab, setTab] = useState<BiTab>('sales');
  const [filters, setFilters] = useState<BiFilterState>(INITIAL_FILTERS);
  const [options, setOptions] = useState<FilterOptionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [salesData, setSalesData] = useState<SalesAnalyticsResponse | null>(null);
  const [profitData, setProfitData] = useState<ProfitabilityResponse | null>(null);
  const [invData, setInvData] = useState<InventoryBiResponse | null>(null);
  const [invView, setInvView] = useState<'balances' | 'movements'>('balances');
  const [invMovements, setInvMovements] = useState<{ items: any[]; meta: { page: number; limit: number; total: number } } | null>(null);
  const [purchData, setPurchData] = useState<PurchasingBiResponse | null>(null);
  const [custData, setCustData] = useState<CustomerBiResponse | null>(null);
  const [finData, setFinData] = useState<FinancialBiResponse | null>(null);
  const [finSubView, setFinSubView] = useState<'monthly' | 'cash' | 'categories' | 'liabilities'>('monthly');

  useEffect(() => {
    apiRequest<FilterOptionsResponse>('/v1/reports/filter-options')
      .then(setOptions)
      .catch(() => {});
  }, []);

  const loadActiveTab = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    const qs = buildQueryParams(filters).toString();
    try {
      if (tab === 'sales') {
        setSalesData(await apiRequest<SalesAnalyticsResponse>(`/v1/reports/sales-analytics?${qs}`));
      } else if (tab === 'profitability') {
        setProfitData(await apiRequest<ProfitabilityResponse>(`/v1/reports/profitability?${qs}`));
      } else if (tab === 'inventory') {
        if (invView === 'balances') {
          setInvData(await apiRequest<InventoryBiResponse>(`/v1/reports/inventory?${qs}`));
        } else {
          setInvMovements(await apiRequest(`/v1/reports/inventory-movements?${qs}`));
        }
      } else if (tab === 'purchasing') {
        setPurchData(await apiRequest<PurchasingBiResponse>(`/v1/reports/purchasing?${qs}`));
      } else if (tab === 'customers') {
        setCustData(await apiRequest<CustomerBiResponse>(`/v1/reports/customers?${qs}`));
      } else {
        setFinData(await apiRequest<FinancialBiResponse>(`/v1/reports/financial?${qs}`));
      }
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Unable to load BI report');
    } finally {
      setLoading(false);
    }
  }, [tab, filters, invView]);

  useEffect(() => {
    loadActiveTab();
  }, [loadActiveTab]);

  const patchFilters = (patch: Partial<BiFilterState>) =>
    setFilters((prev) => ({ ...prev, ...patch }));

  const toggleSort = (colKey: string) => {
    setFilters((prev) => ({
      ...prev,
      sortBy: colKey,
      sortDir: prev.sortBy === colKey && prev.sortDir === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  };

  const resolveExportSection = (): string => {
    if (tab === 'sales') return 'sales-breakdown';
    if (tab === 'profitability') return 'profitability';
    if (tab === 'inventory') return invView === 'movements' ? 'inventory-movements' : 'inventory';
    if (tab === 'purchasing') return 'purchasing';
    if (tab === 'customers') return 'customers';
    if (finSubView === 'cash') return 'cash-movements';
    if (finSubView === 'categories') return 'financial-expenses';
    return 'financial-revenues';
  };

  const handleExportCsv = async () => {
    try {
      const params = buildQueryParams(filters);
      const section = resolveExportSection();
      params.set('section', section);
      const csv = await apiRequest<string>(`/v1/reports/export?${params.toString()}`);
      const blob = new Blob([typeof csv === 'string' ? csv : JSON.stringify(csv)], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tala-${section}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushNotification({
        title: 'Export Failed',
        titleAr: 'فشل التصدير',
        message: err instanceof ApiError ? err.message : 'Unable to export report',
        messageAr: err instanceof ApiError ? err.message : 'تعذر تصدير التقرير',
        type: 'danger',
      });
    }
  };

  const navTabs: { id: BiTab; label: string; labelAr: string; icon: React.ReactNode }[] = [
    { id: 'sales', label: 'Sales BI', labelAr: 'ذكاء المبيعات', icon: <TrendingUp size={15} /> },
    { id: 'profitability', label: 'Profitability', labelAr: 'الربحية والتكلفة', icon: <BarChart3 size={15} /> },
    { id: 'inventory', label: 'Inventory & Aging', labelAr: 'المخزون والركود', icon: <Boxes size={15} /> },
    { id: 'purchasing', label: 'Purchasing & Suppliers', labelAr: 'المشتريات والموردون', icon: <Truck size={15} /> },
    { id: 'customers', label: 'Customers', labelAr: 'تحليل العملاء', icon: <Users size={15} /> },
    { id: 'financial', label: 'Financial & Cash', labelAr: 'المالية والخزينة', icon: <Landmark size={15} /> },
  ];

  const canExport = hasPermission('reports:export') || hasPermission('financial_reports.export');

  const salesBreakdownColumns: Column<SalesBreakdownItem>[] = [
    {
      key: 'label',
      header: lang === 'ar' ? 'البند' : 'Dimension',
      render: (r) => <span className="cell-nowrap" style={{ fontWeight: 600 }}>{lang === 'ar' ? r.labelAr : r.label}</span>,
    },
    {
      key: 'invoicesCount',
      header: lang === 'ar' ? 'الفواتير' : 'Invoices',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{r.invoicesCount}</span>,
    },
    {
      key: 'unitsSold',
      header: lang === 'ar' ? 'المباع' : 'Sold',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{r.unitsSold}</span>,
    },
    {
      key: 'discounts',
      header: lang === 'ar' ? 'الخصومات' : 'Discounts',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.discounts)}</span>,
    },
    {
      key: 'returnsExVat',
      header: lang === 'ar' ? 'المرتجعات' : 'Returns',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.returnsExVat)}</span>,
    },
    {
      key: 'netSales',
      header: lang === 'ar' ? 'صافي المبيعات' : 'Net Sales',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700, color: 'var(--gold-primary)' }}>{formatMoney(r.netSales)}</span>,
    },
    {
      key: 'grossProfit',
      header: lang === 'ar' ? 'مجمل الربح' : 'Gross Profit',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.grossProfit)}</span>,
    },
    {
      key: 'grossMarginPct',
      header: lang === 'ar' ? 'الهامش %' : 'Margin %',
      align: 'center',
      render: (r) => <Badge tone={r.grossMarginPct >= 25 ? 'success' : 'warning'}>{r.grossMarginPct}%</Badge>,
    },
  ];

  const invColumns: Column<InventoryBiItem>[] = [
    {
      key: 'sku',
      header: t.products.sku,
      render: (r) => (
        <div className="cell-nowrap">
          <div className="tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{r.sku}</div>
          <div style={{ fontSize: 12 }}>{lang === 'ar' ? r.productNameAr : r.productName}</div>
        </div>
      ),
    },
    {
      key: 'category',
      header: t.products.category,
      render: (r) => <span className="cell-nowrap">{lang === 'ar' ? r.categoryNameAr : r.categoryName}</span>,
    },
    {
      key: 'quantity',
      header: t.inventory.onHand,
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{r.quantity}</span>,
    },
    {
      key: 'damaged',
      header: lang === 'ar' ? 'تالف / محجوز' : 'Damaged / Q.',
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums">{r.damagedQty} / {r.quarantinedQty}</span>,
    },
    {
      key: 'mwac',
      header: lang === 'ar' ? 'متوسط التكلفة' : 'MWAC',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.averageCost)}</span>,
    },
    {
      key: 'valuation',
      header: lang === 'ar' ? 'القيمة' : 'Valuation',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{formatMoney(r.valuation)}</span>,
    },
    {
      key: 'daysSinceLastSale',
      header: lang === 'ar' ? 'أيام منذ آخر بيع' : 'Days No Sale',
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums">{r.daysSinceLastSale ?? '—'}</span>,
    },
    {
      key: 'velocity',
      header: t.common.status,
      align: 'center',
      render: (r) => (
        <Badge
          tone={
            r.velocityClassification === 'FAST_MOVING'
              ? 'success'
              : r.velocityClassification === 'DEAD_STOCK' || r.velocityClassification === 'OUT_OF_STOCK'
              ? 'danger'
              : 'warning'
          }
        >
          {formatStatusLabel(r.velocityClassification, lang)}
        </Badge>
      ),
    },
  ];

  const customerColumns: Column<CustomerBiItem>[] = [
    {
      key: 'name',
      header: t.customers.tier,
      render: (r) => (
        <div className="cell-nowrap">
          <div style={{ fontWeight: 600 }}>{lang === 'ar' ? r.nameAr : r.name}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            <span className="tabular-nums" dir="ltr" style={{ unicodeBidi: 'isolate' }}>{r.phone}</span> • {formatTierLabel(r.tier, lang)}
          </div>
        </div>
      ),
    },
    {
      key: 'orders',
      header: lang === 'ar' ? 'الطلبات' : 'Orders',
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{r.invoicesCount}</span>,
    },
    {
      key: 'netSpend',
      header: lang === 'ar' ? 'صافي الإنفاق' : 'Net Spend',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700, color: 'var(--gold-primary)' }}>{formatMoney(r.netSpend)}</span>,
    },
    {
      key: 'avgPurchase',
      header: lang === 'ar' ? 'متوسط الفاتورة' : 'Avg Purchase',
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.avgPurchaseValue)}</span>,
    },
    {
      key: 'lifetime',
      header: t.customers.lifetimeSpend,
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.storeLifetimeSpend)} ({r.storeLifetimeOrders})</span>,
    },
    {
      key: 'returning',
      header: lang === 'ar' ? 'متكرر' : 'Returning',
      align: 'center',
      render: (r) => (
        <Badge tone={r.isReturning ? 'success' : 'neutral'}>
          {r.isReturning ? (lang === 'ar' ? 'عميل متكرر' : 'Returning') : (lang === 'ar' ? 'مرة واحدة' : 'Single')}
        </Badge>
      ),
    },
  ];

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.reports.title}
        subtitle={
          lang === 'ar'
            ? 'منظومة ذكاء الأعمال والتحليلات المتقدمة (EGP)'
            : 'Enterprise Business Intelligence & Financial Analytics Engine (EGP)'
        }
        actions={
          canExport && (
            <Button variant="primary" size="sm" icon={<Download size={14} />} onClick={handleExportCsv}>
              <FileSpreadsheet size={14} /> {t.reports.exportCsv}
            </Button>
          )
        }
      />

      {/* Executive BI Navigation Tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {navTabs.map((nt) => (
          <Button
            key={nt.id}
            variant={tab === nt.id ? 'primary' : 'glass'}
            size="sm"
            icon={nt.icon}
            onClick={() => {
              setTab(nt.id);
              patchFilters({ page: 1 });
            }}
          >
            {lang === 'ar' ? nt.labelAr : nt.label}
          </Button>
        ))}
      </div>

      {/* Universal Filter Bar */}
      <BiFilterPanel
        filters={filters}
        options={options}
        onChange={patchFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      {apiError && (
        <div
          className="glass-panel"
          style={{ padding: 14, borderColor: 'var(--status-danger)', color: 'var(--status-danger)', fontSize: 13 }}
        >
          {apiError}
        </div>
      )}

      {/* TAB 1: SALES BI */}
      {tab === 'sales' && (
        <>
          <div className="kpi-grid">
            <KpiCard
              label={lang === 'ar' ? 'صافي المبيعات' : 'Net Sales (Ex-VAT)'}
              value={formatMoney(salesData?.summary.netSales ?? 0)}
              delta={`${lang === 'ar' ? 'إجمالي:' : 'Gross:'} ${formatMoney(salesData?.summary.grossSales ?? 0)}`}
              icon={<TrendingUp size={18} />}
              accent
            />
            <KpiCard
              label={lang === 'ar' ? 'عدد الفواتير ومتوسطها' : 'Invoices & Avg Value'}
              value={String(salesData?.summary.invoicesCount ?? 0)}
              delta={`${lang === 'ar' ? 'المتوسط:' : 'Avg:'} ${formatMoney(salesData?.summary.averageInvoiceValue ?? 0)}`}
              icon={<BarChart3 size={18} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'الخصومات' : 'Discounts'}
              value={formatMoney(salesData?.summary.discounts ?? 0)}
              delta={`${salesData?.summary.discountRatePct ?? 0}% ${lang === 'ar' ? 'من الإجمالي' : 'of gross'}`}
              positive={false}
              icon={<BarChart3 size={18} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'المرتجعات والاستردادات' : 'Returns & Refunds'}
              value={formatMoney(salesData?.summary.refundsTotal ?? 0)}
              delta={`${salesData?.summary.returnsCount ?? 0} ${lang === 'ar' ? 'مرتجع' : 'returns'} (${salesData?.summary.returnRatePct ?? 0}%)`}
              positive={false}
              icon={<BarChart3 size={18} />}
            />
          </div>

          <div className="glass-panel" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
            <Select
              label={lang === 'ar' ? 'الفترة الزمنية' : 'Time Granularity'}
              value={filters.granularity}
              onChange={(e) => patchFilters({ granularity: e.target.value as BiFilterState['granularity'] })}
              options={[
                { value: 'daily', label: lang === 'ar' ? 'يومي' : 'Daily' },
                { value: 'weekly', label: lang === 'ar' ? 'أسبوعي' : 'Weekly' },
                { value: 'monthly', label: lang === 'ar' ? 'شهري' : 'Monthly' },
              ]}
            />
            <Select
              label={lang === 'ar' ? 'التجميع حسب' : 'Breakdown By'}
              value={filters.groupBy}
              onChange={(e) => patchFilters({ groupBy: e.target.value as BiFilterState['groupBy'], page: 1 })}
              options={[
                { value: 'product', label: lang === 'ar' ? 'المنتج' : 'Product' },
                { value: 'category', label: lang === 'ar' ? 'الفئة' : 'Category' },
                { value: 'brand', label: lang === 'ar' ? 'العلامة التجارية' : 'Brand' },
                { value: 'salesperson', label: lang === 'ar' ? 'البائع' : 'Salesperson' },
                { value: 'paymentMethod', label: lang === 'ar' ? 'طريقة الدفع' : 'Payment Method' },
              ]}
            />
            <Button variant="glass" size="sm" icon={<ArrowUpDown size={13} />} onClick={() => toggleSort('netSales')}>
              {lang === 'ar' ? 'ترتيب بصافي المبيعات' : 'Sort Net Sales'}
            </Button>
          </div>

          <div className="two-col-grid">
            <GoldBarSeries
              title={lang === 'ar' ? 'اتجاه المبيعات والمرتجعات' : 'Sales vs Returns Trend'}
              bars={(salesData?.timeSeries ?? []).slice(-12).map((s) => ({
                label: s.period,
                value: s.netSales,
                secondary: s.refundsTotal,
              }))}
              primaryLabel={lang === 'ar' ? 'صافي المبيعات' : 'Net Sales'}
              secondaryLabel={lang === 'ar' ? 'المرتجعات' : 'Refunds'}
            />
            <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="luxury-section-head">
                <div className="luxury-section-title-group">
                  <span className="luxury-section-icon"><BarChart3 size={15} /></span>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                    {lang === 'ar' ? 'تحليل الاستردادات حسب الطريقة والحالة' : 'Refund Method & Disposition Analysis'}
                  </h3>
                </div>
              </div>
              {(salesData?.refundAnalysis.byMethod ?? []).map((rm) => (
                <div key={rm.methodCode} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span>{formatCodeLabel(rm.methodCode, lang)} ({rm.returnsCount})</span>
                  <strong className="tabular-nums">{formatMoney(rm.refundTotal)}</strong>
                </div>
              ))}
              {(salesData?.refundAnalysis.byDisposition ?? []).map((dp) => (
                <div key={dp.disposition} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-muted)' }}>
                  <span>{formatCodeLabel(dp.disposition, lang)} ({dp.quantity})</span>
                  <span className="tabular-nums">{formatMoney(dp.refundAmount)}</span>
                </div>
              ))}
            </div>
          </div>

          <DataTable
            columns={salesBreakdownColumns}
            data={salesData?.breakdown.items ?? []}
            rowKey={(r) => r.key}
            loading={loading}
          />
          <BiPaginationBar
            page={filters.page}
            limit={filters.limit}
            total={salesData?.breakdown.meta.total ?? 0}
            onPageChange={(page) => patchFilters({ page })}
          />
        </>
      )}

      {/* TAB 2: PROFITABILITY BI */}
      {tab === 'profitability' && (
        <>
          <div className="kpi-grid">
            <KpiCard
              label={lang === 'ar' ? 'مجمل الربح' : 'Gross Profit'}
              value={formatMoney(profitData?.statement.grossProfit ?? 0)}
              delta={`${lang === 'ar' ? 'هامش:' : 'Margin:'} ${profitData?.statement.grossMarginPct ?? 0}%`}
              icon={<TrendingUp size={18} />}
              accent
            />
            <KpiCard
              label={lang === 'ar' ? 'التكلفة التاريخية للمبيعات' : 'Historical COGS'}
              value={formatMoney(profitData?.statement.cogs ?? 0)}
              delta={lang === 'ar' ? 'لقطة التكلفة وقت البيع' : 'Sale-time cost snapshot'}
              icon={<BarChart3 size={18} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'المصروفات التشغيلية' : 'Operating Expenses'}
              value={formatMoney(profitData?.statement.operatingExpenses ?? 0)}
              positive={false}
              icon={<Landmark size={18} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'النتيجة التشغيلية (Operating Result)' : 'Operating Result'}
              value={formatMoney(profitData?.statement.operatingResult ?? 0)}
              positive={(profitData?.statement.operatingResult ?? 0) >= 0}
              delta={lang === 'ar' ? 'قبل الضرائب والإهلاك' : 'Excl. tax & depreciation'}
              icon={<Landmark size={18} />}
            />
          </div>

          <div className="two-col-grid">
            <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="luxury-section-head">
                <div className="luxury-section-title-group">
                  <span className="luxury-section-icon"><Landmark size={15} /></span>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                    {lang === 'ar' ? 'قائمة الأداء المالي التشغيلي' : 'Profitability Statement'}
                  </h3>
                </div>
              </div>
              {[
                { l: lang === 'ar' ? 'إجمالي المبيعات' : 'Gross Sales', v: profitData?.statement.grossSales ?? 0 },
                { l: lang === 'ar' ? 'الخصومات' : 'Discounts', v: -(profitData?.statement.discounts ?? 0) },
                { l: lang === 'ar' ? 'مرتجعات المبيعات (بدون ضريبة)' : 'Sales Returns (Ex-VAT)', v: -(profitData?.statement.salesReturns ?? 0) },
                { l: lang === 'ar' ? 'صافي المبيعات' : 'Net Sales', v: profitData?.statement.netSales ?? 0, bold: true },
                { l: lang === 'ar' ? 'تكلفة البضاعة المباعة التاريخية' : 'Historical COGS', v: -(profitData?.statement.cogs ?? 0) },
                { l: lang === 'ar' ? 'مجمل الربح' : 'Gross Profit', v: profitData?.statement.grossProfit ?? 0, bold: true },
                { l: lang === 'ar' ? 'إيرادات تشغيلية أخرى' : 'Other Operating Revenue', v: profitData?.statement.otherOperatingRevenue ?? 0 },
                { l: lang === 'ar' ? 'المصروفات التشغيلية' : 'Operating Expenses', v: -(profitData?.statement.operatingExpenses ?? 0) },
                { l: lang === 'ar' ? 'النتيجة التشغيلية' : 'Operating Result', v: profitData?.statement.operatingResult ?? 0, bold: true },
              ].map((row) => (
                <div
                  key={row.l}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    borderBottom: '1px solid var(--border-subtle)',
                    fontWeight: row.bold ? 700 : 400,
                    color: row.bold ? 'var(--gold-primary)' : 'var(--text-primary)',
                  }}
                >
                  <span>{row.l}</span>
                  <span className="tabular-nums">{formatMoney(row.v)}</span>
                </div>
              ))}
            </div>
            <GoldBarSeries
              title={lang === 'ar' ? 'أعلى الأصناف ربحية' : 'Top Profitable Items'}
              bars={(profitData?.breakdown.items ?? []).slice(0, 8).map((i) => ({
                label: lang === 'ar' ? i.labelAr : i.label,
                value: i.grossProfit,
                secondary: i.cogs,
              }))}
              primaryLabel={lang === 'ar' ? 'مجمل الربح' : 'Gross Profit'}
              secondaryLabel={lang === 'ar' ? 'تكلفة البضاعة المباعة' : 'COGS'}
            />
          </div>

          <DataTable
            columns={salesBreakdownColumns}
            data={profitData?.breakdown.items ?? []}
            rowKey={(r) => r.key}
            loading={loading}
          />
          <BiPaginationBar
            page={filters.page}
            limit={filters.limit}
            total={profitData?.breakdown.meta.total ?? 0}
            onPageChange={(page) => patchFilters({ page })}
          />
        </>
      )}

      {/* TAB 3: INVENTORY & AGING */}
      {tab === 'inventory' && (
        <>
          <div className="kpi-grid">
            <KpiCard
              label={lang === 'ar' ? 'إجمالي تقييم المخزون (MWAC)' : 'MWAC Inventory Valuation'}
              value={formatMoney(invData?.summary.totalValuation ?? 0)}
              delta={`${invData?.summary.totalOnHand ?? 0} ${lang === 'ar' ? 'قطعة' : 'units'}`}
              icon={<Boxes size={18} />}
              accent
            />
            <KpiCard
              label={lang === 'ar' ? 'نواقص ومنتهي' : 'Low / Out of Stock'}
              value={`${invData?.summary.lowStockCount ?? 0} / ${invData?.summary.outOfStockCount ?? 0}`}
              positive={false}
              icon={<Boxes size={18} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'سريع / بطيء / راكد' : 'Fast / Slow / Dead SKUs'}
              value={`${invData?.summary.fastMovingCount ?? 0} / ${invData?.summary.slowMovingCount ?? 0} / ${invData?.summary.deadStockCount ?? 0}`}
              icon={<Boxes size={18} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'تالف ومحجوز' : 'Damaged & Quarantined'}
              value={`${invData?.summary.totalDamaged ?? 0} / ${invData?.summary.totalQuarantined ?? 0}`}
              positive={false}
              icon={<Boxes size={18} />}
            />
          </div>

          <div className="glass-panel" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
            <Button variant={invView === 'balances' ? 'primary' : 'glass'} size="sm" onClick={() => { setInvView('balances'); patchFilters({ page: 1 }); }}>
              {lang === 'ar' ? 'أرصدة وتقييم المخزون' : 'Stock & Valuation'}
            </Button>
            <Button variant={invView === 'movements' ? 'primary' : 'glass'} size="sm" onClick={() => { setInvView('movements'); patchFilters({ page: 1 }); }}>
              {lang === 'ar' ? 'سجل حركات المخزون' : 'Stock Movement History'}
            </Button>
            {invView === 'balances' && (
              <Select
                label={lang === 'ar' ? 'حالة المخزون والحركة' : 'Stock / Velocity Filter'}
                value={filters.stockStatus}
                onChange={(e) => patchFilters({ stockStatus: e.target.value as BiFilterState['stockStatus'], page: 1 })}
                options={[
                  { value: 'ALL', label: lang === 'ar' ? 'الكل' : 'All SKUs' },
                  { value: 'LOW_STOCK', label: lang === 'ar' ? 'مخزون منخفض' : 'Low Stock' },
                  { value: 'OUT_OF_STOCK', label: lang === 'ar' ? 'نفد المخزون' : 'Out of Stock' },
                  { value: 'DAMAGED_QUARANTINED', label: lang === 'ar' ? 'تالف أو محجوز' : 'Damaged / Quarantined' },
                  { value: 'FAST_MOVING', label: lang === 'ar' ? 'سريع الدوران' : 'Fast Moving' },
                  { value: 'SLOW_MOVING', label: lang === 'ar' ? 'بطيء الدوران' : 'Slow Moving' },
                  { value: 'DEAD_STOCK', label: lang === 'ar' ? 'مخزون راكد' : 'Dead Stock' },
                ]}
              />
            )}
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {lang === 'ar'
                ? 'ملاحظة: تقادم المخزون يعتمد على آخر حركة توريد/بيع (MWAC دون طبقات FIFO)'
                : 'Note: Aging reflects last inbound/sale timestamps under MWAC (no FIFO lot layers).'}
            </span>
          </div>

          {invView === 'balances' ? (
            <>
              <DataTable columns={invColumns} data={invData?.items ?? []} rowKey={(r) => r.variantId} loading={loading} />
              <BiPaginationBar
                page={filters.page}
                limit={filters.limit}
                total={invData?.meta.total ?? 0}
                onPageChange={(page) => patchFilters({ page })}
              />
            </>
          ) : (
            <>
              <DataTable
                columns={[
                  { key: 'date', header: t.common.date, render: (r: any) => <span className="cell-nowrap tabular-nums">{formatCompactDateTime(r.createdAt, lang)}</span> },
                  { key: 'sku', header: t.products.sku, render: (r: any) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{r.sku}</span> },
                  { key: 'type', header: lang === 'ar' ? 'النوع' : 'Type', align: 'center', render: (r: any) => <Badge tone="gold">{formatCodeLabel(r.type, lang)}</Badge> },
                  { key: 'delta', header: lang === 'ar' ? 'الكمية' : 'Delta', align: 'end', render: (r: any) => <span className="cell-nowrap tabular-nums">{r.quantityDelta}</span> },
                  { key: 'cost', header: lang === 'ar' ? 'تكلفة الوحدة' : 'Unit Cost', align: 'end', render: (r: any) => <span className="cell-nowrap tabular-nums">{formatMoney(r.unitCost)}</span> },
                  { key: 'bal', header: lang === 'ar' ? 'الرصيد بعد' : 'New Bal', align: 'end', render: (r: any) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{r.newBalance}</span> },
                  { key: 'ref', header: lang === 'ar' ? 'البيان' : 'Ref', render: (r: any) => <span className="cell-nowrap">{r.referenceType ? formatCodeLabel(r.referenceType, lang) : r.notes || '—'}</span> },
                ]}
                data={invMovements?.items ?? []}
                rowKey={(r: any) => r.id}
                loading={loading}
              />
              <BiPaginationBar
                page={filters.page}
                limit={filters.limit}
                total={invMovements?.meta.total ?? 0}
                onPageChange={(page) => patchFilters({ page })}
              />
            </>
          )}
        </>
      )}

      {/* TAB 4: PURCHASING & SUPPLIERS */}
      {tab === 'purchasing' && (
        <>
          <div className="kpi-grid">
            <KpiCard
              label={lang === 'ar' ? 'أوامر الشراء والتنفيذ' : 'POs & Fulfillment'}
              value={String(purchData?.summary.poCount ?? 0)}
              delta={lang === 'ar' ? `تم استلام ${purchData?.summary.fulfillmentRatePct ?? 0}%` : `${purchData?.summary.fulfillmentRatePct ?? 0}% received`}
              icon={<Truck size={18} />}
              accent
            />
            <KpiCard label={lang === 'ar' ? 'إجمالي الفواتير' : 'Invoiced Total'} value={formatMoney(purchData?.summary.totalInvoiced ?? 0)} icon={<BarChart3 size={18} />} />
            <KpiCard label={lang === 'ar' ? 'المدفوع للموردين' : 'Paid to Suppliers'} value={formatMoney(purchData?.summary.totalPaid ?? 0)} icon={<Landmark size={18} />} />
            <KpiCard label={lang === 'ar' ? 'الرصيد المستحق بالفرع' : 'Store Payables'} value={formatMoney(purchData?.summary.storePayableBalance ?? 0)} positive={false} icon={<Landmark size={18} />} />
          </div>

          <div className="glass-panel" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Select
              label={lang === 'ar' ? 'عرض المشتريات' : 'Purchasing View'}
              value={filters.purchasingView}
              onChange={(e) => patchFilters({ purchasingView: e.target.value as BiFilterState['purchasingView'], page: 1 })}
              options={[
                { value: 'suppliers', label: lang === 'ar' ? 'حسب المورد والأرصدة' : 'By Supplier & Balances' },
                { value: 'products', label: lang === 'ar' ? 'حسب المنتج المستلم' : 'By Product Received' },
                { value: 'payments', label: lang === 'ar' ? 'مدفوعات الموردين' : 'Supplier Payments' },
                { value: 'returns', label: lang === 'ar' ? 'مرتجعات المشتريات' : 'Purchase Returns' },
                { value: 'receiving-variance', label: lang === 'ar' ? 'المطلوب مقابل المستلم' : 'Ordered vs Received' },
                { value: 'cost-trends', label: lang === 'ar' ? 'اتجاهات تكلفة الشراء' : 'Purchase Cost Trends' },
              ]}
            />
          </div>

          <DataTable
            columns={
              (purchData?.items?.[0]
                ? Object.keys(purchData.items[0]).map((k) => ({
                    key: k,
                    header: formatColumnKeyLabel(k, lang),
                    render: (r: Record<string, any>) => {
                      const val = r[k];
                      if (typeof val === 'number' && /Total|Balance|Cost|amount|credit|paid|invoiced|returned|ordered/i.test(k)) {
                        return <span className="cell-nowrap tabular-nums">{formatMoney(val)}</span>;
                      }
                      if (/status|method/i.test(k) && typeof val === 'string') {
                        return <span className="cell-nowrap">{formatCodeLabel(val, lang)}</span>;
                      }
                      return <span className="cell-nowrap">{String(val ?? '—')}</span>;
                    },
                  }))
                : [{ key: 'empty', header: lang === 'ar' ? 'البيانات' : 'Records', render: () => '—' }]) as Column<Record<string, any>>[]
            }
            data={purchData?.items ?? []}
            rowKey={(r) => String(r.supplierId || r.variantId || r.id || r.poId || `${r.period}-${r.sku}`)}
            loading={loading}
          />
          <BiPaginationBar
            page={filters.page}
            limit={filters.limit}
            total={purchData?.meta.total ?? 0}
            onPageChange={(page) => patchFilters({ page })}
          />
        </>
      )}

      {/* TAB 5: CUSTOMERS BI */}
      {tab === 'customers' && (
        <>
          <div className="kpi-grid">
            <KpiCard label={lang === 'ar' ? 'العملاء النشطون' : 'Active Customers'} value={String(custData?.summary.activeCustomers ?? 0)} delta={`${custData?.summary.returningCustomers ?? 0} ${lang === 'ar' ? 'عميل متكرر' : 'returning'}`} icon={<Users size={18} />} accent />
            <KpiCard label={lang === 'ar' ? 'صافي مبيعات العملاء' : 'Customer Net Spend'} value={formatMoney(custData?.summary.customerNetRevenue ?? 0)} icon={<TrendingUp size={18} />} />
            <KpiCard label={lang === 'ar' ? 'متوسط الشراء' : 'Avg Purchase Value'} value={formatMoney(custData?.summary.avgPurchaseValue ?? 0)} icon={<BarChart3 size={18} />} />
            <KpiCard
              label={lang === 'ar' ? 'مبيعات العملاء المباشرين' : 'Walk-in Sales'}
              value={formatMoney(custData?.summary.walkInGross ?? 0)}
              delta={lang === 'ar' ? `${custData?.summary.walkInInvoices ?? 0} فاتورة` : `${custData?.summary.walkInInvoices ?? 0} invoices`}
              icon={<Users size={18} />}
            />
          </div>

          <DataTable
            columns={customerColumns}
            data={custData?.items ?? []}
            rowKey={(r) => r.customerId}
            loading={loading}
            onRowClick={(r) => patchFilters({ customerId: r.customerId, page: 1 })}
          />
          <BiPaginationBar
            page={filters.page}
            limit={filters.limit}
            total={custData?.meta.total ?? 0}
            onPageChange={(page) => patchFilters({ page })}
          />

          {custData && custData.purchaseHistory.length > 0 && (
            <div className="glass-panel" style={{ padding: 18 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>
                {lang === 'ar' ? 'سجل مشتريات العميل المحدد' : 'Selected Customer Purchase History'}
              </h3>
              <DataTable
                columns={[
                  { key: 'inv', header: t.dashboard.invoiceNo, render: (h) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{h.invoiceNumber}</span> },
                  { key: 'date', header: t.common.date, render: (h) => <span className="cell-nowrap tabular-nums">{formatCompactDateTime(h.createdAt, lang)}</span> },
                  { key: 'total', header: t.common.total, align: 'end', render: (h) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{formatMoney(h.grandTotal)}</span> },
                  { key: 'status', header: t.common.status, align: 'center', render: (h) => <Badge tone="gold">{formatStatusLabel(h.status, lang)}</Badge> },
                ]}
                data={custData.purchaseHistory}
                rowKey={(h) => h.invoiceId}
              />
            </div>
          )}
        </>
      )}

      {/* TAB 6: FINANCIAL & CASH BI */}
      {tab === 'financial' && (
        <>
          <div className="kpi-grid">
            <KpiCard label={lang === 'ar' ? 'النقدية الفعلية بالخزائن' : 'Physical Cash Balance'} value={formatMoney(finData?.balances.physicalCashBalance ?? 0)} icon={<Landmark size={18} />} accent />
            <KpiCard label={lang === 'ar' ? 'الرصيد البنكي والبطاقات' : 'Bank & Card Balance'} value={formatMoney(finData?.balances.bankBalance ?? 0)} delta={`+${formatMoney(finData?.balances.bankInflows ?? 0)} / -${formatMoney(finData?.balances.bankOutflows ?? 0)}`} icon={<Landmark size={18} />} />
            <KpiCard label={lang === 'ar' ? 'إجمالي فئات المصروفات' : 'Expense Categories'} value={String(finData?.expenseCategories.length ?? 0)} icon={<BarChart3 size={18} />} />
            <KpiCard label={lang === 'ar' ? 'مستحقات الموردين' : 'Store Supplier Liabilities'} value={formatMoney((finData?.supplierLiabilities ?? []).reduce((s, r) => s + r.storeBalance, 0))} positive={false} icon={<Truck size={18} />} />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant={finSubView === 'monthly' ? 'primary' : 'glass'} size="sm" onClick={() => setFinSubView('monthly')}>
              {lang === 'ar' ? 'الملخص الشهري والنقدية اليومية' : 'Monthly Summary & Daily Cash'}
            </Button>
            <Button variant={finSubView === 'categories' ? 'primary' : 'glass'} size="sm" onClick={() => setFinSubView('categories')}>
              {lang === 'ar' ? 'فئات المصروفات والإيرادات' : 'Expense & Revenue Categories'}
            </Button>
            <Button variant={finSubView === 'cash' ? 'primary' : 'glass'} size="sm" onClick={() => setFinSubView('cash')}>
              {lang === 'ar' ? 'سجل حركات الخزينة' : 'Cash Movements Ledger'}
            </Button>
            <Button variant={finSubView === 'liabilities' ? 'primary' : 'glass'} size="sm" onClick={() => setFinSubView('liabilities')}>
              {lang === 'ar' ? 'التزامات الموردين والاستردادات' : 'Liabilities & Refunds'}
            </Button>
          </div>

          {finSubView === 'monthly' && (
            <>
              <GoldBarSeries
                title={lang === 'ar' ? 'الأداء المالي الشهري' : 'Monthly Financial Performance'}
                bars={(finData?.monthlySummary ?? []).slice(0, 12).reverse().map((m) => ({
                  label: m.month,
                  value: m.grossProfit,
                  secondary: m.operatingExpenses,
                }))}
                primaryLabel={lang === 'ar' ? 'مجمل الربح' : 'Gross Profit'}
                secondaryLabel={lang === 'ar' ? 'المصروفات التشغيلية' : 'Operating Expenses'}
              />
              <DataTable
                columns={[
                  { key: 'month', header: lang === 'ar' ? 'الشهر' : 'Month', render: (m) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{m.month}</span> },
                  { key: 'netSales', header: lang === 'ar' ? 'صافي المبيعات' : 'Net Sales', align: 'end', render: (m) => <span className="cell-nowrap tabular-nums">{formatMoney(m.netSales)}</span> },
                  { key: 'cogs', header: lang === 'ar' ? 'تكلفة المبيعات' : 'COGS', align: 'end', render: (m) => <span className="cell-nowrap tabular-nums">{formatMoney(m.cogs)}</span> },
                  { key: 'gp', header: lang === 'ar' ? 'مجمل الربح' : 'Gross Profit', align: 'end', render: (m) => <span className="cell-nowrap tabular-nums">{formatMoney(m.grossProfit)}</span> },
                  { key: 'opEx', header: lang === 'ar' ? 'المصروفات' : 'OpEx', align: 'end', render: (m) => <span className="cell-nowrap tabular-nums">{formatMoney(m.operatingExpenses)}</span> },
                  { key: 'opRes', header: lang === 'ar' ? 'النتيجة التشغيلية' : 'Operating Result', align: 'end', render: (m) => <strong className="cell-nowrap tabular-nums">{formatMoney(m.operatingResult)}</strong> },
                ]}
                data={finData?.monthlySummary ?? []}
                rowKey={(m) => m.month}
                loading={loading}
              />
              <DataTable
                columns={[
                  { key: 'date', header: lang === 'ar' ? 'اليوم' : 'Date', render: (d) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{d.date}</span> },
                  { key: 'open', header: lang === 'ar' ? 'افتتاح' : 'Opening', align: 'end', render: (d) => <span className="cell-nowrap tabular-nums">{formatMoney(d.openingFloats)}</span> },
                  { key: 'sale', header: lang === 'ar' ? 'مبيعات نقدية' : 'Cash Sales', align: 'end', render: (d) => <span className="cell-nowrap tabular-nums">{formatMoney(d.cashSales)}</span> },
                  { key: 'ref', header: lang === 'ar' ? 'مرتجعات نقدية' : 'Cash Refunds', align: 'end', render: (d) => <span className="cell-nowrap tabular-nums">{formatMoney(d.cashRefunds)}</span> },
                  { key: 'out', header: lang === 'ar' ? 'مصروفات نقدية' : 'Cash Out', align: 'end', render: (d) => <span className="cell-nowrap tabular-nums">{formatMoney(d.cashOut)}</span> },
                  { key: 'net', header: lang === 'ar' ? 'صافي الحركة' : 'Net Cash Flow', align: 'end', render: (d) => <strong className="cell-nowrap tabular-nums">{formatMoney(d.netChange)}</strong> },
                ]}
                data={finData?.dailyCashSummary ?? []}
                rowKey={(d) => d.date}
              />
            </>
          )}

          {finSubView === 'categories' && (
            <div className="two-col-grid">
              <DataTable
                columns={[
                  { key: 'cat', header: t.expenses.category, render: (r) => <span className="cell-nowrap" style={{ fontWeight: 500 }}>{lang === 'ar' ? r.nameAr : r.name}</span> },
                  { key: 'cnt', header: '#', align: 'center', render: (r) => <span className="cell-nowrap tabular-nums">{r.expenseCount}</span> },
                  { key: 'tot', header: t.common.total, align: 'end', render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.totalAmount)}</span> },
                  { key: 'paid', header: lang === 'ar' ? 'المدفوع' : 'Paid', align: 'end', render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.paidAmount)}</span> },
                ]}
                data={finData?.expenseCategories ?? []}
                rowKey={(r) => r.categoryId}
              />
              <DataTable
                columns={[
                  { key: 'cat', header: lang === 'ar' ? 'فئة الإيراد' : 'Revenue Category', render: (r) => <span className="cell-nowrap" style={{ fontWeight: 500 }}>{lang === 'ar' ? r.nameAr : r.name}</span> },
                  { key: 'cnt', header: '#', align: 'center', render: (r) => <span className="cell-nowrap tabular-nums">{r.entryCount}</span> },
                  { key: 'net', header: lang === 'ar' ? 'الصافي' : 'Net', align: 'end', render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.netAmount)}</span> },
                  { key: 'gross', header: t.common.total, align: 'end', render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.grossAmount)}</span> },
                ]}
                data={finData?.revenueCategories ?? []}
                rowKey={(r) => `${r.categoryKey}-${r.sourceType}`}
              />
            </div>
          )}

          {finSubView === 'cash' && (
            <>
              <DataTable
                columns={[
                  { key: 'dt', header: t.common.date, render: (r) => <span className="cell-nowrap tabular-nums">{formatCompactDateTime(r.createdAt, lang)}</span> },
                  { key: 'tp', header: lang === 'ar' ? 'الحركة' : 'Type', align: 'center', render: (r) => <Badge tone="gold">{formatCodeLabel(r.type, lang)}</Badge> },
                  { key: 'am', header: t.dashboard.amount, align: 'end', render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{formatMoney(r.amount)}</span> },
                  { key: 'rs', header: lang === 'ar' ? 'البيان' : 'Reason', render: (r) => r.reason || '—' },
                ]}
                data={finData?.cashMovements.items ?? []}
                rowKey={(r) => r.id}
              />
              <BiPaginationBar
                page={filters.page}
                limit={filters.limit}
                total={finData?.cashMovements.meta.total ?? 0}
                onPageChange={(page) => patchFilters({ page })}
              />
            </>
          )}

          {finSubView === 'liabilities' && (
            <div className="two-col-grid">
              <DataTable
                columns={[
                  { key: 'sup', header: t.purchases.supplier, render: (r) => <span className="cell-nowrap" style={{ fontWeight: 500 }}>{lang === 'ar' ? r.nameAr : r.name}</span> },
                  { key: 'inv', header: lang === 'ar' ? 'المفوتر' : 'Invoiced', align: 'end', render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.invoiced)}</span> },
                  { key: 'paid', header: lang === 'ar' ? 'المدفوع' : 'Paid', align: 'end', render: (r) => <span className="cell-nowrap tabular-nums">{formatMoney(r.paid)}</span> },
                  { key: 'bal', header: lang === 'ar' ? 'المتبقي بالفرع' : 'Store Balance', align: 'end', render: (r) => <strong className="cell-nowrap tabular-nums">{formatMoney(r.storeBalance)}</strong> },
                ]}
                data={finData?.supplierLiabilities ?? []}
                rowKey={(r) => r.supplierId}
              />
              <DataTable
                columns={[
                  { key: 'm', header: t.pos.paymentMethod, render: (r) => <span className="cell-nowrap" style={{ fontWeight: 500 }}>{formatCodeLabel(r.methodCode, lang)}</span> },
                  { key: 'c', header: '#', align: 'center', render: (r) => <span className="cell-nowrap tabular-nums">{r.returnsCount}</span> },
                  { key: 't', header: t.common.total, align: 'end', render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{formatMoney(r.refundTotal)}</span> },
                ]}
                data={finData?.refundAnalysis ?? []}
                rowKey={(r) => r.methodCode}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};
