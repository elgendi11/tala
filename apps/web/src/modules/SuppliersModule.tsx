import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Pencil, Archive, Trash2, FileText, CreditCard } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input, Select } from '../components/ui/Input';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { apiRequest, ApiError } from '../services/apiClient';
import { formatLocalizedDate } from '../utils/i18nFormatters';

interface ApiSupplier {
  id: string;
  name: string;
  nameAr: string;
  contactName: string | null;
  origin: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  taxNumber: string | null;
  leadTimeDays: number;
  openingBalance: string | number;
  openingBalanceDate: string | null;
  balance: string | number;
  createdAt?: string;
  isActive: boolean;
  _count?: { purchaseOrders: number; purchaseInvoices: number };
}

interface ApiSupplierInvoice {
  id: string;
  invoiceNumber: string;
  totalAmount: string | number;
  paidAmount: string | number;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  supplier?: { id: string };
  supplierId?: string;
}

interface StatementResponse {
  supplier: { id: string; name: string; nameAr: string; recordedBalance: number };
  summary: {
    openingBalance: number;
    totalInvoiced: number;
    totalPaid: number;
    totalReturned: number;
    outstandingBalance: number;
    reconciled: boolean;
  };
  lines: {
    date: string;
    type: string;
    reference: string;
    debit: number;
    credit: number;
    runningBalance: number;
    notes?: string | null;
    paymentId?: string;
    method?: string;
    purchaseInvoiceId?: string | null;
  }[];
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export const SuppliersModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification, globalSearch, setGlobalSearch } = useApp();
  const { hasPermission } = useAuth();

  const [suppliers, setSuppliers] = useState<ApiSupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState(globalSearch);

  useEffect(() => {
    if (globalSearch) {
      setSearch(globalSearch);
      setGlobalSearch('');
    }
  }, [globalSearch, setGlobalSearch]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ApiSupplier | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ApiSupplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiSupplier | null>(null);
  const [statement, setStatement] = useState<StatementResponse | null>(null);

  // Record / Edit Supplier Payment modal state
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [supplierOptions, setSupplierOptions] = useState<ApiSupplier[]>([]);
  const [openInvoices, setOpenInvoices] = useState<ApiSupplierInvoice[]>([]);
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payInvoiceId, setPayInvoiceId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [contactName, setContactName] = useState('');
  const [origin, setOrigin] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('14');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceDate, setOpeningBalanceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formError, setFormError] = useState<string | null>(null);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiRequest<{ items: ApiSupplier[] }>(`/v1/suppliers${qs}`);
      setSuppliers(res.items);
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setNameAr('');
    setContactName('');
    setOrigin('');
    setPhone('');
    setEmail('');
    setTaxNumber('');
    setLeadTimeDays('14');
    setOpeningBalance('0');
    setOpeningBalanceDate(new Date().toISOString().slice(0, 10));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (s: ApiSupplier) => {
    setEditing(s);
    setName(s.name);
    setNameAr(s.nameAr);
    setContactName(s.contactName ?? '');
    setOrigin(s.origin ?? '');
    setPhone(s.phone ?? '');
    setEmail(s.email ?? '');
    setTaxNumber(s.taxNumber ?? '');
    setLeadTimeDays(String(s.leadTimeDays));
    setOpeningBalance(String(Number(s.openingBalance ?? 0)));
    setOpeningBalanceDate(toDateInputValue(s.openingBalanceDate ?? s.createdAt));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedOpening = Number(openingBalance);
    if (openingBalance.trim() === '' || Number.isNaN(parsedOpening)) {
      setFormError(
        lang === 'ar'
          ? 'يرجى إدخال الرصيد الافتتاحي للمورد (0 في حال عدم وجود رصيد سابق)'
          : 'Please enter the supplier opening balance (0 if none)'
      );
      return;
    }
    if (!openingBalanceDate) {
      setFormError(
        lang === 'ar'
          ? 'يرجى تحديد تاريخ الرصيد الافتتاحي'
          : 'Please select the opening balance date'
      );
      return;
    }

    try {
      const payload = {
        name: name || nameAr,
        nameAr: nameAr || name,
        contactName: contactName || undefined,
        origin: origin || undefined,
        phone: phone || undefined,
        email: email || undefined,
        taxNumber: taxNumber || undefined,
        leadTimeDays: Number(leadTimeDays) || 14,
        openingBalance: parsedOpening,
        openingBalanceDate: new Date(`${openingBalanceDate}T00:00:00.000Z`).toISOString(),
      };
      if (editing) {
        await apiRequest(`/v1/suppliers/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/v1/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadSuppliers();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save supplier');
    }
  };

  const handleOpenStatement = async (s: ApiSupplier) => {
    try {
      const res = await apiRequest<StatementResponse>(`/v1/suppliers/${s.id}/statement`);
      setStatement(res);
    } catch (err) {
      pushNotification({
        title: 'Statement Error',
        titleAr: 'تعذر تحميل كشف الحساب',
        message: err instanceof ApiError ? err.message : 'Unable to load statement',
        messageAr: err instanceof ApiError ? err.message : 'تعذر تحميل كشف الحساب',
        type: 'danger',
      });
    }
  };

  const openPayModal = async (preselected?: ApiSupplier) => {
    const initialSupplier = preselected ?? suppliers[0];
    setEditingPaymentId(null);
    setPaySupplierId(initialSupplier?.id ?? '');
    setPayInvoiceId('');
    setPayAmount(
      initialSupplier && Number(initialSupplier.balance) > 0
        ? String(Number(initialSupplier.balance))
        : ''
    );
    setPayMethod('CASH');
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayReference('');
    setPayNotes('');
    setPayIdempotencyKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sup-pay-${Date.now()}`
    );
    setPayError(null);
    setSupplierOptions(suppliers);
    setPayModalOpen(true);

    try {
      const [supRes, invRes] = await Promise.all([
        apiRequest<{ items: ApiSupplier[] }>('/v1/suppliers?limit=100'),
        hasPermission('purchases.view')
          ? apiRequest<ApiSupplierInvoice[]>('/v1/purchase-invoices').catch(() => [] as ApiSupplierInvoice[])
          : Promise.resolve([] as ApiSupplierInvoice[]),
      ]);
      setSupplierOptions(supRes.items);
      if (!preselected && !initialSupplier && supRes.items[0]) {
        setPaySupplierId(supRes.items[0].id);
        if (Number(supRes.items[0].balance) > 0) {
          setPayAmount(String(Number(supRes.items[0].balance)));
        }
      }
      setOpenInvoices(
        Array.isArray(invRes) ? invRes.filter((inv) => inv.paymentStatus !== 'PAID') : []
      );
    } catch {
      // Fall back to loaded suppliers if refresh fails
    }
  };

  const openEditPaymentModal = (
    supplierId: string,
    line: StatementResponse['lines'][number]
  ) => {
    if (!line.paymentId) return;
    setEditingPaymentId(line.paymentId);
    setPaySupplierId(supplierId);
    setPayInvoiceId(line.purchaseInvoiceId ?? '');
    setPayAmount(String(line.debit));
    setPayMethod(line.method?.toUpperCase() === 'CASH' ? 'CASH' : 'BANK_TRANSFER');
    setPayDate(toDateInputValue(line.date));
    setPayReference(line.reference ?? '');
    setPayNotes(line.notes ?? '');
    setPayError(null);
    setSupplierOptions(suppliers);
    setPayModalOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paySubmitting) return;
    setPayError(null);

    const amountNum = Number(payAmount);
    if (!paySupplierId || Number.isNaN(amountNum) || amountNum <= 0) {
      setPayError(
        lang === 'ar'
          ? 'يرجى اختيار المورد وإدخال مبلغ سداد صحيح'
          : 'Please select a supplier and enter a valid payment amount'
      );
      return;
    }

    setPaySubmitting(true);
    try {
      const paidAtIso = payDate
        ? new Date(`${payDate}T12:00:00.000Z`).toISOString()
        : undefined;

      if (editingPaymentId) {
        const updated = await apiRequest<{ reference?: string }>(
          `/v1/supplier-payments/${editingPaymentId}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              amount: amountNum,
              method: payMethod,
              reference: payReference.trim() || undefined,
              notes: payNotes.trim() || undefined,
              paidAt: paidAtIso,
            }),
          }
        );
        setPayModalOpen(false);
        setEditingPaymentId(null);
        pushNotification({
          title: 'Supplier Payment Updated',
          titleAr: 'تم تعديل دفعة المورد',
          message: `Payment ${updated?.reference ?? ''} updated to ${formatMoney(amountNum)}.`,
          messageAr: `تم تعديل الدفعة ${updated?.reference ?? ''} إلى ${formatMoney(amountNum)}.`,
          type: 'success',
        });
      } else {
        const created = await apiRequest<{ reference?: string }>('/v1/supplier-payments', {
          method: 'POST',
          body: JSON.stringify({
            supplierId: paySupplierId,
            ...(payInvoiceId ? { purchaseInvoiceId: payInvoiceId } : {}),
            amount: amountNum,
            method: payMethod,
            reference: payReference.trim() || undefined,
            notes: payNotes.trim() || undefined,
            paidAt: paidAtIso,
            idempotencyKey:
              payIdempotencyKey ||
              (typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : `sup-pay-${Date.now()}`),
          }),
        });
        setPayModalOpen(false);
        pushNotification({
          title: 'Supplier Payment Recorded',
          titleAr: 'تم تسجيل سداد المورد',
          message: `Payment ${created?.reference ?? ''} of ${formatMoney(amountNum)} recorded.`,
          messageAr: `تم تسجيل دفعة بمبلغ ${formatMoney(amountNum)} بالمرجع ${created?.reference ?? ''}.`,
          type: 'success',
        });
      }
      await loadSuppliers();
      if (statement?.supplier.id === paySupplierId) {
        const refreshedStatement = await apiRequest<StatementResponse>(
          `/v1/suppliers/${paySupplierId}/statement`
        );
        setStatement(refreshedStatement);
      }
    } catch (err) {
      setPayError(
        err instanceof ApiError
          ? err.message
          : editingPaymentId
          ? 'Failed to update supplier payment'
          : 'Failed to record supplier payment'
      );
    } finally {
      setPaySubmitting(false);
    }
  };

  const columns: Column<ApiSupplier>[] = [
    {
      key: 'name',
      header: t.purchases.supplier,
      render: (r) => (
        <div className="cell-nowrap">
          <div style={{ fontWeight: 600 }}>{lang === 'ar' ? r.nameAr : r.name}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            <span className="tabular-nums" dir="ltr" style={{ unicodeBidi: 'isolate' }}>
              {r.phone || r.email || '—'}
            </span>
          </div>
        </div>
      ),
    },
    {
      key: 'origin',
      header: t.suppliers.origin,
      render: (r) => <span className="cell-nowrap">{r.origin || '—'}</span>,
    },
    {
      key: 'leadTime',
      header: t.suppliers.leadTime,
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums">{lang === 'ar' ? `${r.leadTimeDays} يوم` : `${r.leadTimeDays}d`}</span>,
    },
    {
      key: 'activePOs',
      header: t.suppliers.activePOs,
      align: 'center',
      render: (r) => <span className="cell-nowrap tabular-nums" style={{ fontWeight: 700 }}>{r._count?.purchaseOrders ?? 0}</span>,
    },
    {
      key: 'balance',
      header: t.suppliers.balance,
      align: 'end',
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
          {formatMoney(Number(r.balance))}
        </span>
      ),
    },
    {
      key: 'status',
      header: t.common.status,
      align: 'center',
      render: (r) => (
        <Badge tone={r.isActive ? 'success' : 'warning'}>
          {r.isActive ? t.status.active : t.status.pending}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) => (
        <div className="table-actions">
          {hasPermission('supplier_payments.create') && (
            <Button
              variant="primary"
              size="sm"
              icon={<CreditCard size={13} />}
              onClick={() => openPayModal(r)}
            >
              {lang === 'ar' ? 'سداد' : 'Pay'}
            </Button>
          )}
          {hasPermission('supplier_statements.view') && (
            <Button
              variant="glass"
              size="sm"
              icon={<FileText size={13} />}
              onClick={() => handleOpenStatement(r)}
            >
              {lang === 'ar' ? 'كشف حساب' : 'Statement'}
            </Button>
          )}
          {hasPermission('suppliers.edit') && (
            <>
              <Button variant="glass" size="sm" icon={<Pencil size={13} />} onClick={() => openEdit(r)}>
                {t.common.edit}
              </Button>
              <Button variant="glass" size="sm" icon={<Archive size={13} />} onClick={() => setArchiveTarget(r)}>
                {lang === 'ar' ? 'أرشفة' : 'Archive'}
              </Button>
              <Button variant="danger" size="sm" icon={<Trash2 size={13} />} onClick={() => setDeleteTarget(r)}>
                {lang === 'ar' ? 'حذف' : 'Delete'}
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.suppliers.title}
        subtitle={t.suppliers.subtitle}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {hasPermission('supplier_payments.create') && (
              <Button variant="glass" icon={<CreditCard size={16} />} onClick={() => openPayModal()}>
                {lang === 'ar' ? 'تسجيل سداد مورد' : 'Record Payment'}
              </Button>
            )}
            {hasPermission('suppliers.create') && (
              <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>
                {t.suppliers.addSupplier}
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
            ? 'ابحث باسم المورد، رقم الجوال، البريد، أو بلد المنشأ...'
            : 'Search supplier name, mobile, email, or origin...'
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

      <DataTable
        columns={columns}
        data={suppliers}
        rowKey={(r) => r.id}
        loading={loading}
        onResetFilters={() => setSearch('')}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.common.edit : t.suppliers.addSupplier}
      >
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {formError && <div className="field-error">{formError}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label={lang === 'ar' ? 'الاسم (بالإنجليزية)' : 'Name (EN)'} value={name} onChange={(e) => setName(e.target.value)} />
            <Input label={lang === 'ar' ? 'الاسم (بالعربية)' : 'Name (AR)'} value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label={lang === 'ar' ? 'جهة الاتصال' : 'Contact Name'} value={contactName} onChange={(e) => setContactName(e.target.value)} />
            <Input label={t.suppliers.origin} value={origin} onChange={(e) => setOrigin(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label={t.customers.phone} value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input label={lang === 'ar' ? 'البريد الإلكتروني' : 'Email'} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label={lang === 'ar' ? 'الرقم الضريبي' : 'Tax Number'} value={taxNumber} onChange={(e) => setTaxNumber(e.target.value)} />
            <Input label={t.suppliers.leadTime} type="number" value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input
              label={lang === 'ar' ? 'الرصيد الافتتاحي *' : 'Opening Balance *'}
              type="number"
              step="0.01"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              required
            />
            <Input
              label={lang === 'ar' ? 'تاريخ الرصيد الافتتاحي *' : 'Opening Balance Date *'}
              type="date"
              value={openingBalanceDate}
              onChange={(e) => setOpeningBalanceDate(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary">{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!statement}
        onClose={() => setStatement(null)}
        title={lang === 'ar' ? 'كشف حساب المورد' : 'Supplier Statement'}
        maxWidth={680}
      >
        {statement && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="luxury-section-head">
              <strong style={{ fontSize: 15 }}>
                {lang === 'ar' ? statement.supplier.nameAr : statement.supplier.name}
              </strong>
              <Badge tone={statement.summary.reconciled ? 'success' : 'danger'}>
                {formatMoney(statement.summary.outstandingBalance)}
              </Badge>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
              <div className="recessed-glass mini-stat-card" style={{ '--stat-accent': 'var(--text-muted)' } as React.CSSProperties}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{lang === 'ar' ? 'الرصيد الافتتاحي' : 'Opening'}</span>
                <strong className="tabular-nums" style={{ fontSize: 16 }}>{formatMoney(statement.summary.openingBalance)}</strong>
              </div>
              <div className="recessed-glass mini-stat-card" style={{ '--stat-accent': 'var(--gold-primary)' } as React.CSSProperties}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{lang === 'ar' ? 'الفواتير' : 'Invoiced'}</span>
                <strong className="tabular-nums" style={{ fontSize: 16 }}>{formatMoney(statement.summary.totalInvoiced)}</strong>
              </div>
              <div className="recessed-glass mini-stat-card" style={{ '--stat-accent': 'var(--status-success)' } as React.CSSProperties}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{lang === 'ar' ? 'المدفوعات' : 'Paid'}</span>
                <strong className="tabular-nums" style={{ fontSize: 16, color: 'var(--status-success)' }}>{formatMoney(statement.summary.totalPaid)}</strong>
              </div>
              <div className="recessed-glass mini-stat-card" style={{ '--stat-accent': 'var(--status-danger)' } as React.CSSProperties}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{lang === 'ar' ? 'المرتجعات' : 'Returned'}</span>
                <strong className="tabular-nums" style={{ fontSize: 16, color: 'var(--status-danger)' }}>{formatMoney(statement.summary.totalReturned)}</strong>
              </div>
            </div>
            <div className="glass-panel table-container">
              <table className="luxury-table" style={{ fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th>{t.common.date}</th>
                    <th>{lang === 'ar' ? 'المرجع' : 'Ref'}</th>
                    <th style={{ textAlign: 'end' }}>{lang === 'ar' ? 'مدين' : 'Debit'}</th>
                    <th style={{ textAlign: 'end' }}>{lang === 'ar' ? 'دائن' : 'Credit'}</th>
                    <th style={{ textAlign: 'end' }}>{lang === 'ar' ? 'الرصيد' : 'Balance'}</th>
                    {hasPermission('supplier_payments.create') && (
                      <th style={{ textAlign: 'end' }}>{t.common.actions}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {statement.lines.map((l, idx) => (
                    <tr key={l.paymentId ?? idx}>
                      <td className="cell-nowrap tabular-nums">{formatLocalizedDate(l.date, lang)}</td>
                      <td className="cell-nowrap" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{l.reference}</td>
                      <td className="cell-nowrap tabular-nums" style={{ textAlign: 'end' }}>{formatMoney(l.debit)}</td>
                      <td className="cell-nowrap tabular-nums" style={{ textAlign: 'end' }}>{formatMoney(l.credit)}</td>
                      <td className="cell-nowrap tabular-nums" style={{ textAlign: 'end', fontWeight: 700 }}>{formatMoney(l.runningBalance)}</td>
                      {hasPermission('supplier_payments.create') && (
                        <td className="cell-nowrap" style={{ textAlign: 'end' }}>
                          {l.type === 'SUPPLIER_PAYMENT' && l.paymentId ? (
                            <Button
                              variant="glass"
                              size="sm"
                              icon={<Pencil size={12} />}
                              onClick={() => openEditPaymentModal(statement.supplier.id, l)}
                            >
                              {t.common.edit}
                            </Button>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={payModalOpen}
        onClose={() => {
          setPayModalOpen(false);
          setEditingPaymentId(null);
        }}
        title={
          editingPaymentId
            ? lang === 'ar'
              ? 'تعديل دفعة سداد المورد'
              : 'Edit Supplier Payment'
            : lang === 'ar'
            ? 'تسجيل دفعة سداد للمورد'
            : 'Record Supplier Payment'
        }
        maxWidth={480}
      >
        <form onSubmit={handleRecordPayment} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {payError && <div className="field-error">{payError}</div>}
          {!editingPaymentId && (
            <Select
              label={t.purchases.supplier}
              value={paySupplierId}
              onChange={(e) => {
                const nextId = e.target.value;
                setPaySupplierId(nextId);
                setPayInvoiceId('');
                const matched = supplierOptions.find((s) => s.id === nextId);
                setPayAmount(
                  matched && Number(matched.balance) > 0 ? String(Number(matched.balance)) : ''
                );
              }}
              options={supplierOptions.map((s) => ({
                value: s.id,
                label: `${lang === 'ar' ? s.nameAr : s.name} (${formatMoney(Number(s.balance))})`,
              }))}
            />
          )}
          {!editingPaymentId && (() => {
            const supplierInvoices = openInvoices.filter(
              (inv) => (inv.supplier?.id ?? inv.supplierId) === paySupplierId
            );
            if (supplierInvoices.length === 0) return null;
            return (
              <Select
                label={lang === 'ar' ? 'فاتورة مورد (اختياري)' : 'Purchase Invoice (Optional)'}
                value={payInvoiceId}
                onChange={(e) => {
                  const invId = e.target.value;
                  setPayInvoiceId(invId);
                  if (invId) {
                    const inv = supplierInvoices.find((i) => i.id === invId);
                    if (inv) {
                      const rem = Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
                      setPayAmount(String(rem));
                    }
                  }
                }}
                options={[
                  {
                    value: '',
                    label: lang === 'ar' ? 'دفعة عامة على حساب المورد' : 'On Account (General Supplier Payment)',
                  },
                  ...supplierInvoices.map((inv) => {
                    const rem = Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
                    return {
                      value: inv.id,
                      label: `${inv.invoiceNumber} — ${lang === 'ar' ? 'المتبقي' : 'Remaining'}: ${formatMoney(rem)}`,
                    };
                  }),
                ]}
              />
            );
          })()}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
              label={lang === 'ar' ? 'مصدر الدفع' : 'Payment Source'}
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as 'CASH' | 'BANK_TRANSFER')}
              options={[
                { value: 'CASH', label: lang === 'ar' ? 'الخزينة النقدية' : 'Cash Treasury' },
                { value: 'BANK_TRANSFER', label: lang === 'ar' ? 'الحساب البنكي' : 'Bank Account' },
              ]}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input
              label={lang === 'ar' ? 'تاريخ الدفعة' : 'Payment Date'}
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              required
            />
            <Input
              label={
                editingPaymentId
                  ? lang === 'ar'
                    ? 'الرقم المرجعي'
                    : 'Reference'
                  : lang === 'ar'
                  ? 'الرقم المرجعي (تلقائي)'
                  : 'Reference (Auto)'
              }
              placeholder={
                editingPaymentId
                  ? ''
                  : lang === 'ar'
                  ? 'يُنشأ تلقائياً SPAY-...'
                  : 'Auto-generated SPAY-...'
              }
              value={payReference}
              onChange={(e) => setPayReference(e.target.value)}
            />
          </div>
          <Input
            label={t.common.notes}
            value={payNotes}
            onChange={(e) => setPayNotes(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button
              type="button"
              variant="glass"
              onClick={() => {
                setPayModalOpen(false);
                setEditingPaymentId(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary" disabled={paySubmitting}>
              {editingPaymentId
                ? lang === 'ar'
                  ? 'حفظ التعديل'
                  : 'Save Changes'
                : lang === 'ar'
                ? 'تأكيد السداد'
                : 'Confirm Payment'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return;
          await apiRequest(`/v1/suppliers/${archiveTarget.id}/archive`, { method: 'PATCH' });
          setArchiveTarget(null);
          await loadSuppliers();
        }}
        title={lang === 'ar' ? 'أرشفة المورد' : 'Archive Supplier'}
        message={`${lang === 'ar' ? 'أرشفة' : 'Archive'} ${archiveTarget ? (lang === 'ar' ? archiveTarget.nameAr : archiveTarget.name) : ''}?`}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await apiRequest(`/v1/suppliers/${deleteTarget.id}`, { method: 'DELETE' });
            setDeleteTarget(null);
            pushNotification({
              title: 'Supplier Deleted',
              titleAr: 'تم حذف المورد',
              message: `${deleteTarget.name} has been deleted.`,
              messageAr: `تم حذف المورد ${deleteTarget.nameAr} بنجاح.`,
              type: 'success',
            });
            await loadSuppliers();
          } catch (err) {
            setDeleteTarget(null);
            pushNotification({
              title: 'Cannot Delete Supplier',
              titleAr: 'تعذر حذف المورد',
              message: err instanceof ApiError ? err.message : 'Unable to delete supplier',
              messageAr:
                err instanceof ApiError && err.message.includes('recorded purchase')
                  ? 'لا يمكن حذف مورد مرتبط بحركات مالية أو فواتير؛ يمكنك أرشفته بدلاً من ذلك.'
                  : err instanceof ApiError
                  ? err.message
                  : 'تعذر حذف المورد',
              type: 'danger',
            });
          }
        }}
        title={lang === 'ar' ? 'حذف المورد نهائياً' : 'Delete Supplier'}
        message={
          lang === 'ar'
            ? `هل أنت متأكد من حذف المورد "${deleteTarget?.nameAr ?? ''}" نهائياً؟ (لا يمكن حذف مورد لديه فواتير أو دفعات مسجلة)`
            : `Are you sure you want to permanently delete "${deleteTarget?.name ?? ''}"?`
        }
      />
    </div>
  );
};
