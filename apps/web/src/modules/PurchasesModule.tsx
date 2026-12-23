import React, { useState, useEffect, useCallback } from 'react';
import { Plus, PackageCheck, CheckCircle2, XCircle, Send, FileText, CreditCard, Pencil, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Input, Select } from '../components/ui/Input';
import { apiRequest, ApiError } from '../services/apiClient';
import { formatLocalizedDate, formatStatusLabel } from '../utils/i18nFormatters';

interface ApiPOItem {
  id: string;
  variantId: string | null;
  customItemName?: string | null;
  orderedQty: number;
  receivedQty: number;
  unitCost: string | number;
  variant?: { sku: string; product: { name: string; nameAr: string } } | null;
}

interface ApiPurchaseOrder {
  id: string;
  poNumber: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PARTIALLY_RECEIVED' | 'FULLY_RECEIVED' | 'CANCELLED';
  paymentType?: 'CASH' | 'CREDIT';
  paymentSource?: 'CASH' | 'BANK' | null;
  totalCost: string | number;
  eta: string | null;
  supplier: { id: string; name: string; nameAr: string };
  items: ApiPOItem[];
}

interface ApiPurchaseInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  totalAmount: string | number;
  paidAmount: string | number;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  supplier: { id: string; name: string; nameAr: string };
  purchaseOrder?: { id: string; poNumber: string } | null;
}

interface ApiSupplierOption {
  id: string;
  name: string;
  nameAr: string;
}

interface ApiProductOption {
  id: string;
  name: string;
  nameAr: string;
  purchaseCost: string | number;
  variants: { id: string; sku: string }[];
}

interface ReceiveLineState {
  purchaseOrderItemId: string;
  sku: string;
  label: string;
  remaining: number;
  acceptedQty: string;
  damagedQty: string;
}

export const PurchasesModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification, globalSearch, setGlobalSearch } = useApp();
  const { user, hasPermission } = useAuth();
  const isOwnerOrSuperAdmin = Boolean(
    user?.roles?.includes('OWNER') || user?.roles?.includes('SUPER_ADMIN')
  );

  const [tab, setTab] = useState<'orders' | 'invoices'>('orders');
  const [orders, setOrders] = useState<ApiPurchaseOrder[]>([]);
  const [invoices, setInvoices] = useState<ApiPurchaseInvoice[]>([]);
  const [suppliers, setSuppliers] = useState<ApiSupplierOption[]>([]);
  const [products, setProducts] = useState<ApiProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState(globalSearch);

  // Create / Edit PO state
  const [createOpen, setCreateOpen] = useState(false);
  const [editingPO, setEditingPO] = useState<ApiPurchaseOrder | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const [itemMode, setItemMode] = useState<'catalog' | 'manual'>('catalog');
  const [variantId, setVariantId] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [orderedQty, setOrderedQty] = useState('1');
  const [lineTotal, setLineTotal] = useState('');
  const [paymentType, setPaymentType] = useState<'CASH' | 'CREDIT'>('CREDIT');
  const [poPaymentSource, setPoPaymentSource] = useState<'CASH' | 'BANK'>('CASH');
  const [formErr, setFormErr] = useState<string | null>(null);

  // Goods Receipt modal state (multi-line)
  const [receivePO, setReceivePO] = useState<ApiPurchaseOrder | null>(null);
  const [receiveLines, setReceiveLines] = useState<ReceiveLineState[]>([]);
  const [freightCost, setFreightCost] = useState('0');
  const [receiveErr, setReceiveErr] = useState<string | null>(null);

  // Register Supplier Invoice modal state
  const [invoicePO, setInvoicePO] = useState<ApiPurchaseOrder | null>(null);
  const [invNumber, setInvNumber] = useState('');
  const [invSubtotal, setInvSubtotal] = useState('');
  const [invTax, setInvTax] = useState('0');
  const [invDueDate, setInvDueDate] = useState('');
  const [invConfirmPayment, setInvConfirmPayment] = useState(false);
  const [invPaymentSource, setInvPaymentSource] = useState<'CASH' | 'BANK'>('CASH');
  const [invPaymentRef, setInvPaymentRef] = useState('');
  const [invIdempotencyKey, setInvIdempotencyKey] = useState('');
  const [invSubmitting, setInvSubmitting] = useState(false);
  const [invErr, setInvErr] = useState<string | null>(null);

  // Supplier Payment modal state
  const [payInvoice, setPayInvoice] = useState<ApiPurchaseInvoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'BANK_TRANSFER'>('BANK_TRANSFER');
  const [payReference, setPayReference] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payErr, setPayErr] = useState<string | null>(null);

  // Delete confirmation targets
  const [deletePO, setDeletePO] = useState<ApiPurchaseOrder | null>(null);
  const [deleteInvoice, setDeleteInvoice] = useState<ApiPurchaseInvoice | null>(null);

  useEffect(() => {
    if (globalSearch) {
      setSearch(globalSearch);
      setGlobalSearch('');
    }
  }, [globalSearch, setGlobalSearch]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const [poRes, supRes, prodRes, invRes] = await Promise.all([
        apiRequest<{ items: ApiPurchaseOrder[] }>(`/v1/purchases${qs}`),
        apiRequest<{ items: ApiSupplierOption[] }>('/v1/suppliers?limit=100'),
        apiRequest<{ items: ApiProductOption[] }>('/v1/products?limit=100'),
        apiRequest<ApiPurchaseInvoice[]>('/v1/purchase-invoices').catch(() => [] as ApiPurchaseInvoice[]),
      ]);
      setOrders(poRes.items);
      setSuppliers(supRes.items);
      setProducts(prodRes.items);
      setInvoices(Array.isArray(invRes) ? invRes : []);
      if (!supplierId && supRes.items[0]) setSupplierId(supRes.items[0].id);
      if (!variantId && prodRes.items[0]?.variants[0]) {
        setVariantId(prodRes.items[0].variants[0].id);
      }
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Failed to load purchases');
    } finally {
      setLoading(false);
    }
  }, [search, supplierId, variantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAction = async (poId: string, endpoint: string, title: string, titleAr: string) => {
    try {
      await apiRequest(`/v1/purchases/${poId}/${endpoint}`, { method: 'POST', body: JSON.stringify({}) });
      pushNotification({
        title,
        titleAr,
        message: 'Purchase order updated',
        messageAr: 'تم تحديث أمر الشراء',
        type: 'success',
      });
      await loadData();
    } catch (err) {
      pushNotification({
        title: 'Error',
        titleAr: 'خطأ',
        message: err instanceof ApiError ? err.message : 'Action failed',
        messageAr: err instanceof ApiError ? err.message : 'تعذر تنفيذ الإجراء',
        type: 'danger',
      });
    }
  };

  const handleVariantChange = (nextVariantId: string) => {
    setVariantId(nextVariantId);
  };

  const openCreatePO = () => {
    setEditingPO(null);
    setPaymentType('CREDIT');
    setPoPaymentSource('CASH');
    setItemMode('catalog');
    setCustomItemName('');
    setOrderedQty('1');
    setLineTotal('');
    if (suppliers[0]) setSupplierId((prev) => prev || suppliers[0].id);
    if (products[0]?.variants[0]) {
      setVariantId((prev) => prev || products[0].variants[0].id);
    }
    setFormErr(null);
    setCreateOpen(true);
  };

  const openEditPO = (po: ApiPurchaseOrder) => {
    setEditingPO(po);
    setSupplierId(po.supplier.id);
    setPaymentType(po.paymentType ?? 'CREDIT');
    setPoPaymentSource(po.paymentSource ?? 'CASH');
    if (po.items.length === 1) {
      const first = po.items[0];
      if (!first.variantId && first.customItemName) {
        setItemMode('manual');
        setCustomItemName(first.customItemName);
      } else {
        setItemMode('catalog');
        setVariantId(first.variantId ?? '');
        setCustomItemName('');
      }
      setOrderedQty(String(first.orderedQty));
      setLineTotal(String(Number(po.totalCost)));
    }
    setFormErr(null);
    setCreateOpen(true);
  };

  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);

    if ((!editingPO || editingPO.items.length <= 1) && itemMode === 'manual' && !customItemName.trim()) {
      setFormErr(lang === 'ar' ? 'يرجى كتابة اسم الصنف' : 'Please enter the item name');
      return;
    }
    if ((!editingPO || editingPO.items.length <= 1) && itemMode === 'catalog' && !variantId) {
      setFormErr(lang === 'ar' ? 'يرجى اختيار الصنف من القائمة' : 'Please select a product from the list');
      return;
    }

    const parsedQty = Number(orderedQty);
    const parsedTotal = Number(lineTotal);
    if ((!editingPO || editingPO.items.length <= 1) && (Number.isNaN(parsedQty) || parsedQty < 1)) {
      setFormErr(lang === 'ar' ? 'يرجى إدخال عدد أصناف صحيح (1 فأكثر)' : 'Please enter a valid quantity (1 or more)');
      return;
    }
    if ((!editingPO || editingPO.items.length <= 1) && (lineTotal.trim() === '' || Number.isNaN(parsedTotal) || parsedTotal < 0)) {
      setFormErr(lang === 'ar' ? 'يرجى إدخال الإجمالي' : 'Please enter a valid total amount');
      return;
    }

    const itemPayload = {
      ...(itemMode === 'manual'
        ? { customItemName: customItemName.trim() }
        : { variantId }),
      orderedQty: parsedQty,
      lineTotal: parsedTotal,
    };

    try {
      if (editingPO) {
        const body: Record<string, unknown> = {
          supplierId,
          paymentType,
          ...(paymentType === 'CASH' ? { paymentSource: poPaymentSource } : {}),
        };
        if (editingPO.items.length <= 1) {
          body.items = [itemPayload];
        }
        await apiRequest(`/v1/purchases/${editingPO.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        await apiRequest('/v1/purchases', {
          method: 'POST',
          body: JSON.stringify({
            supplierId,
            paymentType,
            ...(paymentType === 'CASH' ? { paymentSource: poPaymentSource } : {}),
            directPost: true,
            items: [itemPayload],
          }),
        });
        pushNotification({
          title: 'Purchase Recorded',
          titleAr: 'تم تسجيل عملية الشراء مباشرة',
          message:
            paymentType === 'CASH'
              ? `Purchase recorded and deducted from ${poPaymentSource === 'BANK' ? 'Bank' : 'Cash Treasury'}.`
              : 'Purchase recorded and added to supplier balance.',
          messageAr:
            paymentType === 'CASH'
              ? `تم تسجيل الشراء وخصم المبلغ مباشرة من ${poPaymentSource === 'BANK' ? 'الحساب البنكي' : 'الخزينة النقدية'}.`
              : 'تم تسجيل الشراء وإضافته مباشرة إلى الرصيد المستحق للمورد.',
          type: 'success',
        });
      }
      setCreateOpen(false);
      setEditingPO(null);
      await loadData();
    } catch (err) {
      setFormErr(err instanceof ApiError ? err.message : 'Failed to save purchase order');
    }
  };

  const openReceiveModal = (po: ApiPurchaseOrder) => {
    setReceivePO(po);
    setReceiveLines(
      po.items
        .map((item) => {
          const remaining = Math.max(0, item.orderedQty - item.receivedQty);
          return {
            purchaseOrderItemId: item.id,
            sku: item.variant?.sku ?? (lang === 'ar' ? 'يدوي' : 'Manual'),
            label: item.variant
              ? lang === 'ar'
                ? item.variant.product.nameAr
                : item.variant.product.name
              : item.customItemName || '—',
            remaining,
            acceptedQty: String(remaining),
            damagedQty: '0',
          };
        })
        .filter((l) => l.remaining > 0)
    );
    setFreightCost('0');
    setReceiveErr(null);
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivePO) return;
    setReceiveErr(null);
    const itemsPayload = receiveLines
      .map((l) => ({
        purchaseOrderItemId: l.purchaseOrderItemId,
        acceptedQty: Number(l.acceptedQty) || 0,
        damagedQty: Number(l.damagedQty) || 0,
      }))
      .filter((l) => l.acceptedQty > 0 || l.damagedQty > 0);

    if (itemsPayload.length === 0) {
      setReceiveErr(lang === 'ar' ? 'أدخل كمية مستلمة واحدة على الأقل' : 'Enter at least one received quantity');
      return;
    }

    try {
      await apiRequest('/v1/goods-receipts', {
        method: 'POST',
        body: JSON.stringify({
          purchaseOrderId: receivePO.id,
          freightCost: Number(freightCost) || 0,
          items: itemsPayload,
        }),
      });
      setReceivePO(null);
      pushNotification({
        title: 'Goods Receipt Posted',
        titleAr: 'تم استلام البضاعة وتحديث المخزون',
        message: `${receivePO.poNumber} inventory & MWAC updated`,
        messageAr: `تم تحديث المخزون ومتوسط التكلفة لأمر ${receivePO.poNumber}`,
        type: 'success',
      });
      await loadData();
    } catch (err) {
      setReceiveErr(err instanceof ApiError ? err.message : 'Receiving failed');
    }
  };

  const openInvoiceModal = (po: ApiPurchaseOrder) => {
    const isCash = (po.paymentType ?? 'CREDIT') === 'CASH';
    setInvoicePO(po);
    setInvNumber(`SINV-${po.poNumber.replace(/^PO-/, '')}`);
    setInvSubtotal(String(Number(po.totalCost)));
    setInvTax('0');
    setInvDueDate('');
    setInvConfirmPayment(isCash);
    setInvPaymentSource(po.paymentSource ?? 'CASH');
    setInvPaymentRef('');
    setInvIdempotencyKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `pinv-${po.id}-${Date.now()}`
    );
    setInvErr(null);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoicePO || invSubmitting) return;
    setInvErr(null);

    const isCashPo = (invoicePO.paymentType ?? 'CREDIT') === 'CASH';
    if (isCashPo && !invConfirmPayment) {
      setInvErr(
        lang === 'ar'
          ? 'يجب تأكيد السداد عند تسجيل فاتورة لأمر شراء نقدي'
          : 'Payment confirmation is required when registering an invoice for a CASH purchase order'
      );
      return;
    }

    setInvSubmitting(true);
    try {
      await apiRequest('/v1/purchase-invoices', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: invoicePO.supplier.id,
          purchaseOrderId: invoicePO.id,
          invoiceNumber: invNumber.trim(),
          subtotal: Number(invSubtotal),
          taxTotal: Number(invTax) || 0,
          dueDate: invDueDate || undefined,
          confirmPayment: invConfirmPayment,
          ...(invConfirmPayment
            ? {
                paymentSource: invPaymentSource,
                paymentReference: invPaymentRef.trim() || undefined,
                idempotencyKey: invIdempotencyKey || undefined,
              }
            : {}),
        }),
      });
      setInvoicePO(null);
      pushNotification({
        title: invConfirmPayment ? 'Cash Invoice Registered & Paid' : 'Supplier Invoice Registered',
        titleAr: invConfirmPayment ? 'تم تسجيل الفاتورة وسدادها' : 'تم تسجيل فاتورة المورد',
        message: invConfirmPayment
          ? `${invNumber} paid via ${invPaymentSource === 'CASH' ? 'Cash Treasury' : 'Bank'}`
          : `${invNumber} added to supplier payables`,
        messageAr: invConfirmPayment
          ? `تم تسجيل الفاتورة ${invNumber} وخصم المبلغ من ${invPaymentSource === 'CASH' ? 'الخزينة النقدية' : 'البنك'}`
          : `تمت إضافة الفاتورة ${invNumber} إلى التزامات الموردين`,
        type: 'success',
      });
      setTab('invoices');
      await loadData();
    } catch (err) {
      setInvErr(err instanceof ApiError ? err.message : 'Failed to register supplier invoice');
    } finally {
      setInvSubmitting(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice || paySubmitting) return;
    setPayErr(null);
    setPaySubmitting(true);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `spay-${Date.now()}`;

      await apiRequest('/v1/supplier-payments', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: payInvoice.supplier.id,
          purchaseInvoiceId: payInvoice.id,
          amount: Number(payAmount),
          method: payMethod,
          reference: payReference.trim() || undefined,
          idempotencyKey,
        }),
      });
      setPayInvoice(null);
      setPayReference('');
      pushNotification({
        title: 'Supplier Payment Recorded',
        titleAr: 'تم تسجيل سداد المورد',
        message: `Paid ${formatMoney(Number(payAmount))} for ${payInvoice.invoiceNumber}`,
        messageAr: `تم سداد ${formatMoney(Number(payAmount))} للفاتورة ${payInvoice.invoiceNumber}`,
        type: 'success',
      });
      await loadData();
    } catch (err) {
      setPayErr(err instanceof ApiError ? err.message : 'Payment failed');
    } finally {
      setPaySubmitting(false);
    }
  };

  const statusTone = (status: ApiPurchaseOrder['status']) => {
    if (status === 'FULLY_RECEIVED') return 'success';
    if (status === 'APPROVED' || status === 'PARTIALLY_RECEIVED') return 'gold';
    if (status === 'CANCELLED') return 'danger';
    return 'warning';
  };

  const columns: Column<ApiPurchaseOrder>[] = [
    {
      key: 'poNumber',
      header: t.purchases.poNumber,
      render: (r) => {
        const pType = r.paymentType ?? 'CREDIT';
        return (
          <div className="cell-nowrap">
            <div className="tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
              {r.poNumber}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {pType === 'CASH'
                ? lang === 'ar'
                  ? `نقدي (${r.paymentSource === 'BANK' ? 'بنك' : 'خزينة'})`
                  : `Cash (${r.paymentSource === 'BANK' ? 'Bank' : 'Treasury'})`
                : lang === 'ar'
                ? 'آجل (على الحساب)'
                : 'Credit'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'supplier',
      header: t.purchases.supplier,
      render: (r) => <span className="cell-nowrap" style={{ fontWeight: 500 }}>{lang === 'ar' ? r.supplier.nameAr : r.supplier.name}</span>,
    },
    {
      key: 'items',
      header: t.purchases.itemsCount,
      align: 'center',
      render: (r) => {
        const ordered = r.items.reduce((s, i) => s + i.orderedQty, 0);
        const received = r.items.reduce((s, i) => s + i.receivedQty, 0);
        return <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{received}/{ordered}</span>;
      },
    },
    {
      key: 'total',
      header: t.common.total,
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600 }}>{formatMoney(Number(r.totalCost))}</span>,
    },
    {
      key: 'status',
      header: t.common.status,
      align: 'center',
      render: (r) => <Badge tone={statusTone(r.status)}>{formatStatusLabel(r.status, lang)}</Badge>,
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) => (
        <div className="table-actions">
          {r.status === 'DRAFT' && hasPermission('purchases.create') && (
            <>
              <Button variant="glass" size="sm" icon={<Pencil size={13} />} onClick={() => openEditPO(r)}>
                {t.common.edit}
              </Button>
              <Button variant="glass" size="sm" icon={<Send size={13} />} onClick={() => handleAction(r.id, 'submit', 'Submitted', 'تم الإرسال')}>
                {lang === 'ar' ? 'إرسال' : 'Submit'}
              </Button>
            </>
          )}
          {(r.status === 'DRAFT' || r.status === 'PENDING_APPROVAL') && hasPermission('purchases.approve') && (
            <Button variant="primary" size="sm" icon={<CheckCircle2 size={13} />} onClick={() => handleAction(r.id, 'approve', 'Approved', 'تم الاعتماد')}>
              {lang === 'ar' ? 'اعتماد' : 'Approve'}
            </Button>
          )}
          {(r.status === 'APPROVED' || r.status === 'PARTIALLY_RECEIVED') && hasPermission('purchases.receive') && (
            <Button
              variant="glass"
              size="sm"
              icon={<PackageCheck size={13} />}
              onClick={() => openReceiveModal(r)}
            >
              {lang === 'ar' ? 'استلام' : 'Receive'}
            </Button>
          )}
          {(r.status === 'APPROVED' || r.status === 'PARTIALLY_RECEIVED' || r.status === 'FULLY_RECEIVED') &&
            hasPermission('purchases.create') && (
              <Button
                variant="glass"
                size="sm"
                icon={<FileText size={13} />}
                onClick={() => openInvoiceModal(r)}
              >
                {lang === 'ar' ? 'تسجيل فاتورة' : 'Invoice'}
              </Button>
            )}
          {(r.status === 'DRAFT' || r.status === 'PENDING_APPROVAL' || r.status === 'APPROVED') && hasPermission('purchases.cancel') && (
            <Button
              variant="danger"
              size="sm"
              icon={<XCircle size={13} />}
              title={lang === 'ar' ? 'إلغاء الطلب' : 'Cancel PO'}
              onClick={() => handleAction(r.id, 'cancel', 'Cancelled', 'تم الإلغاء')}
            >
              {t.common.cancel}
            </Button>
          )}
          {(isOwnerOrSuperAdmin ||
            ((r.status === 'DRAFT' || r.status === 'CANCELLED') && hasPermission('purchases.cancel'))) && (
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 size={13} />}
              title={lang === 'ar' ? 'حذف السجل' : 'Delete Record'}
              onClick={() => setDeletePO(r)}
            >
              {lang === 'ar' ? 'حذف' : 'Delete'}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const invoiceColumns: Column<ApiPurchaseInvoice>[] = [
    {
      key: 'invoiceNumber',
      header: lang === 'ar' ? 'رقم الفاتورة' : 'Invoice #',
      render: (r) => (
        <div className="cell-nowrap">
          <div className="tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
            {r.invoiceNumber}
          </div>
          {r.purchaseOrder && (
            <div className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {r.purchaseOrder.poNumber}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'supplier',
      header: t.purchases.supplier,
      render: (r) => <span className="cell-nowrap" style={{ fontWeight: 500 }}>{lang === 'ar' ? r.supplier.nameAr : r.supplier.name}</span>,
    },
    {
      key: 'date',
      header: t.common.date,
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ color: 'var(--text-secondary)' }}>{formatLocalizedDate(r.invoiceDate, lang)}</span>,
    },
    {
      key: 'total',
      header: t.common.total,
      align: 'end',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600 }}>{formatMoney(Number(r.totalAmount))}</span>,
    },
    {
      key: 'remaining',
      header: lang === 'ar' ? 'المتبقي' : 'Outstanding',
      align: 'end',
      render: (r) => {
        const rem = Math.max(0, Number(r.totalAmount) - Number(r.paidAmount));
        return (
          <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700, color: rem > 0 ? 'var(--status-warning)' : 'var(--status-success)' }}>
            {formatMoney(rem)}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: t.common.status,
      align: 'center',
      render: (r) => (
        <Badge tone={r.paymentStatus === 'PAID' ? 'success' : r.paymentStatus === 'PARTIAL' ? 'gold' : 'warning'}>
          {formatStatusLabel(r.paymentStatus, lang)}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) => {
        const rem = Math.max(0, Number(r.totalAmount) - Number(r.paidAmount));
        return (
          <div className="table-actions">
            {rem > 0 && hasPermission('supplier_payments.create') && (
              <Button
                variant="primary"
                size="sm"
                icon={<CreditCard size={13} />}
                onClick={() => {
                  setPayInvoice(r);
                  setPayAmount(String(rem));
                  setPayMethod('BANK_TRANSFER');
                  setPayReference('');
                  setPayErr(null);
                }}
              >
                {lang === 'ar' ? 'سداد' : 'Pay'}
              </Button>
            )}
            {isOwnerOrSuperAdmin && (
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 size={13} />}
                title={lang === 'ar' ? 'حذف الفاتورة' : 'Delete Invoice'}
                onClick={() => setDeleteInvoice(r)}
              >
                {lang === 'ar' ? 'حذف' : 'Delete'}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const allVariants = products.flatMap((p) =>
    p.variants.map((v) => ({
      id: v.id,
      label: `${v.sku} — ${lang === 'ar' ? p.nameAr : p.name}`,
    }))
  );

  const filteredInvoices = invoices.filter((inv) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.supplier.name.toLowerCase().includes(q) ||
      inv.supplier.nameAr.includes(q)
    );
  });

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.purchases.title}
        subtitle={t.purchases.subtitle}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant={tab === 'orders' ? 'primary' : 'glass'} size="sm" onClick={() => setTab('orders')}>
              {lang === 'ar' ? `أوامر الشراء (${orders.length})` : `Purchase Orders (${orders.length})`}
            </Button>
            <Button variant={tab === 'invoices' ? 'primary' : 'glass'} size="sm" onClick={() => setTab('invoices')}>
              {lang === 'ar' ? `فواتير الموردين (${invoices.length})` : `Supplier Invoices (${invoices.length})`}
            </Button>
            {hasPermission('purchases.create') && (
              <Button variant="primary" icon={<Plus size={16} />} onClick={openCreatePO}>
                {t.purchases.newPO}
              </Button>
            )}
          </div>
        }
      />

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder={
          lang === 'ar'
            ? 'ابحث برقم أمر الشراء، اسم المورد، أو رقم جواله...'
            : 'Search PO #, supplier name, or supplier mobile...'
        }
      />

      {apiError && (
        <div
          className="glass-panel"
          style={{ padding: 14, borderColor: 'var(--status-danger)', color: 'var(--status-danger)', fontSize: 13 }}
        >
          {apiError}
        </div>
      )}

      {tab === 'orders' ? (
        <DataTable
          columns={columns}
          data={orders}
          rowKey={(r) => r.id}
          loading={loading}
          onResetFilters={() => setSearch('')}
        />
      ) : (
        <DataTable
          columns={invoiceColumns}
          data={filteredInvoices}
          rowKey={(r) => r.id}
          loading={loading}
          onResetFilters={() => setSearch('')}
        />
      )}

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setEditingPO(null);
        }}
        title={
          editingPO
            ? `${t.common.edit} — ${editingPO.poNumber}`
            : t.purchases.newPO
        }
      >
        <form onSubmit={handleCreatePO} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {formErr && <div className="field-error">{formErr}</div>}
          <Select
            label={t.purchases.supplier}
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            options={suppliers.map((s) => ({
              value: s.id,
              label: lang === 'ar' ? s.nameAr : s.name,
            }))}
          />
          <div style={{ display: 'grid', gridTemplateColumns: paymentType === 'CASH' ? '1fr 1fr' : '1fr', gap: 12 }}>
            <Select
              label={lang === 'ar' ? 'نوع الشراء (السداد)' : 'Purchase Payment Type'}
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value as 'CASH' | 'CREDIT')}
              options={[
                { value: 'CREDIT', label: lang === 'ar' ? 'آجل (على حساب المورد)' : 'Credit (Supplier Payable)' },
                { value: 'CASH', label: lang === 'ar' ? 'نقدي (دفع فوري)' : 'Cash (Immediate Payment)' },
              ]}
            />
            {paymentType === 'CASH' && (
              <Select
                label={lang === 'ar' ? 'مصدر الدفع' : 'Payment Source'}
                value={poPaymentSource}
                onChange={(e) => setPoPaymentSource(e.target.value as 'CASH' | 'BANK')}
                options={[
                  { value: 'CASH', label: lang === 'ar' ? 'الخزينة النقدية' : 'Cash Treasury' },
                  { value: 'BANK', label: lang === 'ar' ? 'الحساب البنكي' : 'Bank Account' },
                ]}
              />
            )}
          </div>
          {(!editingPO || editingPO.items.length <= 1) && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    type="button"
                    size="sm"
                    variant={itemMode === 'catalog' ? 'primary' : 'glass'}
                    onClick={() => setItemMode('catalog')}
                  >
                    {lang === 'ar' ? 'اختيار من القائمة' : 'Select from list'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={itemMode === 'manual' ? 'primary' : 'glass'}
                    onClick={() => setItemMode('manual')}
                  >
                    {lang === 'ar' ? 'كتابة الصنف يدوياً' : 'Manual item entry'}
                  </Button>
                </div>
                {itemMode === 'catalog' ? (
                  <Select
                    label={t.products.name}
                    value={variantId}
                    onChange={(e) => handleVariantChange(e.target.value)}
                    options={allVariants.map((v) => ({ value: v.id, label: v.label }))}
                  />
                ) : (
                  <Input
                    label={lang === 'ar' ? 'اسم الصنف (يدوي)' : 'Item Name (Manual)'}
                    placeholder={lang === 'ar' ? 'اكتب اسم الصنف هنا...' : 'Type item name...'}
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    required
                  />
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Input
                  label={t.purchases.itemsCount}
                  type="number"
                  min={1}
                  value={orderedQty}
                  onChange={(e) => setOrderedQty(e.target.value)}
                  required
                />
                <Input
                  label={lang === 'ar' ? 'الإجمالي' : 'Total'}
                  type="number"
                  min={0}
                  step="0.01"
                  value={lineTotal}
                  onChange={(e) => setLineTotal(e.target.value)}
                  required
                />
              </div>
            </>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button
              type="button"
              variant="glass"
              onClick={() => {
                setCreateOpen(false);
                setEditingPO(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!receivePO}
        onClose={() => setReceivePO(null)}
        title={lang === 'ar' ? 'استلام بضاعة' : 'Receive Goods'}
        maxWidth={520}
      >
        <form onSubmit={handleReceiveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {receiveErr && <div className="field-error">{receiveErr}</div>}
          <div style={{ fontWeight: 600 }}>{receivePO?.poNumber}</div>
          {receiveLines.map((line, idx) => (
            <div
              key={line.purchaseOrderItemId}
              className="recessed-glass"
              style={{ padding: 12, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600 }}>
                <span>{line.sku} — {line.label}</span>
                <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {lang === 'ar' ? `المتبقي: ${line.remaining}` : `Remaining: ${line.remaining}`}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Input
                  label={lang === 'ar' ? 'الكمية المقبولة' : 'Accepted Qty'}
                  type="number"
                  min={0}
                  max={line.remaining}
                  value={line.acceptedQty}
                  onChange={(e) =>
                    setReceiveLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, acceptedQty: e.target.value } : l))
                    )
                  }
                />
                <Input
                  label={lang === 'ar' ? 'التالف' : 'Damaged Qty'}
                  type="number"
                  min={0}
                  max={line.remaining}
                  value={line.damagedQty}
                  onChange={(e) =>
                    setReceiveLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, damagedQty: e.target.value } : l))
                    )
                  }
                />
              </div>
            </div>
          ))}
          <Input
            label={lang === 'ar' ? 'تكلفة الشحن (تُوزع على متوسط التكلفة)' : 'Freight Cost (Allocated to MWAC)'}
            type="number"
            min={0}
            step="0.01"
            value={freightCost}
            onChange={(e) => setFreightCost(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setReceivePO(null)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary">{lang === 'ar' ? 'تأكيد الاستلام' : 'Confirm Receipt'}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!invoicePO}
        onClose={() => setInvoicePO(null)}
        title={lang === 'ar' ? 'تسجيل فاتورة مورد' : 'Register Supplier Invoice'}
        maxWidth={460}
      >
        <form onSubmit={handleCreateInvoice} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {invErr && <div className="field-error">{invErr}</div>}
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {invoicePO ? `${invoicePO.poNumber} • ${lang === 'ar' ? invoicePO.supplier.nameAr : invoicePO.supplier.name}` : ''}
          </div>
          <Input
            label={lang === 'ar' ? 'رقم فاتورة المورد' : 'Supplier Invoice Number'}
            value={invNumber}
            onChange={(e) => setInvNumber(e.target.value)}
            required
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input
              label={t.common.subtotal}
              type="number"
              min={0.01}
              step="0.01"
              value={invSubtotal}
              onChange={(e) => setInvSubtotal(e.target.value)}
              required
            />
            <Input
              label={t.common.tax}
              type="number"
              min={0}
              step="0.01"
              value={invTax}
              onChange={(e) => setInvTax(e.target.value)}
            />
          </div>
          <Input
            label={lang === 'ar' ? 'تاريخ الاستحقاق (اختياري)' : 'Due Date (Optional)'}
            type="date"
            value={invDueDate}
            onChange={(e) => setInvDueDate(e.target.value)}
          />
          {invoicePO && (invoicePO.paymentType ?? 'CREDIT') === 'CASH' && (
            <div
              className="recessed-glass"
              style={{ padding: 12, borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={invConfirmPayment}
                  onChange={(e) => setInvConfirmPayment(e.target.checked)}
                />
                {lang === 'ar'
                  ? 'تأكيد سداد الفاتورة النقدية الآن (إلزامي لأمر الشراء النقدي)'
                  : 'Confirm cash payment now (required for CASH PO)'}
              </label>
              {invConfirmPayment && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <Select
                    label={lang === 'ar' ? 'مصدر الدفع' : 'Payment Source'}
                    value={invPaymentSource}
                    onChange={(e) => setInvPaymentSource(e.target.value as 'CASH' | 'BANK')}
                    options={[
                      { value: 'CASH', label: lang === 'ar' ? 'الخزينة النقدية' : 'Cash Treasury' },
                      { value: 'BANK', label: lang === 'ar' ? 'الحساب البنكي' : 'Bank Account' },
                    ]}
                  />
                  <Input
                    label={lang === 'ar' ? 'مرجع السداد (اختياري)' : 'Payment Ref (Optional)'}
                    value={invPaymentRef}
                    onChange={(e) => setInvPaymentRef(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setInvoicePO(null)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary" disabled={invSubmitting}>{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!payInvoice}
        onClose={() => setPayInvoice(null)}
        title={lang === 'ar' ? 'سداد دفعة للمورد' : 'Record Supplier Payment'}
        maxWidth={440}
      >
        <form onSubmit={handlePaySubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {payErr && <div className="field-error">{payErr}</div>}
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            {payInvoice ? `${payInvoice.invoiceNumber} — ${lang === 'ar' ? payInvoice.supplier.nameAr : payInvoice.supplier.name}` : ''}
          </div>
          <Input
            label={t.dashboard.amount}
            type="number"
            min={0.01}
            step="0.01"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            required
          />
          <Select
            label={lang === 'ar' ? 'طريقة السداد' : 'Payment Method'}
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value as 'CASH' | 'BANK_TRANSFER')}
            options={[
              { value: 'BANK_TRANSFER', label: lang === 'ar' ? 'تحويل بنكي' : 'Bank Transfer' },
              { value: 'CASH', label: lang === 'ar' ? 'نقدي (من الخزينة المفتوحة)' : 'Cash (Active Cash Shift)' },
            ]}
          />
          <Input
            label={lang === 'ar' ? 'رقم المرجع (اختياري)' : 'Reference (Optional)'}
            value={payReference}
            onChange={(e) => setPayReference(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setPayInvoice(null)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary" disabled={paySubmitting}>
              {lang === 'ar' ? 'تأكيد السداد' : 'Confirm Payment'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deletePO}
        onClose={() => setDeletePO(null)}
        onConfirm={async () => {
          if (!deletePO) return;
          try {
            await apiRequest(`/v1/purchases/${deletePO.id}`, { method: 'DELETE' });
            setDeletePO(null);
            pushNotification({
              title: 'Purchase Order Deleted',
              titleAr: 'تم حذف أمر الشراء',
              message: `${deletePO.poNumber} has been permanently deleted.`,
              messageAr: `تم حذف أمر الشراء ${deletePO.poNumber} نهائياً.`,
              type: 'success',
            });
            await loadData();
          } catch (err) {
            setDeletePO(null);
            pushNotification({
              title: 'Cannot Delete Purchase Order',
              titleAr: 'تعذر حذف أمر الشراء',
              message: err instanceof ApiError ? err.message : 'Unable to delete purchase order',
              messageAr: err instanceof ApiError ? err.message : 'تعذر حذف أمر الشراء',
              type: 'danger',
            });
          }
        }}
        title={lang === 'ar' ? 'حذف أمر الشراء نهائياً' : 'Delete Purchase Order'}
        message={
          isOwnerOrSuperAdmin
            ? lang === 'ar'
              ? `هل أنت متأكد من حذف أمر الشراء "${deletePO?.poNumber ?? ''}" نهائياً؟ سيتم حذف أي إيصالات استلام أو فواتير أو دفعات مرتبطة به وتسوية رصيد المورد تلقائياً.`
              : `Are you sure you want to permanently delete "${deletePO?.poNumber ?? ''}"? Any linked receipts, invoices, and payments will also be deleted and supplier balance reconciled.`
            : lang === 'ar'
            ? `هل أنت متأكد من حذف أمر الشراء "${deletePO?.poNumber ?? ''}" نهائياً؟`
            : `Are you sure you want to permanently delete "${deletePO?.poNumber ?? ''}"?`
        }
      />

      <ConfirmDialog
        open={!!deleteInvoice}
        onClose={() => setDeleteInvoice(null)}
        onConfirm={async () => {
          if (!deleteInvoice) return;
          try {
            await apiRequest(`/v1/purchase-invoices/${deleteInvoice.id}`, { method: 'DELETE' });
            setDeleteInvoice(null);
            pushNotification({
              title: 'Purchase Invoice Deleted',
              titleAr: 'تم حذف فاتورة المشتريات',
              message: `${deleteInvoice.invoiceNumber} has been permanently deleted.`,
              messageAr: `تم حذف الفاتورة ${deleteInvoice.invoiceNumber} نهائياً وتسوية رصيد المورد.`,
              type: 'success',
            });
            await loadData();
          } catch (err) {
            setDeleteInvoice(null);
            pushNotification({
              title: 'Cannot Delete Purchase Invoice',
              titleAr: 'تعذر حذف فاتورة المشتريات',
              message: err instanceof ApiError ? err.message : 'Unable to delete purchase invoice',
              messageAr: err instanceof ApiError ? err.message : 'تعذر حذف فاتورة المشتريات',
              type: 'danger',
            });
          }
        }}
        title={lang === 'ar' ? 'حذف فاتورة المشتريات نهائياً' : 'Delete Purchase Invoice'}
        message={
          lang === 'ar'
            ? `هل أنت متأكد من حذف الفاتورة "${deleteInvoice?.invoiceNumber ?? ''}" نهائياً؟ سيتم حذف الدفعات والمرتجعات المرتبطة بها وتسوية رصيد المورد والخزينة تلقائياً.`
            : `Are you sure you want to permanently delete invoice "${deleteInvoice?.invoiceNumber ?? ''}"? Linked payments and returns will be removed and supplier/treasury balances reconciled.`
        }
      />
    </div>
  );
};
