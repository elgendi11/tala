import React, { useState, useEffect, useCallback } from 'react';
import {
  DollarSign,
  TrendingUp,
  Receipt,
  Percent,
  Landmark,
  Banknote,
  Boxes,
  Truck,
  ShoppingBag,
  Sparkles,
  RefreshCw,
  Building2,
  MapPin,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { ModuleId } from '../i18n/translations';
import { PageHeader } from '../components/ui/PageHeader';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { EmptyState, TableSkeleton } from '../components/ui/Feedback';
import { apiRequest, ApiError } from '../services/apiClient';
import { GoldBarSeries } from './reports/BiVisuals';
import { ActionCenterPanel, ExecKpiCard } from './dashboard/DashboardComponents';
import { DashboardControlCenterResponse } from './dashboard/dashboardTypes';
import { formatStatusLabel } from '../utils/i18nFormatters';
import {
  localDateInputValue,
  localDaysAgoInputValue,
  localMonthStartInputValue,
  localDateToStartIso,
  localDateToEndIso,
} from '../utils/dateRange';
import {
  DeviceLocationInfo,
  getCachedDeviceLocation,
  subscribeDeviceLocation,
  syncDeviceLocation,
  syncDeviceLocationDetailed,
} from '../utils/deviceLocation';

type CompareMode = 'previous_period' | 'previous_week' | 'none';
type Granularity = 'daily' | 'weekly' | 'monthly';

function isoToday(): string {
  return localDateInputValue();
}

function isoDaysAgo(days: number): string {
  return localDaysAgoInputValue(days);
}

export const DashboardModule: React.FC = () => {
  const { t, lang, formatMoney, setActiveModule, setGlobalSearch, pushNotification } = useApp();
  const { hasPermission } = useAuth();

  const [from, setFrom] = useState<string>(isoToday);
  const [to, setTo] = useState<string>(isoToday);
  const [compareMode, setCompareMode] = useState<CompareMode>('previous_period');
  const [trendGranularity, setTrendGranularity] = useState<Granularity>('daily');

  const [data, setData] = useState<DashboardControlCenterResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [deviceLoc, setDeviceLoc] = useState<DeviceLocationInfo | null>(() =>
    getCachedDeviceLocation()
  );
  const [syncingLoc, setSyncingLoc] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeDeviceLocation((loc) => {
      if (active) setDeviceLoc(loc);
    });
    syncDeviceLocation(false).then((loc) => {
      if (active && loc) setDeviceLoc(loc);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSyncLocation = async () => {
    if (syncingLoc) return;
    setSyncingLoc(true);
    try {
      const result = await syncDeviceLocationDetailed(true);
      if (result.location) {
        setDeviceLoc(result.location);
        const sourceSuffixEn = result.location.source === 'gps' ? ' (GPS)' : ' (Network)';
        const sourceSuffixAr = result.location.source === 'gps' ? ' (GPS)' : ' (الشبكة)';
        pushNotification({
          title: 'Location Synced',
          titleAr: 'تمت مزامنة الموقع',
          message: `${result.location.labelEn}${sourceSuffixEn}`,
          messageAr: `تم تحديد الموقع: ${result.location.labelAr}${sourceSuffixAr}`,
          type: 'success',
        });
      } else {
        pushNotification({
          title: 'Location Unavailable',
          titleAr: 'تعذر تحديد الموقع',
          message: result.error || 'Unable to sync device location right now.',
          messageAr: result.errorAr || 'تعذر مزامنة موقع الجهاز حالياً.',
          type: 'warning',
        });
      }
    } finally {
      setSyncingLoc(false);
    }
  };

  const loadControlCenter = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const qs = new URLSearchParams({
        from: localDateToStartIso(from),
        to: localDateToEndIso(to),
        compareMode,
        trendGranularity,
      }).toString();
      const res = await apiRequest<DashboardControlCenterResponse>(
        `/v1/dashboard/control-center?${qs}`
      );
      setData(res);
    } catch (err) {
      setApiError(
        err instanceof ApiError ? err.message : 'Unable to load executive control center'
      );
    } finally {
      setLoading(false);
    }
  }, [from, to, compareMode, trendGranularity]);

  useEffect(() => {
    loadControlCenter();
  }, [loadControlCenter]);

  const navigateToModule = (target: ModuleId, filterTerm?: string) => {
    if (filterTerm) setGlobalSearch(filterTerm);
    setActiveModule(target);
  };

  const applyPreset = (preset: 'today' | '7d' | 'month') => {
    const today = isoToday();
    if (preset === 'today') {
      setFrom(today);
      setTo(today);
    } else if (preset === '7d') {
      setFrom(isoDaysAgo(6));
      setTo(today);
    } else {
      setFrom(localMonthStartInputValue());
      setTo(today);
    }
  };

  const vis = data?.visibility;
  const kpis = data?.kpis;
  const salesPerf = data?.salesPerformance;
  const invIntel = data?.inventoryIntelligence;
  const finPos = data?.financialPosition;

  const totalCatSales = Math.max(
    1,
    (salesPerf?.byCategory ?? []).reduce((s, c) => s + Math.max(0, c.netSales), 0)
  );

  const txColumns: Column<NonNullable<DashboardControlCenterResponse['salesPerformance']>['recentInvoices'][number]>[] = [
    {
      key: 'invoiceNumber',
      header: t.dashboard.invoiceNo,
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
          {r.invoiceNumber}
        </span>
      ),
    },
    {
      key: 'client',
      header: t.dashboard.client,
      render: (r) => (
        <span className="cell-nowrap" style={{ fontWeight: 500 }}>
          {r.customer ? (lang === 'ar' ? r.customer.nameAr : r.customer.name) : t.pos.walkIn}
        </span>
      ),
    },
    {
      key: 'total',
      header: t.dashboard.amount,
      align: 'end',
      render: (r) => {
        const returned = Number(r.returnedTotal ?? 0);
        const net = r.netGrandTotal !== undefined ? Number(r.netGrandTotal) : r.grandTotal;
        if (returned <= 0) {
          return (
            <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>
              {formatMoney(r.grandTotal)}
            </span>
          );
        }
        return (
          <div className="cell-nowrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
            <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)', textDecoration: 'line-through' }}>
              {formatMoney(r.grandTotal)}
            </span>
            <span className="tabular-nums" style={{ fontWeight: 700 }}>
              {formatMoney(net)}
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
        <Badge tone={r.status === 'COMPLETED' ? 'success' : r.status === 'PARTIALLY_RETURNED' ? 'warning' : 'danger'}>
          {formatStatusLabel(r.status, lang)}
        </Badge>
      ),
    },
  ];

  const todayStr = isoToday();
  const isTodaySelected = from === todayStr && to === todayStr;
  const is7dSelected = from === isoDaysAgo(6) && to === todayStr;
  const monthStartStr = localMonthStartInputValue();
  const isMonthSelected = from === monthStartStr && to === todayStr;

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.dashboard.title}
        subtitle={
          lang === 'ar'
            ? 'مركز التحكم التنفيذي — المؤشرات اللحظية والتنبيهات التشغيلية'
            : 'Executive Control Center — Real-time performance, treasury separation & operations queue'
        }
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {data?.store && (
              <button
                type="button"
                onClick={handleSyncLocation}
                title={
                  lang === 'ar'
                    ? 'اضغط لمزامنة موقع الجهاز الحالي'
                    : 'Click to sync current device location'
                }
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                }}
              >
                <Badge tone="gold" dot={false}>
                  {deviceLoc ? <MapPin size={12} /> : <Building2 size={12} />}
                  <span>
                    {syncingLoc
                      ? lang === 'ar'
                        ? 'جاري مزامنة الموقع...'
                        : 'Syncing location...'
                      : deviceLoc
                      ? `${data.store.code} • ${
                          lang === 'ar' ? deviceLoc.labelAr : deviceLoc.labelEn
                        }`
                      : `${data.store.code} • ${
                          lang === 'ar'
                            ? data.store.address || data.store.nameAr
                            : data.store.address || data.store.name
                        }`}
                  </span>
                </Badge>
              </button>
            )}
            <Button
              variant="glass"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={loadControlCenter}
              disabled={loading}
            >
              {lang === 'ar' ? 'تحديث' : 'Refresh'}
            </Button>
            {hasPermission('pos:view') && (
              <Button
                variant="primary"
                size="sm"
                icon={<Sparkles size={14} />}
                onClick={() => navigateToModule('pos')}
              >
                {t.nav.pos}
              </Button>
            )}
          </div>
        }
      />

      {/* Executive Control Filter Strip */}
      <div className="exec-command-bar">
        <div className="exec-cmd-presets-group">
          <span className="exec-cmd-label">
            {lang === 'ar' ? 'نطاق سريع' : 'Quick Range'}
          </span>
          <div className="exec-preset-track" role="group" aria-label={lang === 'ar' ? 'نطاق سريع' : 'Quick Range'}>
            <button
              type="button"
              className={`exec-preset-pill${isTodaySelected ? ' is-active' : ''}`}
              onClick={() => applyPreset('today')}
            >
              {lang === 'ar' ? 'اليوم' : 'Today'}
            </button>
            <button
              type="button"
              className={`exec-preset-pill${is7dSelected ? ' is-active' : ''}`}
              onClick={() => applyPreset('7d')}
            >
              {lang === 'ar' ? '٧ أيام' : '7 Days'}
            </button>
            <button
              type="button"
              className={`exec-preset-pill${isMonthSelected ? ' is-active' : ''}`}
              onClick={() => applyPreset('month')}
            >
              {lang === 'ar' ? 'هذا الشهر' : 'MTD'}
            </button>
          </div>
        </div>

        <div className="exec-cmd-divider" aria-hidden="true" />

        <div className="exec-cmd-fields">
          <Input
            label={lang === 'ar' ? 'من تاريخ' : 'From'}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <Input
            label={lang === 'ar' ? 'إلى تاريخ' : 'To'}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <Select
            label={lang === 'ar' ? 'فترة المقارنة' : 'Comparison'}
            value={compareMode}
            onChange={(e) => setCompareMode(e.target.value as CompareMode)}
            options={[
              { value: 'previous_period', label: lang === 'ar' ? 'الفترة السابقة المكافئة' : 'Previous Equivalent Period' },
              { value: 'previous_week', label: lang === 'ar' ? 'نفس الفترة الأسبوع الماضي' : 'Previous Week' },
              { value: 'none', label: lang === 'ar' ? 'بدون مقارنة' : 'No Comparison' },
            ]}
          />
          <Select
            label={lang === 'ar' ? 'نطاق الرسم البياني' : 'Trend Interval'}
            value={trendGranularity}
            onChange={(e) => setTrendGranularity(e.target.value as Granularity)}
            options={[
              { value: 'daily', label: lang === 'ar' ? 'يومي' : 'Daily' },
              { value: 'weekly', label: lang === 'ar' ? 'أسبوعي' : 'Weekly' },
              { value: 'monthly', label: lang === 'ar' ? 'شهري' : 'Monthly' },
            ]}
          />
        </div>
      </div>

      {apiError && (
        <div
          className="glass-panel"
          style={{
            padding: 14,
            borderColor: 'var(--status-danger)',
            color: 'var(--status-danger)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            fontSize: 13,
          }}
        >
          <span>{apiError}</span>
          <Button variant="glass" size="sm" onClick={loadControlCenter}>
            {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
          </Button>
        </div>
      )}

      {loading && !data ? (
        <div className="glass-panel">
          <TableSkeleton rows={4} cols={5} />
        </div>
      ) : (
        <>
          {/* SECTION 2: EXECUTIVE KPI HIERARCHY (10 Core KPIs, role-filtered) */}
          <div className="exec-kpi-grid">
            {vis?.sales && kpis?.grossSales && (
              <ExecKpiCard
                label={lang === 'ar' ? 'إجمالي المبيعات' : 'Gross Sales'}
                value={formatMoney(kpis.grossSales.value)}
                comparison={kpis.grossSales}
                subtitle={
                  salesPerf
                    ? `${lang === 'ar' ? 'الخصومات:' : 'Discounts:'} ${formatMoney(salesPerf.discounts ?? 0)}${(salesPerf.discountRatePct ?? 0) > 0 ? ` (${salesPerf.discountRatePct}%)` : ''}`
                    : undefined
                }
                icon={<DollarSign size={16} />}
              />
            )}
            {vis?.sales && kpis?.netSales && (
              <ExecKpiCard
                label={lang === 'ar' ? 'صافي المبيعات (بعد الخصم والمرتجع)' : 'Net Sales'}
                value={formatMoney(kpis.netSales.value)}
                comparison={kpis.netSales}
                icon={<TrendingUp size={16} />}
                accent
              />
            )}
            {vis?.profitability && kpis?.grossProfit && (
              <ExecKpiCard
                label={lang === 'ar' ? 'مجمل الربح' : 'Gross Profit'}
                value={formatMoney(kpis.grossProfit.value)}
                comparison={kpis.grossProfit}
                icon={<Percent size={16} />}
              />
            )}
            {kpis?.operatingExpenses && (
              <ExecKpiCard
                label={lang === 'ar' ? 'المصروفات التشغيلية' : 'Operating Expenses'}
                value={formatMoney(kpis.operatingExpenses.value)}
                comparison={kpis.operatingExpenses}
                invertDeltaColor
                icon={<Receipt size={16} />}
              />
            )}
            {vis?.profitability && kpis?.operatingResult && (
              <ExecKpiCard
                label={lang === 'ar' ? 'صافي ربح التشغيل' : 'Operating Profit'}
                value={formatMoney(kpis.operatingResult.value)}
                comparison={kpis.operatingResult}
                subtitle={lang === 'ar' ? 'بعد خصم المصروفات التشغيلية' : 'Net after operating expenses'}
                icon={<Landmark size={16} />}
                accent
              />
            )}
          </div>

          <div className="exec-kpi-grid">
            {vis?.finance && kpis?.physicalCashBalance !== null && kpis?.physicalCashBalance !== undefined && (
              <ExecKpiCard
                label={lang === 'ar' ? 'النقدية الفعلية (الصندوق)' : 'Physical Cash Balance'}
                value={formatMoney(kpis.physicalCashBalance)}
                subtitle={lang === 'ar' ? 'الخزائن النقدية فقط' : 'Cash drawer ledger only'}
                icon={<Banknote size={16} />}
                accent
              />
            )}
            {vis?.finance && kpis?.bankBalance !== null && kpis?.bankBalance !== undefined && (
              <ExecKpiCard
                label={lang === 'ar' ? 'الرصيد البنكي والبطاقات' : 'Bank & Card Balance'}
                value={formatMoney(kpis.bankBalance)}
                subtitle={lang === 'ar' ? 'منفصل عن النقدية الفعلية' : 'Separated from physical cash'}
                icon={<Landmark size={16} />}
              />
            )}
            {vis?.inventory && kpis?.inventoryValuation !== null && kpis?.inventoryValuation !== undefined && (
              <ExecKpiCard
                label={lang === 'ar' ? 'تقييم المخزون الحالي' : 'Inventory Valuation'}
                value={formatMoney(kpis.inventoryValuation)}
                subtitle={lang === 'ar' ? 'متوسط التكلفة المرجح' : 'MWAC'}
                icon={<Boxes size={16} />}
              />
            )}
            {kpis?.outstandingSupplierLiabilities !== null && kpis?.outstandingSupplierLiabilities !== undefined && (
              <ExecKpiCard
                label={lang === 'ar' ? 'التزامات الموردين القائمة' : 'Supplier Liabilities'}
                value={formatMoney(kpis.outstandingSupplierLiabilities)}
                subtitle={lang === 'ar' ? 'رصيد الفرع المستحق' : 'Store unpaid payables'}
                tone={kpis.outstandingSupplierLiabilities !== 0 ? 'danger' : 'default'}
                icon={<Truck size={16} />}
              />
            )}
            {vis?.sales && kpis?.invoicesCount && (
              <ExecKpiCard
                label={lang === 'ar' ? 'عدد فواتير المبيعات' : 'Sales Invoices'}
                value={String(kpis.invoicesCount.value)}
                subtitle={
                  salesPerf
                    ? `${lang === 'ar' ? 'متوسط:' : 'Avg:'} ${formatMoney(salesPerf.averageInvoiceValue.value)}`
                    : undefined
                }
                icon={<ShoppingBag size={16} />}
              />
            )}
          </div>

          {/* SECTION 6: ACTION CENTER */}
          <ActionCenterPanel alerts={data?.actionCenter ?? []} onNavigate={navigateToModule} />

          {/* SECTION 3: SALES PERFORMANCE */}
          {vis?.sales && salesPerf && (
            <div className="two-col-grid">
              <GoldBarSeries
                title={
                  lang === 'ar'
                    ? `اتجاه المبيعات (${trendGranularity === 'daily' ? 'يومي' : trendGranularity === 'weekly' ? 'أسبوعي' : 'شهري'})`
                    : `Sales Performance Trend (${trendGranularity})`
                }
                bars={salesPerf.trend.map((s) => ({
                  label: s.period,
                  value: s.netSales,
                  secondary: s.refundsTotal,
                }))}
                primaryLabel={lang === 'ar' ? 'صافي المبيعات' : 'Net Sales'}
                secondaryLabel={lang === 'ar' ? 'المرتجعات' : 'Returns'}
              />

              <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="luxury-section-head">
                  <div className="luxury-section-title-group">
                    <span className="luxury-section-icon">
                      <TrendingUp size={15} />
                    </span>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                      {lang === 'ar' ? 'المبيعات حسب الفئة ومؤشرات المرتجع' : 'Sales by Category & Return Rate'}
                    </h3>
                  </div>
                  <Badge tone={salesPerf.returnRatePct > 15 ? 'warning' : 'gold'}>
                    {lang === 'ar' ? 'نسبة المرتجع:' : 'Return Rate:'} {salesPerf.returnRatePct}%
                  </Badge>
                </div>

                {salesPerf.byCategory.length === 0 ? (
                  <EmptyState
                    title={lang === 'ar' ? 'لا توجد مبيعات في هذه الفترة' : 'No sales recorded in period'}
                    description={lang === 'ar' ? 'غيّر النطاق الزمني لعرض المبيعات.' : 'Adjust date range to inspect category sales.'}
                  />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {salesPerf.byCategory.map((cat) => {
                      const pct = Math.min(100, Math.round((Math.max(0, cat.netSales) / totalCatSales) * 100));
                      return (
                        <div key={cat.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <span style={{ fontWeight: 600 }}>{lang === 'ar' ? cat.labelAr : cat.label} ({cat.unitsSold})</span>
                            <strong className="tabular-nums" style={{ color: 'var(--gold-primary)' }}>{formatMoney(cat.netSales)}</strong>
                          </div>
                          <div
                            className="recessed-glass"
                            style={{ height: 8, borderRadius: 999, overflow: 'hidden', padding: 1 }}
                          >
                            <div
                              style={{
                                width: `${pct}%`,
                                height: '100%',
                                borderRadius: 999,
                                background: 'var(--gold-gradient)',
                                boxShadow: '0 0 10px rgba(216, 180, 116, 0.45)',
                                transition: 'width 320ms var(--ease-luxury)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div
                  style={{
                    marginTop: 'auto',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    fontSize: 12.5,
                    color: 'var(--text-muted)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{lang === 'ar' ? 'إجمالي الخصومات:' : 'Total Discounts:'}</span>
                    <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {formatMoney(salesPerf.discounts ?? 0)} ({salesPerf.discountRatePct ?? 0}%)
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{lang === 'ar' ? 'إجمالي الاستردادات:' : 'Total Refunds:'}</span>
                    <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>
                      {formatMoney(salesPerf.refundsTotal)} ({salesPerf.returnsCount})
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: INVENTORY INTELLIGENCE & BEST SELLING PRODUCTS */}
          {(vis?.inventory || vis?.sales) && (
            <div className="split-panel-grid">
              {vis?.sales && salesPerf && (
                <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="luxury-section-head">
                    <div className="luxury-section-title-group">
                      <span className="luxury-section-icon">
                        <ShoppingBag size={15} />
                      </span>
                      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                        {lang === 'ar' ? 'الأصناف الأكثر مبيعاً' : 'Best-Selling Products'}
                      </h3>
                    </div>
                    {hasPermission('reports:view') && (
                      <Button variant="glass" size="sm" onClick={() => navigateToModule('reports')}>
                        {lang === 'ar' ? 'تحليل كامل' : 'Full BI'}{' '}
                        {lang === 'ar' ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
                      </Button>
                    )}
                  </div>
                  <DataTable
                    columns={[
                      {
                        key: 'prod',
                        header: t.products.name,
                        render: (r) => <span className="cell-nowrap" style={{ fontWeight: 600 }}>{lang === 'ar' ? r.labelAr : r.label}</span>,
                      },
                      { key: 'units', header: lang === 'ar' ? 'الكمية' : 'Units', align: 'center', render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{r.unitsSold}</span> },
                      { key: 'net', header: lang === 'ar' ? 'صافي البيع' : 'Net Sales', align: 'end', render: (r) => <span className="cell-nowrap tabular-nums" style={{ color: 'var(--gold-primary)', fontWeight: 700 }}>{formatMoney(r.netSales)}</span> },
                      { key: 'mg', header: lang === 'ar' ? 'الهامش' : 'Margin', align: 'center', render: (r) => <Badge tone="gold">{r.grossMarginPct}%</Badge> },
                    ]}
                    data={salesPerf.bestSellingProducts}
                    rowKey={(r) => r.key}
                  />
                </div>
              )}

              {vis?.inventory && invIntel?.summary && (
                <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="luxury-section-head">
                    <div className="luxury-section-title-group">
                      <span className="luxury-section-icon">
                        <Boxes size={15} />
                      </span>
                      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                        {lang === 'ar' ? 'ذكاء المخزون والحالة' : 'Inventory Intelligence'}
                      </h3>
                    </div>
                    {hasPermission('inventory:view') && (
                      <Button variant="glass" size="sm" onClick={() => navigateToModule('inventory')}>
                        {lang === 'ar' ? 'إدارة المخزون' : 'Open Inventory'}{' '}
                        {lang === 'ar' ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
                      </Button>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: 10 }}>
                    {[
                      { l: lang === 'ar' ? 'نواقص' : 'Low Stock', v: invIntel.summary.lowStockCount, tone: 'var(--status-warning)' },
                      { l: lang === 'ar' ? 'نفد' : 'Out of Stock', v: invIntel.summary.outOfStockCount, tone: 'var(--status-danger)' },
                      { l: lang === 'ar' ? 'راكد' : 'Dead Stock', v: invIntel.summary.deadStockCount, tone: 'var(--text-muted)' },
                      {
                        l: lang === 'ar' ? 'تالف / محجوز' : 'Dmg / Q.',
                        v: `${invIntel.summary.totalDamaged}/${invIntel.summary.totalQuarantined}`,
                        tone: 'var(--status-danger)',
                      },
                    ].map((s) => (
                      <div
                        key={s.l}
                        className="recessed-glass mini-stat-card"
                        style={{ '--stat-accent': s.tone } as React.CSSProperties}
                      >
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>{s.l}</div>
                        <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700, color: s.tone, marginTop: 2 }}>{s.v}</div>
                      </div>
                    ))}
                  </div>

                  {invIntel.lowStockItems.length === 0 && invIntel.outOfStockItems.length === 0 ? (
                    <EmptyState
                      title={lang === 'ar' ? 'المخزون متوازن' : 'Stock Levels Healthy'}
                      description={lang === 'ar' ? 'لا توجد نواقص حرجة حالياً.' : 'No urgent stockouts or reorder alerts.'}
                      icon={<Boxes size={18} />}
                    />
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {[...invIntel.outOfStockItems.slice(0, 3), ...invIntel.lowStockItems.slice(0, 3)].map((item) => (
                        <div
                          key={item.variantId}
                          onClick={hasPermission('inventory:view') ? () => navigateToModule('inventory', item.sku) : undefined}
                          className={hasPermission('inventory:view') ? 'recessed-glass glass-interactive' : 'recessed-glass'}
                          style={{
                            padding: '10px 13px',
                            borderRadius: 11,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            cursor: hasPermission('inventory:view') ? 'pointer' : 'default',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <AlertCircle size={15} style={{ color: item.quantity <= 0 ? 'var(--status-danger)' : 'var(--status-warning)' }} />
                            <span
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                flexShrink: 0,
                                background: item.quantity <= 0 ? 'var(--status-danger)' : 'var(--status-warning)',
                              }}
                            />
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 600 }}>
                                {lang === 'ar' ? item.productNameAr : item.productName}
                              </div>
                              <div className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                {item.sku}
                              </div>
                            </div>
                          </div>
                          <Badge tone={item.quantity <= 0 ? 'danger' : 'warning'}>
                            {item.quantity} {t.pos.stockLeft}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SECTION 5: FINANCIAL POSITION & RECENT TRANSACTIONS */}
          <div className="split-panel-grid">
            {(vis?.finance || vis?.purchasing) && finPos && (
              <div className="glass-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="luxury-section-head">
                  <div className="luxury-section-title-group">
                    <span className="luxury-section-icon">
                      <Landmark size={15} />
                    </span>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                      {lang === 'ar' ? 'المركز المالي وفصل السيولة' : 'Financial Position & Treasury'}
                    </h3>
                  </div>
                  {hasPermission('reports:view') && (
                    <Button variant="glass" size="sm" onClick={() => navigateToModule('reports')}>
                      {lang === 'ar' ? 'التفاصيل المالية' : 'Financial BI'}{' '}
                      {lang === 'ar' ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
                    </Button>
                  )}
                </div>

                {vis?.finance && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
                    <div className="recessed-glass treasury-card treasury-card--gold">
                      <div className="treasury-card-top">
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {lang === 'ar' ? 'النقدية بالخزائن' : 'Physical Cash Drawer'}
                        </span>
                        <span className="luxury-section-icon" style={{ width: 28, height: 28, borderRadius: 8 }}>
                          <Banknote size={14} />
                        </span>
                      </div>
                      <div className="tabular-nums" style={{ fontSize: 21, fontWeight: 700, color: 'var(--gold-bright, var(--gold-primary))' }}>
                        {formatMoney(finPos.physicalCashBalance ?? 0)}
                      </div>
                      <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--text-muted)', paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                        {lang === 'ar' ? 'حركة اليوم:' : 'Day flow:'} +{formatMoney(finPos.dailyCashInflows ?? 0)} / -{formatMoney(finPos.dailyCashOutflows ?? 0)}
                      </div>
                    </div>
                    <div className="recessed-glass treasury-card">
                      <div className="treasury-card-top">
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {lang === 'ar' ? 'البنك والبطاقات' : 'Bank & Card Settlement'}
                        </span>
                        <span
                          className="kpi-icon-box"
                          style={{ width: 28, height: 28, borderRadius: 8 }}
                        >
                          <Landmark size={14} />
                        </span>
                      </div>
                      <div className="tabular-nums" style={{ fontSize: 21, fontWeight: 700 }}>
                        {formatMoney(finPos.bankBalance ?? 0)}
                      </div>
                      <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--text-muted)', paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                        {lang === 'ar' ? 'مصروفات الشهر:' : 'MTD OpEx:'} {formatMoney(finPos.monthlyOperatingExpenses ?? 0)}
                      </div>
                    </div>
                  </div>
                )}

                {finPos.supplierBalances.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? 'أرصدة الموردين المستحقة' : 'Outstanding Supplier Payables'}
                    </div>
                    {finPos.supplierBalances.map((sb) => (
                      <div key={sb.supplierId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                        <span>{lang === 'ar' ? sb.nameAr : sb.name}</span>
                        <span className="tabular-nums" style={{ fontWeight: 700 }}>{formatMoney(sb.storeBalance)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {finPos.performanceTrend.length > 0 && (
                  <GoldBarSeries
                    title={lang === 'ar' ? 'اتجاه الأداء المالي الشهري' : 'Financial Performance Trend'}
                    bars={finPos.performanceTrend.map((m) => ({
                      label: m.month,
                      value: m.grossProfit,
                      secondary: m.operatingExpenses,
                    }))}
                    primaryLabel={lang === 'ar' ? 'مجمل الربح' : 'Gross Profit'}
                    secondaryLabel={lang === 'ar' ? 'المصروفات' : 'OpEx'}
                  />
                )}
              </div>
            )}

            {vis?.sales && salesPerf && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{t.dashboard.recentTransactions}</h3>
                  {hasPermission('revenue:view') && (
                    <Button variant="glass" size="sm" onClick={() => navigateToModule('revenue')}>
                      {lang === 'ar' ? 'كل الفواتير' : 'View Ledger'}{' '}
                      {lang === 'ar' ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
                    </Button>
                  )}
                </div>
                <DataTable
                  columns={txColumns}
                  data={salesPerf.recentInvoices}
                  rowKey={(r) => r.id}
                  loading={loading}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
