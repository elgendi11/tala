import { Lang } from '../i18n/translations';

const STATUS_LABELS: Record<string, { en: string; ar: string }> = {
  COMPLETED: { en: 'Completed', ar: 'مكتمل' },
  PARTIALLY_RETURNED: { en: 'Partially Returned', ar: 'مرتجع جزئي' },
  RETURNED: { en: 'Returned', ar: 'مرتجع بالكامل' },
  PENDING: { en: 'Pending', ar: 'قيد الانتظار' },
  PENDING_APPROVAL: { en: 'Pending Approval', ar: 'بانتظار الاعتماد' },
  APPROVED: { en: 'Approved', ar: 'معتمد' },
  REJECTED: { en: 'Rejected', ar: 'مرفوض' },
  DRAFT: { en: 'Draft', ar: 'مسودة' },
  CANCELLED: { en: 'Cancelled', ar: 'ملغي' },
  REVERSED: { en: 'Reversed', ar: 'معكوس' },
  PAID: { en: 'Paid', ar: 'مدفوع' },
  UNPAID: { en: 'Unpaid', ar: 'غير مدفوع' },
  PARTIALLY_PAID: { en: 'Partially Paid', ar: 'مدفوع جزئياً' },
  PARTIALLY_RECEIVED: { en: 'Partially Received', ar: 'مستلم جزئياً' },
  FULLY_RECEIVED: { en: 'Fully Received', ar: 'مستلم بالكامل' },
  ACTIVE: { en: 'Active', ar: 'نشط' },
  INACTIVE: { en: 'Inactive', ar: 'غير نشط' },
  IN_STOCK: { en: 'In Stock', ar: 'متوفر' },
  LOW_STOCK: { en: 'Low Stock', ar: 'مخزون منخفض' },
  OUT_OF_STOCK: { en: 'Out of Stock', ar: 'نفد المخزون' },
  FAST_MOVING: { en: 'Fast Moving', ar: 'سريع الدوران' },
  SLOW_MOVING: { en: 'Slow Moving', ar: 'بطيء الدوران' },
  DEAD_STOCK: { en: 'Dead Stock', ar: 'مخزون راكد' },
  NORMAL: { en: 'Normal', ar: 'طبيعي' },
  OPEN: { en: 'Open', ar: 'مفتوح' },
  CLOSED: { en: 'Closed', ar: 'مغلق' },
};

const CODE_LABELS: Record<string, { en: string; ar: string }> = {
  CASH: { en: 'Cash', ar: 'نقدي' },
  CARD: { en: 'Cards', ar: 'بطاقات' },
  INSTAPAY: { en: 'InstaPay', ar: 'إنستاباي' },
  E_WALLET: { en: 'E-Wallets', ar: 'محافظ إلكترونية' },
  BANK: { en: 'Bank', ar: 'بنكي' },
  BANK_TRANSFER: { en: 'Bank Transfer', ar: 'تحويل بنكي' },
  APPLE_PAY: { en: 'Apple Pay', ar: 'أبل باي' },
  SPLIT: { en: 'Split Payment', ar: 'دفع مقسّم' },
  POS: { en: 'Point of Sale', ar: 'نقطة البيع' },
  RESELLABLE: { en: 'Resellable', ar: 'صالح لإعادة البيع' },
  RESALABLE: { en: 'Resellable', ar: 'صالح لإعادة البيع' },
  AVAILABLE: { en: 'Available', ar: 'متاح للبيع' },
  DAMAGED: { en: 'Damaged', ar: 'تالف' },
  QUARANTINED: { en: 'Quarantined', ar: 'محجوز للفحص' },
  CASH_SALE: { en: 'Cash Sale', ar: 'بيع نقدي' },
  CASH_REFUND: { en: 'Cash Refund', ar: 'استرداد نقدي' },
  CASH_IN: { en: 'Cash In', ar: 'إيداع نقدي' },
  CASH_OUT: { en: 'Cash Out', ar: 'صرف نقدي' },
  SHIFT_OPEN: { en: 'Shift Open', ar: 'فتح وردية' },
  SHIFT_CLOSE: { en: 'Shift Close', ar: 'إغلاق وردية' },
  SALE: { en: 'Sale', ar: 'بيع' },
  RETURN: { en: 'Return', ar: 'مرتجع' },
  INBOUND: { en: 'Inbound', ar: 'وارد' },
  OUTBOUND: { en: 'Outbound', ar: 'صادر' },
  ADJUSTMENT: { en: 'Adjustment', ar: 'تسوية مخزون' },
  INVENTORY_ADJUSTMENT: { en: 'Stock Adjustment', ar: 'تعديل مخزون' },
  PURCHASE_RECEIPT: { en: 'Purchase Receipt', ar: 'استلام مشتريات' },
  GOODS_RECEIPT: { en: 'Goods Receipt', ar: 'استلام بضاعة' },
  PURCHASE_RETURN: { en: 'Purchase Return', ar: 'مرتجع مشتريات' },
  SALES_INVOICE: { en: 'Sales Invoice', ar: 'فاتورة مبيعات' },
  SALES_RETURN: { en: 'Sales Return', ar: 'مرتجع مبيعات' },
  MANUAL_REVENUE: { en: 'Manual Revenue', ar: 'إيراد يدوي' },
  MANUAL_REVENUE_REVERSAL: { en: 'Revenue Reversal', ar: 'عكس إيراد' },
  EXPENSE_PAYMENT: { en: 'Expense Payment', ar: 'سداد مصروف' },
  RECEIVING_VARIANCE: { en: 'Receiving Variance', ar: 'فروقات الاستلام' },
};

const GENDER_LABELS: Record<string, { en: string; ar: string }> = {
  UNISEX: { en: 'Unisex', ar: 'للجنسين' },
  WOMEN: { en: 'Women', ar: 'نسائي' },
  MEN: { en: 'Men', ar: 'رجالي' },
};

const TIER_LABELS: Record<string, { en: string; ar: string }> = {
  VIP: { en: 'VIP', ar: 'كبار الشخصيات' },
  GOLD: { en: 'Gold Tier', ar: 'الفئة الذهبية' },
  SILVER: { en: 'Silver Tier', ar: 'الفئة الفضية' },
  PLATINUM: { en: 'Platinum', ar: 'الفئة البلاتينية' },
  STANDARD: { en: 'Standard', ar: 'أساسي' },
};

const ROLE_LABELS: Record<string, { en: string; ar: string }> = {
  SUPER_ADMIN: { en: 'Super Admin', ar: 'المدير العام للنظام' },
  OWNER: { en: 'Owner', ar: 'المالك' },
  STORE_MANAGER: { en: 'Store Manager', ar: 'مدير المتجر' },
  ACCOUNTANT: { en: 'Accountant', ar: 'المحاسب' },
  INVENTORY_MANAGER: { en: 'Inventory Manager', ar: 'مدير المخزون' },
  CASHIER: { en: 'Cashier', ar: 'أمين الصندوق' },
  SALES_EMPLOYEE: { en: 'Sales Employee', ar: 'مستشار المبيعات' },
};

const COLUMN_KEY_LABELS: Record<string, { en: string; ar: string }> = {
  supplierId: { en: 'Supplier ID', ar: 'معرف المورد' },
  supplierName: { en: 'Supplier', ar: 'المورد' },
  supplierNameAr: { en: 'Supplier (AR)', ar: 'المورد' },
  name: { en: 'Name', ar: 'الاسم' },
  nameAr: { en: 'Name (AR)', ar: 'الاسم' },
  sku: { en: 'SKU', ar: 'رمز الصنف' },
  productName: { en: 'Product', ar: 'المنتج' },
  productNameAr: { en: 'Product', ar: 'المنتج' },
  poNumber: { en: 'PO Number', ar: 'رقم أمر الشراء' },
  poId: { en: 'PO ID', ar: 'معرف الطلب' },
  variantId: { en: 'Variant ID', ar: 'معرف المتغير' },
  period: { en: 'Period', ar: 'الفترة' },
  orderedQty: { en: 'Ordered Qty', ar: 'الكمية المطلوبة' },
  receivedQty: { en: 'Received Qty', ar: 'الكمية المستلمة' },
  pendingQty: { en: 'Pending Qty', ar: 'الكمية المتبقية' },
  damagedQty: { en: 'Damaged Qty', ar: 'الكمية التالفة' },
  returnedQty: { en: 'Returned Qty', ar: 'الكمية المرتجعة' },
  invoicedTotal: { en: 'Invoiced Total', ar: 'إجمالي الفواتير' },
  totalInvoiced: { en: 'Total Invoiced', ar: 'إجمالي الفواتير' },
  totalPaid: { en: 'Total Paid', ar: 'إجمالي المدفوع' },
  totalReturned: { en: 'Total Returned', ar: 'إجمالي المرتجعات' },
  storeBalance: { en: 'Store Balance', ar: 'الرصيد المستحق' },
  outstandingBalance: { en: 'Outstanding', ar: 'المتبقي' },
  averageCost: { en: 'Avg Cost', ar: 'متوسط التكلفة' },
  unitCost: { en: 'Unit Cost', ar: 'تكلفة الوحدة' },
  totalCost: { en: 'Total Cost', ar: 'إجمالي التكلفة' },
  paymentMethodCode: { en: 'Method', ar: 'الطريقة' },
  amount: { en: 'Amount', ar: 'المبلغ' },
  paidAmount: { en: 'Paid Amount', ar: 'المبلغ المدفوع' },
  poCount: { en: 'PO Count', ar: 'عدد الطلبات' },
  invoiceCount: { en: 'Invoices', ar: 'الفواتير' },
  date: { en: 'Date', ar: 'التاريخ' },
  status: { en: 'Status', ar: 'الحالة' },
};

export function formatStatusLabel(status: string | null | undefined, lang: Lang): string {
  if (!status) return '—';
  const entry = STATUS_LABELS[status.toUpperCase()];
  if (entry) return entry[lang];
  return status;
}

export function formatCodeLabel(code: string | null | undefined, lang: Lang): string {
  if (!code) return '—';
  const norm = code.toUpperCase();
  const entry = CODE_LABELS[norm] || STATUS_LABELS[norm];
  if (entry) return entry[lang];
  return code;
}

export function formatGenderLabel(gender: string | null | undefined, lang: Lang): string {
  if (!gender) return '—';
  const entry = GENDER_LABELS[gender.toUpperCase()];
  return entry ? entry[lang] : gender;
}

export function formatTierLabel(tier: string | null | undefined, lang: Lang): string {
  if (!tier) return '—';
  const entry = TIER_LABELS[tier.toUpperCase()];
  return entry ? entry[lang] : tier;
}

export function formatRoleLabel(roleCode: string | null | undefined, lang: Lang): string {
  if (!roleCode) return '—';
  const entry = ROLE_LABELS[roleCode.toUpperCase()];
  return entry ? entry[lang] : roleCode;
}

export function formatColumnKeyLabel(key: string, lang: Lang): string {
  const entry = COLUMN_KEY_LABELS[key];
  if (entry) return entry[lang];
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
}

export function formatLocalizedDate(
  iso: string | Date,
  lang: Lang,
  withTime = false
): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  const locale = lang === 'ar' ? 'ar-EG' : 'en-EG';
  return withTime ? d.toLocaleString(locale) : d.toLocaleDateString(locale);
}

/** Compact two-line date + time parts so dense financial tables never wrap mid-timestamp. */
export function formatDateTimeParts(iso: string | Date, lang: Lang): { date: string; time: string } {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' };
  const locale = lang === 'ar' ? 'ar-EG' : 'en-GB';
  return {
    date: d.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
  };
}

/** Single-line date + short time (no seconds) matching the sleek single-row table style. */
export function formatCompactDateTime(iso: string | Date, lang: Lang): string {
  const { date, time } = formatDateTimeParts(iso, lang);
  return time ? `${date} · ${time}` : date;
}
