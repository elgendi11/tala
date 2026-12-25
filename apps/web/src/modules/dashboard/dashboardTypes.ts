import { ModuleId } from '../../i18n/translations';

export interface KpiComparisonMetric {
  value: number;
  previous: number | null;
  delta: number | null;
  deltaPct: number | null;
}

export interface ActionCenterAlert {
  id: string;
  type: string;
  severity: 'info' | 'warning' | 'danger';
  count: number;
  amount?: number;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  targetModule: ModuleId;
  canNavigate: boolean;
}

export interface DashboardControlCenterResponse {
  store: {
    id: string;
    code: string;
    name: string;
    nameAr: string;
    address?: string | null;
    currency: string;
    defaultLanguage: string;
  };
  period: {
    from: string;
    to: string;
    compareMode: 'previous_period' | 'previous_week' | 'none';
    prevFrom: string | null;
    prevTo: string | null;
    trendGranularity: 'daily' | 'weekly' | 'monthly';
  };
  visibility: {
    sales: boolean;
    inventory: boolean;
    finance: boolean;
    purchasing: boolean;
    profitability: boolean;
    cashShifts: boolean;
    returns: boolean;
  };
  kpis: {
    grossSales: KpiComparisonMetric | null;
    discounts?: KpiComparisonMetric | null;
    netSales: KpiComparisonMetric | null;
    invoicesCount: KpiComparisonMetric | null;
    grossProfit: KpiComparisonMetric | null;
    operatingExpenses: KpiComparisonMetric | null;
    operatingResult: KpiComparisonMetric | null;
    physicalCashBalance: number | null;
    bankBalance: number | null;
    inventoryValuation: number | null;
    outstandingSupplierLiabilities: number | null;
  };
  salesPerformance: {
    averageInvoiceValue: KpiComparisonMetric;
    discounts?: number;
    discountRatePct?: number;
    discountedInvoicesCount?: number;
    returnsExVat: number;
    refundsTotal: number;
    returnRatePct: number;
    returnsCount: number;
    trend: {
      period: string;
      invoicesCount: number;
      netSales: number;
      refundsTotal: number;
    }[];
    byCategory: {
      key: string;
      label: string;
      labelAr: string;
      netSales: number;
      unitsSold: number;
    }[];
    bestSellingProducts: {
      key: string;
      label: string;
      labelAr: string;
      unitsSold: number;
      netSales: number;
      grossProfit: number;
      grossMarginPct: number;
    }[];
    recentInvoices: {
      id: string;
      invoiceNumber: string;
      grandTotal: number;
      returnedTotal?: number;
      netGrandTotal?: number;
      status: string;
      createdAt: string;
      customer: { name: string; nameAr: string } | null;
    }[];
  } | null;
  inventoryIntelligence: {
    summary: {
      totalSkus: number;
      totalOnHand: number;
      totalDamaged: number;
      totalQuarantined: number;
      totalValuation: number;
      lowStockCount: number;
      outOfStockCount: number;
      deadStockCount: number;
      fastMovingCount: number;
    } | null;
    lowStockItems: {
      variantId: string;
      sku: string;
      productName: string;
      productNameAr: string;
      quantity: number;
      reorderPoint: number;
    }[];
    outOfStockItems: {
      variantId: string;
      sku: string;
      productName: string;
      productNameAr: string;
      quantity: number;
    }[];
    deadStockItems: {
      variantId: string;
      sku: string;
      productName: string;
      productNameAr: string;
      quantity: number;
      valuation: number;
      daysSinceLastSale: number | null;
    }[];
    topSellingProducts: {
      key: string;
      label: string;
      labelAr: string;
      unitsSold: number;
      netSales: number;
    }[];
  } | null;
  financialPosition: {
    physicalCashBalance: number | null;
    bankBalance: number | null;
    dailyCashInflows: number | null;
    dailyCashOutflows: number | null;
    dailyCashNetChange: number | null;
    monthlyOperatingExpenses: number | null;
    outstandingSupplierLiabilities: number;
    supplierBalances: {
      supplierId: string;
      name: string;
      nameAr: string;
      storeBalance: number;
    }[];
    performanceTrend: {
      month: string;
      netSales: number;
      grossProfit: number;
      operatingExpenses: number;
      operatingResult: number;
    }[];
  } | null;
  actionCenter: ActionCenterAlert[];
}
