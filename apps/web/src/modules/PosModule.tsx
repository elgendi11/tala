import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  Banknote,
  Smartphone,
  Wallet,
  Split,
  CheckCircle2,
  LockOpen,
  Lock,
  ArrowDownUp,
  UserPlus,
  UserCheck,
  X,
  RefreshCw,
} from 'lucide-react';
import { useApp, roundMoney } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import { PageHeader } from '../components/ui/PageHeader';
import { Input, Select } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { EmptyState, TableSkeleton } from '../components/ui/Feedback';
import {
  InvoicePreviewModal,
  InvoicePreviewLine,
} from '../components/pos/InvoicePreviewModal';
import { apiRequest, ApiError } from '../services/apiClient';
import { resolveProductImage } from '../utils/productMedia';
import { normalizeWhatsAppPhone } from '../utils/whatsappInvoice';

interface PosVariantItem {
  variantId: string;
  productId: string;
  sku: string;
  barcode: string;
  name: string;
  nameAr: string;
  variantName: string;
  variantNameAr: string;
  category: { id: string; code?: string; name: string; nameAr: string };
  brand: { name: string } | null;
  imageUrl?: string | null;
  sellingPrice: number;
  originalPrice?: number;
  activeOffer?: {
    id: string;
    title?: string | null;
    offerPrice: number;
    discountPercent?: number | null;
    endsAt: string;
  } | null;
  taxRate: number;
  availableQty: number;
}

interface PosCustomer {
  id: string;
  name: string;
  nameAr: string;
  phone: string;
  tier: string;
  visitsCount?: number;
  marketingConsent?: boolean;
}

interface PosShift {
  id: string;
  status: 'OPEN' | 'CLOSED';
  openingCash: number;
  storeCashboxBalance?: number;
  summary: {
    openingCash: number;
    cashSales: number;
    cashRefunds: number;
    cashIn: number;
    cashOut: number;
    expectedCash: number;
  };
}

interface CartItem {
  variant: PosVariantItem;
  qty: number;
}

interface CompletedInvoiceView {
  invoiceNo: string;
  clientName: string;
  clientPhone?: string;
  paymentMethod: string;
  lines: InvoicePreviewLine[];
  subtotal: number;
  vat: number;
  discount: number;
  total: number;
}

const POS_SYNC_EVENTS = [
  'PRODUCT_UPDATED',
  'OFFER_UPDATED',
  'STOCK_ADJUSTED',
  'INVENTORY_UPDATED',
] as const;

export const PosModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification, globalSearch, setGlobalSearch } = useApp();
  const { hasPermission } = useAuth();
  const canViewCustomers = hasPermission('customers:view');
  const canCreateCustomer = hasPermission('customers:create');
  const [query, setQuery] = useState(globalSearch);

  useEffect(() => {
    if (globalSearch) {
      setQuery(globalSearch);
      setGlobalSearch('');
    }
  }, [globalSearch, setGlobalSearch]);
  const [categoryId, setCategoryId] = useState<string>('all');
  const [catalog, setCatalog] = useState<PosVariantItem[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string; nameAr: string }[]>([]);
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [currentShift, setCurrentShift] = useState<PosShift | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>('walk-in');
  const [custPhone, setCustPhone] = useState('');
  const [custName, setCustName] = useState('');
  const [custConsent, setCustConsent] = useState(true);
  const [custLookupBusy, setCustLookupBusy] = useState(false);
  const [custSaving, setCustSaving] = useState(false);
  const [custError, setCustError] = useState<string | null>(null);
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'CARD' | 'INSTAPAY' | 'E_WALLET' | 'APPLE_PAY' | 'SPLIT'>('CASH');
  const [splitCashAmount, setSplitCashAmount] = useState('0');
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  const [invoiceModal, setInvoiceModal] = useState<CompletedInvoiceView | null>(null);
  const [saleBanner, setSaleBanner] = useState<string | null>(null);

  // Shift & Cash Movement Modals
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [addedOpeningInput, setAddedOpeningInput] = useState('0');
  const [storeCashboxBalance, setStoreCashboxBalance] = useState<number | null>(null);
  const [closeMode, setCloseMode] = useState<'WITHDRAW_ALL' | 'WITHDRAW_PARTIAL' | 'KEEP_ALL'>('WITHDRAW_ALL');
  const [withdrawInput, setWithdrawInput] = useState('');
  const [showVarianceForm, setShowVarianceForm] = useState(false);
  const [showMidShiftMove, setShowMidShiftMove] = useState(false);
  const [countedInput, setCountedInput] = useState('');
  const [closeReason, setCloseReason] = useState('');
  const [cashMoveDir, setCashMoveDir] = useState<'CASH_IN' | 'CASH_OUT'>('CASH_OUT');
  const [cashMoveAmt, setCashMoveAmt] = useState('');
  const [cashMoveReason, setCashMoveReason] = useState('');
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftErr, setShiftErr] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);

  const loadPosData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setApiError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (categoryId !== 'all') params.set('categoryId', categoryId);

      const [prodRes, catRes, custRes, shiftRes] = await Promise.all([
        apiRequest<PosVariantItem[]>(`/v1/pos/products?${params.toString()}`),
        apiRequest<{ id: string; name: string; nameAr: string }[]>('/v1/categories'),
        canViewCustomers
          ? apiRequest<{ items: PosCustomer[] }>('/v1/customers?limit=200').catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] as PosCustomer[] }),
        apiRequest<PosShift | null>('/v1/cash-shifts/current'),
      ]);
      setCatalog(prodRes);
      setCart((prev) =>
        prev.length === 0
          ? prev
          : prev.map((line) => {
              const fresh = prodRes.find((p) => p.variantId === line.variant.variantId);
              return fresh ? { ...line, variant: fresh } : line;
            })
      );
      setCategories(catRes);
      setCustomers(custRes.items);
      setCurrentShift(shiftRes);
      if (!shiftRes) {
        apiRequest<{ physicalCashBalance: number; suggestedOpeningCash: number }>('/v1/cash-shifts/suggested-opening')
          .then((res) => {
            setStoreCashboxBalance(res.physicalCashBalance);
          })
          .catch(() => {
            setStoreCashboxBalance(null);
          });
      } else {
        setStoreCashboxBalance(shiftRes.storeCashboxBalance ?? shiftRes.summary.expectedCash);
      }
    } catch (err) {
      if (!silent) {
        setApiError(err instanceof ApiError ? err.message : 'Failed to load POS terminal data');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [query, categoryId, canViewCustomers]);

  useEffect(() => {
    loadPosData(false);
  }, [loadPosData]);

  useRealtimeSync({
    events: POS_SYNC_EVENTS,
    onSync: () => loadPosData(true),
  });

  const addToCart = useCallback((item: PosVariantItem) => {
    if (item.availableQty <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.variant.variantId === item.variantId);
      if (existing) {
        if (existing.qty >= item.availableQty) return prev;
        return prev.map((c) =>
          c.variant.variantId === item.variantId ? { ...c, qty: c.qty + 1 } : c
        );
      }
      return [...prev, { variant: item, qty: 1 }];
    });
  }, []);

  const updateQty = (variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.variant.variantId !== variantId) return c;
          const next = c.qty + delta;
          if (next <= 0) return null;
          if (next > c.variant.availableQty) return c;
          return { ...c, qty: next };
        })
        .filter(Boolean) as CartItem[]
    );
  };

  // Preview estimates (authoritative totals always returned by server)
  const estSubtotal = roundMoney(cart.reduce((s, c) => s + c.variant.sellingPrice * c.qty, 0));
  const estDiscount = roundMoney((estSubtotal * Math.min(Math.max(discountPct, 0), 100)) / 100);
  const estVat = roundMoney(
    cart.reduce((s, c) => {
      const lineNet = c.variant.sellingPrice * c.qty * (1 - Math.min(Math.max(discountPct, 0), 100) / 100);
      return s + lineNet * c.variant.taxRate;
    }, 0)
  );
  const estTotal = roundMoney(estSubtotal - estDiscount + estVat);

  const clientObj = customers.find((c) => c.id === selectedClientId);
  const clientPhone = clientObj?.phone;

  const upsertCustomerInList = useCallback((c: PosCustomer) => {
    setCustomers((prev) => {
      const idx = prev.findIndex((x) => x.id === c.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = c;
        return next;
      }
      return [c, ...prev];
    });
  }, []);

  const clearCustomerCapture = useCallback(() => {
    setSelectedClientId('walk-in');
    setCustPhone('');
    setCustName('');
    setCustConsent(true);
    setCustError(null);
  }, []);

  // Debounced live phone lookup so existing customers auto-link as the cashier types
  useEffect(() => {
    if (!canViewCustomers || selectedClientId !== 'walk-in') return;
    const raw = custPhone.trim();
    if (!raw || !normalizeWhatsAppPhone(raw)) {
      setCustLookupBusy(false);
      return;
    }

    let cancelled = false;
    setCustLookupBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ customer: PosCustomer | null }>(
          `/v1/customers/lookup?phone=${encodeURIComponent(raw)}`
        );
        if (cancelled || !res?.customer) return;
        upsertCustomerInList(res.customer);
        setSelectedClientId(res.customer.id);
        setCustName(lang === 'ar' ? res.customer.nameAr : res.customer.name);
        if (res.customer.marketingConsent) setCustConsent(true);
        setCustError(null);
      } catch {
        // Non-blocking lookup; user can still save/create normally
      } finally {
        if (!cancelled) setCustLookupBusy(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [custPhone, selectedClientId, canViewCustomers, lang, upsertCustomerInList]);

  /**
   * Resolves (or registers via /v1/customers/quick) the customer entered in the POS card.
   * Returns `undefined` when walk-in, or throws/sets `custError` if incomplete.
   */
  const resolveCustomerForSale = useCallback(async (): Promise<PosCustomer | null | 'error'> => {
    setCustError(null);

    if (selectedClientId !== 'walk-in' && clientObj) {
      if (custConsent && !clientObj.marketingConsent && canCreateCustomer) {
        const updated = await apiRequest<PosCustomer>('/v1/customers/quick', {
          method: 'POST',
          body: JSON.stringify({
            name: clientObj.name,
            phone: clientObj.phone,
            marketingConsent: true,
          }),
        });
        upsertCustomerInList(updated);
        return updated;
      }
      return clientObj;
    }

    const rawPhone = custPhone.trim();
    const rawName = custName.trim();
    if (!rawPhone && !rawName) return null; // Walk-in customer

    if (!normalizeWhatsAppPhone(rawPhone)) {
      setCustError(
        lang === 'ar'
          ? 'أدخل رقم جوال صحيح (مثال: 01012345678)'
          : 'Enter a valid mobile number (e.g. 01012345678)'
      );
      return 'error';
    }

    if (!rawName && canViewCustomers) {
      try {
        const res = await apiRequest<{ customer: PosCustomer | null }>(
          `/v1/customers/lookup?phone=${encodeURIComponent(rawPhone)}`
        );
        if (res?.customer) {
          upsertCustomerInList(res.customer);
          setSelectedClientId(res.customer.id);
          setCustName(lang === 'ar' ? res.customer.nameAr : res.customer.name);
          return res.customer;
        }
      } catch {
        // Fall through to required name message
      }
    }

    if (!rawName) {
      setCustError(
        lang === 'ar' ? 'أدخل اسم العميل لحفظه مع الفاتورة' : 'Enter customer name to save'
      );
      return 'error';
    }

    if (!canCreateCustomer) {
      setCustError(
        lang === 'ar' ? 'لا تملك صلاحية تسجيل عميل جديد' : 'Missing permission to register clients'
      );
      return 'error';
    }

    const saved = await apiRequest<PosCustomer>('/v1/customers/quick', {
      method: 'POST',
      body: JSON.stringify({
        name: rawName,
        phone: rawPhone,
        marketingConsent: custConsent,
      }),
    });
    upsertCustomerInList(saved);
    setSelectedClientId(saved.id);
    setCustPhone(saved.phone);
    setCustName(lang === 'ar' ? saved.nameAr : saved.name);
    return saved;
  }, [
    selectedClientId,
    clientObj,
    custConsent,
    canCreateCustomer,
    canViewCustomers,
    custPhone,
    custName,
    lang,
    upsertCustomerInList,
  ]);

  const handleQuickSaveCustomer = async () => {
    if (custSaving) return;
    if (!custPhone.trim() && !custName.trim()) {
      setCustError(lang === 'ar' ? 'أدخل رقم الجوال والاسم أولاً' : 'Enter phone and name first');
      return;
    }
    setCustSaving(true);
    try {
      const saved = await resolveCustomerForSale();
      if (saved && saved !== 'error') {
        pushNotification({
          title: 'Client Linked',
          titleAr: 'تم حفظ وربط العميل',
          message: `${lang === 'ar' ? saved.nameAr : saved.name} • ${saved.phone}`,
          messageAr: `${lang === 'ar' ? saved.nameAr : saved.name} • ${saved.phone}`,
          type: 'gold',
        });
      }
    } catch (err) {
      setCustError(err instanceof ApiError ? err.message : 'Failed to save customer');
    } finally {
      setCustSaving(false);
    }
  };

  const handleCheckout = useCallback(async () => {
    if (cart.length === 0 || !currentShift || submitting) return;
    setSubmitting(true);
    setApiError(null);

    try {
      const resolvedCustomer = await resolveCustomerForSale();
      if (resolvedCustomer === 'error') {
        setSubmitting(false);
        return;
      }

      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `pos-${Date.now()}-${Math.random()}`;

      let paymentsPayload: { paymentMethodCode: string; amount: number }[];
      if (paymentMode === 'SPLIT') {
        const cashPart = roundMoney(Number(splitCashAmount) || 0);
        const cardPart = roundMoney(Math.max(0, estTotal - cashPart));
        paymentsPayload = [
          ...(cashPart > 0 ? [{ paymentMethodCode: 'CASH', amount: cashPart }] : []),
          ...(cardPart > 0 ? [{ paymentMethodCode: 'CARD', amount: cardPart }] : []),
        ];
      } else {
        paymentsPayload = [{ paymentMethodCode: paymentMode, amount: estTotal }];
      }

      const createdInvoice = await apiRequest<{
        id: string;
        invoiceNumber: string;
        subtotal: number | string;
        discountTotal: number | string;
        taxTotal: number | string;
        grandTotal: number | string;
        customer?: PosCustomer | null;
        items: { variantId: string; quantity: number; unitPrice: number | string; lineTotal: number | string }[];
      }>('/v1/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          cashShiftId: currentShift.id,
          customerId: resolvedCustomer ? resolvedCustomer.id : undefined,
          discountPercent: discountPct,
          items: cart.map((c) => ({
            variantId: c.variant.variantId,
            quantity: c.qty,
          })),
          payments: paymentsPayload,
        }),
      });

      const previewLines: InvoicePreviewLine[] = createdInvoice.items.map((srvItem) => {
        const match = cart.find((c) => c.variant.variantId === srvItem.variantId);
        return {
          sku: match?.variant.sku ?? 'SKU',
          name: match?.variant.name ?? 'Item',
          nameAr: match?.variant.nameAr ?? 'صنف',
          qty: srvItem.quantity,
          unitPrice: Number(srvItem.unitPrice),
          lineTotal: Number(srvItem.lineTotal),
        };
      });

      const invCustomer = createdInvoice.customer ?? resolvedCustomer;
      const finalClientName = invCustomer
        ? lang === 'ar'
          ? invCustomer.nameAr
          : invCustomer.name
        : t.pos.walkIn;
      const finalClientPhone = invCustomer?.phone ?? clientPhone;

      setInvoiceModal({
        invoiceNo: createdInvoice.invoiceNumber,
        clientName: finalClientName,
        clientPhone: finalClientPhone,
        paymentMethod: paymentMode,
        lines: previewLines,
        subtotal: Number(createdInvoice.subtotal),
        discount: Number(createdInvoice.discountTotal),
        vat: Number(createdInvoice.taxTotal),
        total: Number(createdInvoice.grandTotal),
      });

      setCart([]);
      setDiscountPct(0);
      clearCustomerCapture();
      setSaleBanner(`${t.pos.saleSuccess} (${createdInvoice.invoiceNumber})`);
      pushNotification({
        title: 'Sale Completed',
        titleAr: 'تمت عملية البيع',
        message: `${createdInvoice.invoiceNumber} • ${formatMoney(Number(createdInvoice.grandTotal))}`,
        messageAr: `${createdInvoice.invoiceNumber} • ${formatMoney(Number(createdInvoice.grandTotal))}`,
        type: 'gold',
      });
      await loadPosData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Checkout failed';
      setApiError(msg);
      pushNotification({
        title: 'Checkout Rejected',
        titleAr: 'تم رفض العملية',
        message: msg,
        messageAr: msg,
        type: 'danger',
      });
    } finally {
      setSubmitting(false);
    }
  }, [
    cart,
    currentShift,
    submitting,
    resolveCustomerForSale,
    paymentMode,
    splitCashAmount,
    estTotal,
    discountPct,
    lang,
    clientPhone,
    clearCustomerCapture,
    t.pos.walkIn,
    t.pos.saleSuccess,
    pushNotification,
    formatMoney,
    loadPosData,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        handleCheckout();
      } else if (e.key === 'Escape' && !invoiceModal) {
        setCart([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCheckout, invoiceModal]);

  const handleOpenShift = async () => {
    if (shiftBusy) return;
    setShiftErr(null);
    const carryover = roundMoney(Math.max(0, storeCashboxBalance ?? 0));
    const addedVal = roundMoney(Number(addedOpeningInput) || 0);
    if (addedVal < 0 || Number.isNaN(addedVal)) {
      setShiftErr(lang === 'ar' ? 'أدخل مبلغاً صحيحاً (0 أو أكثر)' : 'Enter a valid non-negative amount');
      return;
    }
    const totalOpening = roundMoney(carryover + addedVal);
    setShiftBusy(true);
    try {
      await apiRequest('/v1/cash-shifts/open', {
        method: 'POST',
        body: JSON.stringify({
          openingCash: totalOpening,
          addedCash: addedVal,
        }),
      });
      setShiftModalOpen(false);
      setAddedOpeningInput('0');
      pushNotification({
        title: 'Shift Opened',
        titleAr: 'تم فتح الوردية بنجاح',
        message: `Opening drawer cash: ${formatMoney(totalOpening)}`,
        messageAr: `العهدة الافتتاحية في الدرج الآن: ${formatMoney(totalOpening)}`,
        type: 'gold',
      });
      await loadPosData();
    } catch (err) {
      setShiftErr(err instanceof ApiError ? err.message : 'Unable to open shift');
    } finally {
      setShiftBusy(false);
    }
  };

  const handleCloseShift = async () => {
    if (!currentShift || shiftBusy) return;
    setShiftErr(null);

    const expected = currentShift.summary.expectedCash;
    const storeBox = currentShift.storeCashboxBalance ?? expected;
    const hasCountedOverride = showVarianceForm && countedInput.trim() !== '';
    const parsedCounted = hasCountedOverride ? roundMoney(Number(countedInput)) : expected;
    if (Number.isNaN(parsedCounted)) {
      setShiftErr(lang === 'ar' ? 'أدخل مبلغ جرد صحيح' : 'Enter a valid counted amount');
      return;
    }

    const variance = roundMoney(parsedCounted - expected);
    if (variance !== 0 && !closeReason.trim()) {
      setShiftErr(
        lang === 'ar'
          ? 'يرجى كتابة سبب العجز أو الزيادة'
          : 'Please enter a reason for the cash variance'
      );
      return;
    }

    const boxAfterVariance = roundMoney(storeBox + variance);
    const maxWithdrawable = roundMoney(Math.max(0, Math.max(parsedCounted, boxAfterVariance)));
    let withdrawAmount = 0;
    if (closeMode === 'WITHDRAW_ALL') {
      withdrawAmount = roundMoney(Math.max(0, boxAfterVariance));
    } else if (closeMode === 'WITHDRAW_PARTIAL') {
      withdrawAmount = roundMoney(Number(withdrawInput) || 0);
      if (Number.isNaN(withdrawAmount) || withdrawAmount < 0 || withdrawAmount > maxWithdrawable) {
        setShiftErr(
          lang === 'ar'
            ? `المبلغ المسحوب يجب أن يكون بين 0 و ${formatMoney(maxWithdrawable)}`
            : `Withdrawal must be between 0 and ${formatMoney(maxWithdrawable)}`
        );
        return;
      }
    }

    setShiftBusy(true);
    try {
      const res = await apiRequest<{
        withdrawnAmount?: number;
        remainingCashboxBalance?: number;
      }>(`/v1/cash-shifts/${currentShift.id}/close`, {
        method: 'POST',
        body: JSON.stringify({
          ...(hasCountedOverride ? { actualCounted: parsedCounted } : {}),
          ...(withdrawAmount > 0
            ? {
                withdrawAmount,
                withdrawReason:
                  lang === 'ar'
                    ? 'سحب نقدية إقفال الوردية'
                    : 'Shift close cash withdrawal',
              }
            : {}),
          ...(closeReason.trim() ? { reason: closeReason.trim() } : {}),
        }),
      });

      setShiftModalOpen(false);
      setCountedInput('');
      setCloseReason('');
      setWithdrawInput('');
      setCloseMode('WITHDRAW_ALL');
      setShowVarianceForm(false);
      setShowMidShiftMove(false);

      const withdrawn = res?.withdrawnAmount ?? withdrawAmount;
      const remaining = res?.remainingCashboxBalance ?? roundMoney(boxAfterVariance - withdrawn);
      pushNotification({
        title: 'Shift Closed',
        titleAr: 'تم إغلاق الوردية بنجاح',
        message:
          withdrawn > 0
            ? `Withdrawn ${formatMoney(withdrawn)} • Cashbox now ${formatMoney(remaining)}`
            : `Cashbox balance: ${formatMoney(remaining)}`,
        messageAr:
          withdrawn > 0
            ? `تم سحب ${formatMoney(withdrawn)} • رصيد الصندوق الآن ${formatMoney(remaining)}`
            : `رصيد الصندوق الآن ${formatMoney(remaining)}`,
        type: 'gold',
      });
      await loadPosData();
    } catch (err) {
      setShiftErr(err instanceof ApiError ? err.message : 'Unable to close shift');
    } finally {
      setShiftBusy(false);
    }
  };

  const handleCashMovement = async () => {
    if (!currentShift || shiftBusy) return;
    setShiftErr(null);
    const amt = roundMoney(Number(cashMoveAmt) || 0);
    if (amt <= 0) {
      setShiftErr(lang === 'ar' ? 'أدخل مبلغاً أكبر من صفر' : 'Enter an amount greater than 0');
      return;
    }
    if (!cashMoveReason.trim()) {
      setShiftErr(lang === 'ar' ? 'أدخل سبب الحركة النقدية' : 'Enter a reason for the cash movement');
      return;
    }
    setShiftBusy(true);
    try {
      await apiRequest(`/v1/cash-shifts/${currentShift.id}/movements`, {
        method: 'POST',
        body: JSON.stringify({
          type: cashMoveDir,
          amount: amt,
          reason: cashMoveReason.trim(),
        }),
      });
      setCashMoveAmt('');
      setCashMoveReason('');
      setShowMidShiftMove(false);
      pushNotification({
        title: 'Cash Movement Saved',
        titleAr: 'تم تسجيل الحركة النقدية',
        message: `${cashMoveDir === 'CASH_IN' ? '+' : '-'}${formatMoney(amt)}`,
        messageAr: `${cashMoveDir === 'CASH_IN' ? 'إيداع' : 'سحب'} ${formatMoney(amt)}`,
        type: 'gold',
      });
      await loadPosData();
    } catch (err) {
      setShiftErr(err instanceof ApiError ? err.message : 'Failed to record cash movement');
    } finally {
      setShiftBusy(false);
    }
  };

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.pos.title}
        subtitle={t.pos.subtitle}
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {saleBanner && (
              <Badge tone="success">
                <CheckCircle2 size={13} />
                {saleBanner}
              </Badge>
            )}
            <Button
              variant="glass"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={() => loadPosData(false)}
              disabled={loading}
              aria-label={t.common.refresh}
            >
              {t.common.refresh}
            </Button>
            <Button
              variant={currentShift ? 'glass' : 'danger'}
              size="sm"
              icon={currentShift ? <LockOpen size={14} /> : <Lock size={14} />}
              onClick={() => {
                setShiftErr(null);
                setAddedOpeningInput('0');
                setCloseMode('WITHDRAW_ALL');
                setWithdrawInput('');
                setCountedInput('');
                setCloseReason('');
                setShowVarianceForm(false);
                setShowMidShiftMove(false);
                setShiftModalOpen(true);
                loadPosData(true);
              }}
            >
              {lang === 'ar'
                ? currentShift
                  ? 'الصندوق مفتوح'
                  : 'افتح الوردية'
                : currentShift
                ? 'Register Open'
                : 'Open Shift'}
            </Button>
          </div>
        }
      />

      {apiError && (
        <div
          className="glass-panel"
          style={{ padding: 12, borderColor: 'var(--status-danger)', color: 'var(--status-danger)', fontSize: 13 }}
        >
          {apiError}
        </div>
      )}

      <div className="two-col-grid" style={{ alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="glass-panel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onClear={query ? () => setQuery('') : undefined}
              placeholder={t.pos.scanPlaceholder}
              icon={<Search size={15} />}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <Button
                size="sm"
                variant={categoryId === 'all' ? 'primary' : 'ghost'}
                onClick={() => setCategoryId('all')}
              >
                {t.products.categories.all}
              </Button>
              {categories.slice(0, 6).map((c) => (
                <Button
                  key={c.id}
                  size="sm"
                  variant={categoryId === c.id ? 'primary' : 'ghost'}
                  onClick={() => setCategoryId(c.id)}
                >
                  {lang === 'ar' ? c.nameAr : c.name}
                </Button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="glass-panel">
              <TableSkeleton rows={4} cols={3} />
            </div>
          ) : catalog.length === 0 ? (
            <div className="glass-panel">
              <EmptyState
                title={t.common.noResults}
                description={t.common.noResultsDesc}
                actionLabel={t.common.resetFilters}
                onAction={() => {
                  setQuery('');
                  setCategoryId('all');
                }}
              />
            </div>
          ) : (
            <div className="products-grid">
              {catalog.map((item) => {
                const out = item.availableQty <= 0;
                const cartLine = cart.find((c) => c.variant.variantId === item.variantId);
                const inCartQty = cartLine?.qty ?? 0;
                const imgSrc = resolveProductImage(item.imageUrl, item.category.code);
                const dotColor = out
                  ? '#EF4444'
                  : item.availableQty <= 3
                    ? '#F59E0B'
                    : '#22C55E';

                return (
                  <div
                    key={item.variantId}
                    className={`glass-panel ecommerce-card${inCartQty > 0 ? ' ecommerce-card-in-cart' : ''}${out ? ' ecommerce-card-out' : ''}`}
                    onClick={() => !out && addToCart(item)}
                  >
                    <div className="ecommerce-media">
                      <img
                        src={imgSrc}
                        alt={lang === 'ar' ? item.nameAr : item.name}
                        className="ecommerce-img"
                        loading="lazy"
                      />
                      <div className="ecommerce-media-scrim" />

                      <div className="ecommerce-badge-row">
                        <span className="ecommerce-glass-pill">
                          <span
                            className="ecommerce-glass-dot"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="tabular-nums">
                            {out
                              ? lang === 'ar'
                                ? 'نفذت الكمية'
                                : 'Out of Stock'
                              : `${item.availableQty} ${t.pos.stockLeft}`}
                          </span>
                        </span>

                        {inCartQty > 0 && (
                          <span className="ecommerce-bag-pill tabular-nums">
                            <ShoppingBag size={11} />
                            ×{inCartQty}
                          </span>
                        )}
                      </div>

                      <span className="ecommerce-cat-pill">
                        {lang === 'ar' ? item.category.nameAr : item.category.name}
                      </span>
                    </div>

                    <div className="ecommerce-body">
                      <div className="ecommerce-meta">
                        <span className="tabular-nums">{item.sku}</span>
                        {item.brand?.name && (
                          <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                            {item.brand.name}
                          </span>
                        )}
                      </div>

                      <div className="ecommerce-title">
                        {lang === 'ar' ? item.nameAr : item.name}
                      </div>

                      <div className="ecommerce-variant">
                        {lang === 'ar' ? item.variantNameAr : item.variantName}
                      </div>

                      <div className="ecommerce-footer">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className="tabular-nums ecommerce-price">
                              {formatMoney(item.sellingPrice)}
                            </span>
                            {item.activeOffer && (
                              <Badge tone="gold" dot={false}>
                                -{Math.round(item.activeOffer.discountPercent ?? 0)}%
                              </Badge>
                            )}
                          </div>
                          {item.activeOffer && item.originalPrice && (
                            <span
                              className="tabular-nums"
                              style={{ fontSize: 11, color: 'var(--text-muted)', textDecoration: 'line-through' }}
                            >
                              {formatMoney(item.originalPrice)}
                            </span>
                          )}
                        </div>

                        {inCartQty > 0 ? (
                          <div
                            className="ecommerce-qty-stepper"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="ecommerce-stepper-btn"
                              aria-label={lang === 'ar' ? 'إنقاص الكمية' : 'Decrease quantity'}
                              onClick={() => updateQty(item.variantId, -1)}
                            >
                              <Minus size={13} />
                            </button>
                            <span className="tabular-nums ecommerce-stepper-count">
                              {inCartQty}
                            </span>
                            <button
                              type="button"
                              className="ecommerce-stepper-btn"
                              aria-label={lang === 'ar' ? 'زيادة الكمية' : 'Increase quantity'}
                              disabled={inCartQty >= item.availableQty}
                              onClick={() => updateQty(item.variantId, 1)}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="glass"
                            disabled={out}
                            icon={<Plus size={13} />}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!out) addToCart(item);
                            }}
                          >
                            {lang === 'ar' ? 'إضافة' : 'Add'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div
          className="glass-panel"
          style={{
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            position: 'sticky',
            top: 86,
            borderColor: 'var(--border-gold)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShoppingBag size={18} className="gold-accent" />
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{t.pos.cartTitle}</h3>
            </div>
            <Badge tone="gold">{cart.reduce((s, l) => s + l.qty, 0)}</Badge>
          </div>

          <div
            className="recessed-glass"
            style={{
              padding: 14,
              borderRadius: 14,
              borderColor: selectedClientId !== 'walk-in' ? 'var(--border-gold)' : 'var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                {selectedClientId !== 'walk-in' ? (
                  <UserCheck size={14} className="gold-accent" />
                ) : (
                  <UserPlus size={14} className="gold-accent" />
                )}
                {lang === 'ar' ? 'بيانات العميل (للفاتورة والعروض)' : 'Customer (Invoice & Offers)'}
              </span>
              {(selectedClientId !== 'walk-in' || custPhone || custName) && (
                <button
                  type="button"
                  onClick={clearCustomerCapture}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    color: 'var(--text-muted)',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '2px 4px',
                  }}
                >
                  <X size={12} />
                  {t.pos.walkIn}
                </button>
              )}
            </div>

            {customers.length > 0 && (
              <Select
                value={selectedClientId}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id === 'walk-in') {
                    clearCustomerCapture();
                    return;
                  }
                  const picked = customers.find((c) => c.id === id);
                  setSelectedClientId(id);
                  if (picked) {
                    setCustPhone(picked.phone);
                    setCustName(lang === 'ar' ? picked.nameAr : picked.name);
                    setCustConsent(picked.marketingConsent ?? true);
                  }
                  setCustError(null);
                }}
                options={[
                  { value: 'walk-in', label: `${t.pos.walkIn} (${lang === 'ar' ? 'أو أدخل بالأسفل' : 'or enter below'})` },
                  ...customers.map((c) => ({
                    value: c.id,
                    label: `${lang === 'ar' ? c.nameAr : c.name} — ${c.phone}`,
                  })),
                ]}
              />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Input
                label={lang === 'ar' ? 'رقم الجوال' : 'Mobile'}
                type="tel"
                inputMode="tel"
                dir="ltr"
                placeholder="01012345678"
                value={custPhone}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustPhone(val);
                  setCustError(null);
                  if (selectedClientId !== 'walk-in' && clientObj) {
                    const typedNorm = normalizeWhatsAppPhone(val);
                    const curNorm = normalizeWhatsAppPhone(clientObj.phone);
                    if (!typedNorm || typedNorm !== curNorm) {
                      setSelectedClientId('walk-in');
                    }
                  }
                }}
              />
              <Input
                label={lang === 'ar' ? 'اسم العميل' : 'Client Name'}
                placeholder={lang === 'ar' ? 'الاسم...' : 'Name...'}
                value={custName}
                readOnly={selectedClientId !== 'walk-in'}
                onChange={(e) => {
                  setCustName(e.target.value);
                  setCustError(null);
                }}
              />
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={custConsent}
                disabled={Boolean(clientObj?.marketingConsent)}
                onChange={(e) => setCustConsent(e.target.checked)}
              />
              <span>
                {lang === 'ar'
                  ? 'موافقة على استلام العروض والخصومات (واتساب)'
                  : 'Opt-in to receive offers & discounts (WhatsApp)'}
              </span>
            </label>

            {custError && <div className="field-error" style={{ fontSize: 11.5 }}>{custError}</div>}

            {selectedClientId !== 'walk-in' && clientObj ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Badge tone="success">
                  {lang === 'ar'
                    ? `مسجل${clientObj.visitsCount ? ` • ${clientObj.visitsCount} زيارة` : ''}`
                    : `Registered${clientObj.visitsCount ? ` • ${clientObj.visitsCount} visits` : ''}`}
                </Badge>
                {custConsent && !clientObj.marketingConsent && canCreateCustomer && (
                  <Button
                    type="button"
                    variant="glass"
                    size="sm"
                    disabled={custSaving}
                    onClick={handleQuickSaveCustomer}
                  >
                    {lang === 'ar' ? 'تفعيل العروض' : 'Enable Offers'}
                  </Button>
                )}
              </div>
            ) : (custPhone.trim() || custName.trim()) ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {custLookupBusy
                    ? lang === 'ar'
                      ? 'جاري البحث...'
                      : 'Looking up...'
                    : lang === 'ar'
                      ? 'سيُحفظ تلقائياً عند إتمام البيع'
                      : 'Auto-saved on checkout'}
                </span>
                {canCreateCustomer && (
                  <Button
                    type="button"
                    variant="glass"
                    size="sm"
                    disabled={custSaving}
                    onClick={handleQuickSaveCustomer}
                  >
                    {custSaving ? t.common.loading : lang === 'ar' ? 'حفظ الآن' : 'Save Client'}
                  </Button>
                )}
              </div>
            ) : null}
          </div>

          {cart.length === 0 ? (
            <EmptyState
              title={t.pos.emptyCart}
              description={t.pos.emptyCartDesc}
              icon={<ShoppingBag size={20} />}
            />
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 260, overflowY: 'auto' }}>
                {cart.map((line) => {
                  const thumbSrc = resolveProductImage(
                    line.variant.imageUrl,
                    line.variant.category.code
                  );
                  return (
                    <div key={line.variant.variantId} className="ecommerce-cart-row">
                      <img
                        src={thumbSrc}
                        alt={lang === 'ar' ? line.variant.nameAr : line.variant.name}
                        className="ecommerce-cart-thumb"
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {lang === 'ar' ? line.variant.nameAr : line.variant.name}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--gold-primary)', fontWeight: 700 }}>
                          {formatMoney(roundMoney(line.variant.sellingPrice * line.qty))}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                          {formatMoney(line.variant.sellingPrice)} × {line.qty}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Button variant="glass" size="sm" onClick={() => updateQty(line.variant.variantId, -1)} style={{ padding: '0 8px' }}>
                          <Minus size={13} />
                        </Button>
                        <span className="tabular-nums" style={{ minWidth: 20, textAlign: 'center', fontWeight: 700 }}>
                          {line.qty}
                        </span>
                        <Button
                          variant="glass"
                          size="sm"
                          disabled={line.qty >= line.variant.availableQty}
                          onClick={() => updateQty(line.variant.variantId, 1)}
                          style={{ padding: '0 8px' }}
                        >
                          <Plus size={13} />
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => updateQty(line.variant.variantId, -line.qty)}
                          style={{ padding: '0 8px' }}
                          aria-label={lang === 'ar' ? 'إزالة من السلة' : 'Remove from bag'}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <Input
                label={`${t.common.discount} (%)`}
                type="number"
                min={0}
                max={100}
                value={discountPct}
                onChange={(e) => setDiscountPct(Number(e.target.value) || 0)}
              />

              <div>
                <div className="field-label" style={{ marginBottom: 6 }}>
                  {t.pos.paymentMethod}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {(
                    [
                      { id: 'CASH', label: t.pos.cash, icon: <Banknote size={14} /> },
                      { id: 'CARD', label: t.pos.card, icon: <CreditCard size={14} /> },
                      { id: 'INSTAPAY', label: t.pos.instapay, icon: <Smartphone size={14} /> },
                      { id: 'E_WALLET', label: t.pos.eWallet, icon: <Wallet size={14} /> },
                      { id: 'APPLE_PAY', label: t.pos.applePay, icon: <Smartphone size={14} /> },
                      { id: 'SPLIT', label: t.pos.split, icon: <Split size={14} /> },
                    ] as const
                  ).map((m) => (
                    <Button
                      key={m.id}
                      size="sm"
                      variant={paymentMode === m.id ? 'primary' : 'glass'}
                      icon={m.icon}
                      onClick={() => setPaymentMode(m.id)}
                    >
                      {m.label}
                    </Button>
                  ))}
                </div>
              </div>

              {paymentMode === 'SPLIT' && (
                <Input
                  label={lang === 'ar' ? 'المبلغ النقدي (الباقي بطاقة)' : 'Cash Amount (Remainder by Card)'}
                  type="number"
                  min={0}
                  max={estTotal}
                  value={splitCashAmount}
                  onChange={(e) => setSplitCashAmount(e.target.value)}
                />
              )}

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  paddingTop: 12,
                  borderTop: '1px solid var(--border-subtle)',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{t.common.subtotal}</span>
                  <span className="tabular-nums">{formatMoney(estSubtotal)}</span>
                </div>
                {estDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--status-success)' }}>
                    <span>{t.common.discount}</span>
                    <span className="tabular-nums">-{formatMoney(estDiscount)}</span>
                  </div>
                )}
                {(estVat > 0 || cart.some((c) => c.variant.taxRate > 0)) && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>{t.common.tax}</span>
                    <span className="tabular-nums">{formatMoney(estVat)}</span>
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 17,
                    fontWeight: 700,
                    paddingTop: 8,
                    color: 'var(--gold-primary)',
                  }}
                >
                  <span>{t.common.total}</span>
                  <span className="tabular-nums">{formatMoney(estTotal)}</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="danger" size="md" icon={<Trash2 size={15} />} onClick={() => setCart([])} style={{ width: '100%' }}>
                  {t.pos.clearCart}
                </Button>
              </div>
              <Button
                variant="primary"
                size="lg"
                disabled={!currentShift || submitting}
                onClick={handleCheckout}
              >
                {submitting ? t.common.loading : t.pos.checkout}
              </Button>
            </>
          )}
        </div>
      </div>

      {invoiceModal && (
        <InvoicePreviewModal
          open={true}
          onClose={() => setInvoiceModal(null)}
          invoiceNo={invoiceModal.invoiceNo}
          clientName={invoiceModal.clientName}
          clientPhone={invoiceModal.clientPhone}
          paymentMethod={invoiceModal.paymentMethod}
          lines={invoiceModal.lines}
          subtotal={invoiceModal.subtotal}
          vat={invoiceModal.vat}
          discount={invoiceModal.discount}
          total={invoiceModal.total}
        />
      )}

      <Modal
        open={shiftModalOpen}
        onClose={() => !shiftBusy && setShiftModalOpen(false)}
        title={
          currentShift
            ? lang === 'ar'
              ? 'إقفال وردية الصندوق'
              : 'Close Cash Shift'
            : lang === 'ar'
            ? 'فتح وردية الصندوق'
            : 'Open Cash Shift'
        }
        maxWidth={500}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {shiftErr && <div className="field-error">{shiftErr}</div>}

          {currentShift ? (() => {
            const expectedShiftCash = currentShift.summary.expectedCash;
            const storeBox = currentShift.storeCashboxBalance ?? expectedShiftCash;
            const boxMatchesShift = Math.abs(roundMoney(storeBox - expectedShiftCash)) < 0.01;
            const hasOverride =
              showVarianceForm && countedInput.trim() !== '' && !Number.isNaN(Number(countedInput));
            const effectiveCounted = hasOverride ? roundMoney(Number(countedInput)) : expectedShiftCash;
            const variance = roundMoney(effectiveCounted - expectedShiftCash);
            const boxAfterVariance = roundMoney(storeBox + variance);
            const effectiveWithdraw =
              closeMode === 'WITHDRAW_ALL'
                ? roundMoney(Math.max(0, boxAfterVariance))
                : closeMode === 'WITHDRAW_PARTIAL'
                ? roundMoney(Math.max(0, Number(withdrawInput) || 0))
                : 0;
            const remainingBox = roundMoney(boxAfterVariance - effectiveWithdraw);

            return (
              <>
                <div
                  className="recessed-glass"
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '8px 12px',
                    fontSize: 13,
                  }}
                >
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? 'الافتتاحي' : 'Opening'}:
                    </span>{' '}
                    <strong className="tabular-nums">{formatMoney(currentShift.summary.openingCash)}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? 'مبيعات نقدية' : 'Cash Sales'}:
                    </span>{' '}
                    <strong className="tabular-nums">{formatMoney(currentShift.summary.cashSales)}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? 'إيداع نقدي' : 'Cash In'}:
                    </span>{' '}
                    <strong className="tabular-nums">{formatMoney(currentShift.summary.cashIn)}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? 'مرتجعات نقدية' : 'Cash Refunds'}:
                    </span>{' '}
                    <strong className="tabular-nums">{formatMoney(currentShift.summary.cashRefunds)}</strong>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? 'مصروفات وسحوبات نقدية' : 'Cash Payouts / Out'}:
                    </span>{' '}
                    <strong className="tabular-nums">{formatMoney(currentShift.summary.cashOut)}</strong>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'rgba(212, 175, 55, 0.08)',
                    border: '1px solid var(--border-gold)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 15,
                      fontWeight: 700,
                      color: 'var(--gold-primary)',
                    }}
                  >
                    <span>
                      {lang === 'ar' ? 'المبلغ الموجود في الصندوق الآن' : 'Current Cash in Drawer'}
                    </span>
                    <span className="tabular-nums">{formatMoney(storeBox)}</span>
                  </div>
                  {!boxMatchesShift && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {lang === 'ar'
                        ? `صافي الوردية الحالية فقط: ${formatMoney(expectedShiftCash)} • إجمالي الصندوق بالداشبورد: ${formatMoney(storeBox)}`
                        : `This shift net: ${formatMoney(expectedShiftCash)} • Store cashbox total: ${formatMoney(storeBox)}`}
                    </div>
                  )}
                </div>

                {/* Simple Boutique Closing Action */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                    {lang === 'ar' ? 'ماذا ستفعل بالنقدية عند إقفال الوردية؟' : 'Closing Cash Action'}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
                    {(
                      [
                        {
                          id: 'WITHDRAW_ALL',
                          label:
                            lang === 'ar'
                              ? 'سحب كامل المبلغ وتصفير الصندوق (الأسهل يومياً)'
                              : 'Withdraw All & Zero Drawer',
                        },
                        {
                          id: 'WITHDRAW_PARTIAL',
                          label:
                            lang === 'ar'
                              ? 'سحب جزء وترك باقي في الدرج'
                              : 'Withdraw Partial & Keep Float',
                        },
                        {
                          id: 'KEEP_ALL',
                          label:
                            lang === 'ar'
                              ? 'إغلاق بدون سحب (ترك الفلوس في الدرج)'
                              : 'Close Without Withdrawal',
                        },
                      ] as const
                    ).map((opt) => (
                      <Button
                        key={opt.id}
                        type="button"
                        size="sm"
                        variant={closeMode === opt.id ? 'primary' : 'glass'}
                        onClick={() => {
                          setCloseMode(opt.id);
                          setShiftErr(null);
                        }}
                        style={{ justifyContent: 'flex-start' }}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>

                  {closeMode === 'WITHDRAW_PARTIAL' && (
                    <Input
                      label={lang === 'ar' ? 'المبلغ المسحوب من الصندوق (ج.م)' : 'Amount to Withdraw (EGP)'}
                      type="number"
                      min={0}
                      max={Math.max(0, Math.max(effectiveCounted, boxAfterVariance))}
                      value={withdrawInput}
                      onChange={(e) => setWithdrawInput(e.target.value)}
                      placeholder={String(Math.max(0, boxAfterVariance))}
                    />
                  )}
                </div>

                {/* Clear Result Preview */}
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(16, 185, 129, 0.08)',
                    border: '1px solid rgba(16, 185, 129, 0.28)',
                    fontSize: 12.5,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{lang === 'ar' ? 'سيتم سحبه من الصندوق عند الإقفال:' : 'Withdrawn at close:'}</span>
                    <strong className="tabular-nums">{formatMoney(effectiveWithdraw)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{lang === 'ar' ? 'رصيد الصندوق بالداشبورد بعد الإقفال:' : 'Cashbox balance after close:'}</span>
                    <strong className="tabular-nums" style={{ color: 'var(--gold-primary)' }}>
                      {formatMoney(remainingBox)}
                    </strong>
                  </div>
                </div>

                {/* Optional Secondary Tools (Collapsed by default for simplicity) */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={<ArrowDownUp size={13} />}
                    onClick={() => setShowMidShiftMove((v) => !v)}
                  >
                    {lang === 'ar'
                      ? showMidShiftMove
                        ? 'إخفاء حركة أثناء الوردية'
                        : 'إيداع / سحب أثناء الوردية'
                      : showMidShiftMove
                      ? 'Hide Mid-Shift Move'
                      : 'Mid-Shift Cash In/Out'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setShowVarianceForm((v) => {
                        if (v) {
                          setCountedInput('');
                          setCloseReason('');
                        }
                        return !v;
                      });
                    }}
                  >
                    {lang === 'ar'
                      ? showVarianceForm
                        ? 'إلغاء تسجيل فرق جرد'
                        : 'يوجد عجز أو زيادة في الدرج؟'
                      : showVarianceForm
                      ? 'Cancel Variance Entry'
                      : 'Report Shortage / Overage?'}
                  </Button>
                </div>

                {showMidShiftMove && (
                  <div
                    className="recessed-glass"
                    style={{ padding: 12, borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {lang === 'ar' ? 'حركة نقدية أثناء الوردية (تُحفظ فوراً)' : 'Mid-Shift Cash Movement'}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <Select
                        value={cashMoveDir}
                        onChange={(e) => setCashMoveDir(e.target.value as 'CASH_IN' | 'CASH_OUT')}
                        options={[
                          { value: 'CASH_OUT', label: lang === 'ar' ? 'سحب نقدي' : 'Cash Out' },
                          { value: 'CASH_IN', label: lang === 'ar' ? 'إيداع نقدي' : 'Cash In' },
                        ]}
                      />
                      <Input
                        type="number"
                        min={0}
                        placeholder={lang === 'ar' ? 'المبلغ' : 'Amount'}
                        value={cashMoveAmt}
                        onChange={(e) => setCashMoveAmt(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <Input
                        placeholder={lang === 'ar' ? 'السبب (مثال: مصروف نثري / تصحيح)' : 'Reason'}
                        value={cashMoveReason}
                        onChange={(e) => setCashMoveReason(e.target.value)}
                      />
                      <Button variant="glass" size="sm" disabled={shiftBusy} onClick={handleCashMovement}>
                        {t.common.save}
                      </Button>
                    </div>
                  </div>
                )}

                {showVarianceForm && (
                  <div
                    className="recessed-glass"
                    style={{ padding: 12, borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
                  >
                    <Input
                      label={
                        lang === 'ar'
                          ? `النقدية الفعلية المعدودة للوردية (المتوقع: ${formatMoney(expectedShiftCash)})`
                          : `Actual Counted Shift Cash (Expected: ${formatMoney(expectedShiftCash)})`
                      }
                      type="number"
                      value={countedInput}
                      onChange={(e) => setCountedInput(e.target.value)}
                      placeholder={String(expectedShiftCash)}
                    />
                    {variance !== 0 && (
                      <div
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'rgba(217, 119, 6, 0.1)',
                          border: '1px solid rgba(217, 119, 6, 0.35)',
                          fontSize: 12,
                        }}
                      >
                        {lang === 'ar'
                          ? `سيتم تسجيل ${variance > 0 ? 'زيادة' : 'عجز'} بقيمة ${formatMoney(Math.abs(variance))} على رصيد الصندوق.`
                          : `Will post a ${variance > 0 ? 'CASH_IN overage' : 'CASH_OUT shortage'} of ${formatMoney(Math.abs(variance))}.`}
                      </div>
                    )}
                    <Input
                      label={lang === 'ar' ? 'سبب العجز / الزيادة' : 'Variance Reason'}
                      value={closeReason}
                      onChange={(e) => setCloseReason(e.target.value)}
                    />
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
                  <Button variant="glass" disabled={shiftBusy} onClick={() => setShiftModalOpen(false)}>
                    {t.common.close}
                  </Button>
                  <Button variant="danger" disabled={shiftBusy} onClick={handleCloseShift}>
                    {shiftBusy
                      ? t.common.loading
                      : lang === 'ar'
                      ? closeMode === 'WITHDRAW_ALL'
                        ? 'سحب وتصفير وإغلاق الوردية'
                        : 'إغلاق الوردية'
                      : closeMode === 'WITHDRAW_ALL'
                      ? 'Withdraw & Close Shift'
                      : 'Close Shift'}
                  </Button>
                </div>
              </>
            );
          })() : (() => {
            const carryover = roundMoney(Math.max(0, storeCashboxBalance ?? 0));
            const addedVal = roundMoney(Math.max(0, Number(addedOpeningInput) || 0));
            const totalOpening = roundMoney(carryover + addedVal);

            return (
              <>
                {carryover > 0 ? (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(212, 175, 55, 0.09)',
                      border: '1px solid var(--border-gold)',
                      fontSize: 12.5,
                      lineHeight: 1.5,
                    }}
                  >
                    {lang === 'ar'
                      ? `يوجد رصيد متبقي حالياً في الصندوق: ${formatMoney(carryover)} — سيتم استلامه تلقائياً في الوردية بدون أي ازدواجية.`
                      : `Existing cashbox balance: ${formatMoney(carryover)} — carried over automatically with no duplication.`}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'rgba(16, 185, 129, 0.08)',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      fontSize: 12.5,
                      lineHeight: 1.5,
                    }}
                  >
                    {lang === 'ar'
                      ? 'الصندوق مصفّر الآن (٠٫٠٠ ج.م). اكتب المبلغ اللي هتحطه في الدرج الصبح (أو اتركه 0) وهيتثبت في الوردية والداشبورد.'
                      : 'Cashbox is currently 0.00 EGP. Enter any cash you place in the drawer now (or leave 0).'}
                  </div>
                )}

                <Input
                  label={
                    carryover > 0
                      ? lang === 'ar'
                        ? 'مبلغ إضافي جديد هتحطه في الدرج الآن (اختياري)'
                        : 'Extra Cash Added to Drawer Now (Optional)'
                      : lang === 'ar'
                      ? 'العهدة الافتتاحية اللي هتحطها في الدرج الآن (ج.م)'
                      : 'Opening Cash Put in Drawer Now (EGP)'
                  }
                  type="number"
                  min={0}
                  value={addedOpeningInput}
                  onChange={(e) => setAddedOpeningInput(e.target.value)}
                />

                {carryover === 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[0, 500, 1000, 2000].map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        size="sm"
                        variant={addedVal === preset ? 'primary' : 'glass'}
                        onClick={() => setAddedOpeningInput(String(preset))}
                      >
                        {preset === 0
                          ? lang === 'ar'
                            ? '0 (بدون عهدة)'
                            : '0 (Empty)'
                          : formatMoney(preset)}
                      </Button>
                    ))}
                  </div>
                )}

                <div
                  className="recessed-glass"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 13.5,
                    fontWeight: 700,
                  }}
                >
                  <span>{lang === 'ar' ? 'رصيد الدرج والصندوق عند الفتح:' : 'Opening Drawer & Cashbox:'}</span>
                  <span className="tabular-nums" style={{ color: 'var(--gold-primary)' }}>
                    {formatMoney(totalOpening)}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <Button variant="glass" disabled={shiftBusy} onClick={() => setShiftModalOpen(false)}>
                    {t.common.cancel}
                  </Button>
                  <Button variant="primary" disabled={shiftBusy} onClick={handleOpenShift}>
                    {shiftBusy
                      ? t.common.loading
                      : lang === 'ar'
                      ? 'فتح الوردية'
                      : 'Open Shift'}
                  </Button>
                </div>
              </>
            );
          })()}
        </div>
      </Modal>
    </div>
  );
};
