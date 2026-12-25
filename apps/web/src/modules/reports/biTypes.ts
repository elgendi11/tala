export type BiTab =
  | 'sales'
  | 'profitability'
  | 'inventory'
  | 'purchasing'
  | 'customers'
  | 'financial';

export interface BiFilterState {
  from: string;
  to: string;
  granularity: 'daily' | 'weekly' | 'monthly';
  productId: string;
  categoryId: string;
  brandId: string;
  supplierId: string;
  customerId: string;
  paymentMethodCode: string;
  userId: string;
  search: string;
  groupBy: 'product' | 'category' | 'brand' | 'salesperson' | 'paymentMethod';
  stockStatus:
    | 'ALL'
    | 'LOW_STOCK'
    | 'OUT_OF_STOCK'
    | 'DAMAGED_QUARANTINED'
    | 'FAST_MOVING'
    | 'SLOW_MOVING'
    | 'DEAD_STOCK';
  purchasingView:
    | 'suppliers'
    | 'products'
    | 'payments'
    | 'returns'
    | 'receiving-variance'
    | 'cost-trends';
  page: number;
  limit: number;
  sortBy: string;
  sortDir: 'asc' | 'desc';
}

export interface FilterOptionsResponse {
  categories: { id: string; code: string; name: string; nameAr: string }[];
  brands: { id: string; name: string; nameAr: string }[];
  products: { id: string; name: string; nameAr: string }[];
  suppliers: { id: string; name: string; nameAr: string }[];
  customers: { id: string; name: string; nameAr: string; phone: string }[];
  paymentMethods: { code: string; name: string; nameAr: string }[];
  users: { id: string; fullName: string; fullNameAr: string }[];
}

export interface SalesBreakdownItem {
  key: string;
  label: string;
  labelAr: string;
  invoicesCount: number;
  unitsSold: number;
  unitsReturned: number;
  grossSales: number;
  discounts: number;
  returnsExVat: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
}

export interface SalesAnalyticsResponse {
  currency: string;
  granularity: string;
  summary: {
    invoicesCount: number;
    discountedInvoicesCount: number;
    returnsCount: number;
    grossSales: number;
    discounts: number;
    discountRatePct: number;
    returnsExVat: number;
    refundsTotal: number;
    returnRatePct: number;
    netSales: number;
    taxCollected: number;
    averageInvoiceValue: number;
  };
  timeSeries: {
    period: string;
    invoicesCount: number;
    returnsCount: number;
    grossSales: number;
    discounts: number;
    returnsExVat: number;
    refundsTotal: number;
    taxCollected: number;
    netSales: number;
    averageInvoiceValue: number;
  }[];
  refundAnalysis: {
    byMethod: { methodCode: string; returnsCount: number; refundTotal: number }[];
    byDisposition: { disposition: string; quantity: number; refundAmount: number }[];
  };
  breakdown: {
    groupBy: string;
    items: SalesBreakdownItem[];
    meta: { page: number; limit: number; total: number };
  };
}

export interface ProfitabilityResponse {
  currency: string;
  costBasis: string;
  statement: {
    grossSales: number;
    discounts: number;
    salesReturns: number;
    netSales: number;
    cogs: number;
    grossProfit: number;
    grossMarginPct: number;
    otherOperatingRevenue: number;
    operatingExpenses: number;
    operatingResult: number;
    operatingResultLabel: string;
  };
  breakdown: {
    groupBy: string;
    items: SalesBreakdownItem[];
    meta: { page: number; limit: number; total: number };
  };
}

export interface InventoryBiItem {
  variantId: string;
  productId: string;
  sku: string;
  productName: string;
  productNameAr: string;
  categoryName: string;
  categoryNameAr: string;
  brandName: string | null;
  brandNameAr: string | null;
  quantity: number;
  reservedQty: number;
  damagedQty: number;
  quarantinedQty: number;
  reorderPoint: number;
  averageCost: number;
  valuation: number;
  lastInboundAt: string | null;
  lastSaleAt: string | null;
  daysSinceLastInbound: number | null;
  daysSinceLastSale: number | null;
  unitsSoldWindow: number;
  velocityClassification: string;
}

export interface InventoryBiResponse {
  currency: string;
  valuationMethod: string;
  agingBasis: string;
  summary: {
    totalSkus: number;
    totalOnHand: number;
    totalReserved: number;
    totalDamaged: number;
    totalQuarantined: number;
    totalValuation: number;
    lowStockCount: number;
    outOfStockCount: number;
    damagedQuarantinedSkus: number;
    fastMovingCount: number;
    slowMovingCount: number;
    deadStockCount: number;
  };
  items: InventoryBiItem[];
  meta: { page: number; limit: number; total: number };
}

export interface PurchasingBiResponse {
  currency: string;
  view: string;
  summary: {
    poCount: number;
    orderedQty: number;
    receivedQty: number;
    fulfillmentRatePct: number;
    orderedValue: number;
    totalInvoiced: number;
    totalPaid: number;
    totalReturnedCredit: number;
    storePayableBalance: number;
  };
  items: Record<string, any>[];
  meta: { page: number; limit: number; total: number };
}

export interface CustomerBiItem {
  customerId: string;
  name: string;
  nameAr: string;
  phone: string;
  tier: string;
  invoicesCount: number;
  grossSpend: number;
  returnsExVat: number;
  netSpend: number;
  avgPurchaseValue: number;
  storeLifetimeOrders: number;
  storeLifetimeSpend: number;
  isReturning: boolean;
  lastPurchaseAt: string;
}

export interface CustomerBiResponse {
  currency: string;
  summary: {
    activeCustomers: number;
    returningCustomers: number;
    customerInvoicesCount: number;
    customerNetRevenue: number;
    avgPurchaseValue: number;
    walkInInvoices: number;
    walkInGross: number;
  };
  items: CustomerBiItem[];
  purchaseHistory: {
    invoiceId: string;
    invoiceNumber: string;
    createdAt: string;
    subtotal: number;
    discountTotal: number;
    taxTotal: number;
    grandTotal: number;
    status: string;
  }[];
  meta: { page: number; limit: number; total: number };
}

export interface FinancialBiResponse {
  currency: string;
  balances: {
    physicalCashBalance: number;
    bankBalance: number;
    bankInflows: number;
    bankOutflows: number;
  };
  dailyCashSummary: {
    date: string;
    openingFloats: number;
    addedOpeningFloats?: number;
    cashSales: number;
    cashIn: number;
    cashRefunds: number;
    cashOut: number;
    netChange: number;
  }[];
  cashMovements: {
    items: {
      id: string;
      createdAt: string;
      type: string;
      amount: number;
      reason: string | null;
      performedBy: string | null;
      performedByAr: string | null;
    }[];
    meta: { page: number; limit: number; total: number };
  };
  expenseCategories: {
    categoryId: string;
    name: string;
    nameAr: string;
    expenseCount: number;
    totalAmount: number;
    paidAmount: number;
  }[];
  revenueCategories: {
    categoryKey: string;
    name: string;
    nameAr: string;
    sourceType: string;
    entryCount: number;
    netAmount: number;
    taxAmount: number;
    grossAmount: number;
  }[];
  monthlySummary: {
    month: string;
    netSales: number;
    cogs: number;
    grossProfit: number;
    otherOperatingRevenue: number;
    operatingExpenses: number;
    operatingResult: number;
  }[];
  supplierLiabilities: {
    supplierId: string;
    name: string;
    nameAr: string;
    invoiced: number;
    paid: number;
    returned: number;
    storeBalance: number;
    directoryBalance: number;
  }[];
  refundAnalysis: { methodCode: string; returnsCount: number; refundTotal: number }[];
}

