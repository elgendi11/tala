import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Send, CheckCircle2, CreditCard, RotateCcw, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input, Select } from '../components/ui/Input';
import { apiRequest, ApiError } from '../services/apiClient';
import { formatLocalizedDate, formatStatusLabel } from '../utils/i18nFormatters';

interface ApiExpenseCategory {
  id: string;
  name: string;
  nameAr: string;
}

interface ApiExpense {
  id: string;
  referenceNumber: string;
  vendor: string;
  amount: string | number;
  paidAmount: string | number;
  expenseDate: string;
  dueDate: string | null;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'PAID' | 'PARTIALLY_PAID' | 'CANCELLED';
  category: ApiExpenseCategory;
}

export const ExpensesModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification } = useApp();
  const { hasPermission } = useAuth();

  const [expenses, setExpenses] = useState<ApiExpense[]>([]);
  const [categories, setCategories] = useState<ApiExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Create Modal
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  // Pay Modal
  const [payTarget, setPayTarget] = useState<ApiExpense | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payChannel, setPayChannel] = useState<'CASH' | 'BANK'>('BANK');
  const [payMethod, setPayMethod] = useState('BANK_TRANSFER');
  const [payErr, setPayErr] = useState<string | null>(null);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);

      const [expRes, catRes] = await Promise.all([
        apiRequest<{ items: ApiExpense[] }>(`/v1/expenses?${params.toString()}`),
        apiRequest<ApiExpenseCategory[]>('/v1/expense-categories'),
      ]);
      setExpenses(expRes.items);
      setCategories(catRes);
      if (!categoryId && catRes[0]) setCategoryId(catRes[0].id);
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryId]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleAction = async (id: string, endpoint: string, body?: object) => {
    try {
      await apiRequest(`/v1/expenses/${id}/${endpoint}`, {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      });
      await loadExpenses();
    } catch (err) {
      pushNotification({
        title: 'Action Failed',
        titleAr: 'فشل الإجراء',
        message: err instanceof ApiError ? err.message : 'Operation denied',
        messageAr: err instanceof ApiError ? err.message : 'تعذر تنفيذ الإجراء',
        type: 'danger',
      });
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPayErr(null);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `exp-pay-${Date.now()}`;

      await apiRequest(`/v1/expenses/${payTarget.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          channel: payChannel,
          paymentMethodCode: payMethod,
          idempotencyKey,
        }),
      });
      setPayTarget(null);
      await loadExpenses();
    } catch (err) {
      setPayErr(err instanceof ApiError ? err.message : 'Payment failed');
    }
  };

  const statusTone = (s: ApiExpense['status']) => {
    if (s === 'PAID') return 'success';
    if (s === 'APPROVED' || s === 'PARTIALLY_PAID') return 'gold';
    if (s === 'REJECTED' || s === 'CANCELLED') return 'danger';
    return 'warning';
  };

  const columns: Column<ApiExpense>[] = [
    {
      key: 'ref',
      header: lang === 'ar' ? 'المرجع' : 'Reference',
      render: (r) => (
        <div className="cell-nowrap">
          <div className="tabular-nums" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>
            {r.referenceNumber}
          </div>
          <div className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {formatLocalizedDate(r.expenseDate, lang)}
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: t.expenses.category,
      render: (r) => <span className="cell-nowrap" style={{ fontWeight: 600 }}>{lang === 'ar' ? r.category.nameAr : r.category.name}</span>,
    },
    {
      key: 'vendor',
      header: t.expenses.vendor,
      render: (r) => <span className="cell-nowrap">{r.vendor}</span>,
    },
    {
      key: 'amount',
      header: t.dashboard.amount,
      align: 'end',
      render: (r) => (
        <div className="cell-nowrap">
          <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatMoney(Number(r.amount))}</div>
          {Number(r.paidAmount) > 0 && (
            <div className="tabular-nums" style={{ fontSize: 11, color: 'var(--status-success)' }}>
              {lang === 'ar' ? 'مدفوع:' : 'Paid:'} {formatMoney(Number(r.paidAmount))}
            </div>
          )}
        </div>
      ),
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
          {r.status === 'DRAFT' && hasPermission('expenses.submit') && (
            <Button variant="glass" size="sm" icon={<Send size={13} />} onClick={() => handleAction(r.id, 'submit')}>
              {lang === 'ar' ? 'إرسال' : 'Submit'}
            </Button>
          )}
          {(r.status === 'DRAFT' || r.status === 'PENDING_APPROVAL') && hasPermission('expenses.approve') && (
            <Button variant="primary" size="sm" icon={<CheckCircle2 size={13} />} onClick={() => handleAction(r.id, 'approve')}>
              {lang === 'ar' ? 'اعتماد' : 'Approve'}
            </Button>
          )}
          {(r.status === 'APPROVED' || r.status === 'PARTIALLY_PAID') && hasPermission('expenses.pay') && (
            <Button
              variant="glass"
              size="sm"
              icon={<CreditCard size={13} />}
              onClick={() => {
                setPayTarget(r);
                setPayAmount(String(Math.max(0, Number(r.amount) - Number(r.paidAmount))));
                setPayErr(null);
              }}
            >
              {lang === 'ar' ? 'سداد' : 'Pay'}
            </Button>
          )}
          {(r.status === 'APPROVED' || r.status === 'PAID' || r.status === 'PARTIALLY_PAID') &&
            Number(r.amount) > 0 &&
            hasPermission('expenses.approve') && (
              <Button
                variant="glass"
                size="sm"
                icon={<RotateCcw size={13} />}
                onClick={() => handleAction(r.id, 'reverse', { reason: 'Controlled reversal' })}
              >
                {lang === 'ar' ? 'عكس' : 'Reverse'}
              </Button>
            )}
          {r.status === 'DRAFT' && hasPermission('expenses.cancel') && (
            <Button variant="danger" size="sm" icon={<XCircle size={13} />} onClick={() => handleAction(r.id, 'cancel')}>
              {t.common.cancel}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.expenses.title}
        subtitle={t.expenses.subtitle}
        actions={
          hasPermission('expenses.create') && (
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setOpen(true)}>
              {t.expenses.recordExpense}
            </Button>
          )
        }
      />

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        placeholder={t.common.search}
        pills={[
          { id: 'all', label: t.common.all },
          { id: 'PENDING_APPROVAL', label: t.status.pending },
          { id: 'APPROVED', label: t.status.approved },
          { id: 'PAID', label: t.status.paid },
        ]}
        activePill={statusFilter}
        onPillChange={setStatusFilter}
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
        data={expenses}
        rowKey={(r) => r.id}
        loading={loading}
        onResetFilters={() => {
          setSearch('');
          setStatusFilter('all');
        }}
      />

      <Modal open={open} onClose={() => setOpen(false)} title={t.expenses.recordExpense}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setFormErr(null);
            try {
              await apiRequest('/v1/expenses', {
                method: 'POST',
                body: JSON.stringify({
                  categoryId,
                  vendor,
                  amount: Number(amount),
                  notes: notes || undefined,
                }),
              });
              setVendor('');
              setAmount('');
              setNotes('');
              setOpen(false);
              await loadExpenses();
            } catch (err) {
              setFormErr(err instanceof ApiError ? err.message : 'Failed to create expense');
            }
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          {formErr && <div className="field-error">{formErr}</div>}
          <Select
            label={t.expenses.category}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            options={categories.map((c) => ({
              value: c.id,
              label: lang === 'ar' ? c.nameAr : c.name,
            }))}
          />
          <Input label={t.expenses.vendor} value={vendor} onChange={(e) => setVendor(e.target.value)} />
          <Input label={t.dashboard.amount} type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input label={t.common.notes} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary">{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!payTarget} onClose={() => setPayTarget(null)} title={lang === 'ar' ? 'سداد المصروف' : 'Pay Expense'} maxWidth={420}>
        <form onSubmit={handlePaySubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {payErr && <div className="field-error">{payErr}</div>}
          <div style={{ fontWeight: 600 }}>{payTarget?.referenceNumber} — {payTarget?.vendor}</div>
          <Select
            label={lang === 'ar' ? 'القناة المالية' : 'Financial Channel'}
            value={payChannel}
            onChange={(e) => {
              const ch = e.target.value as 'CASH' | 'BANK';
              setPayChannel(ch);
              setPayMethod(ch === 'CASH' ? 'CASH' : 'BANK_TRANSFER');
            }}
            options={[
              { value: 'BANK', label: lang === 'ar' ? 'حساب بنكي / تحويل / بطاقة (غير نقدي)' : 'Bank / Wire / Card (Non-Cash)' },
              { value: 'CASH', label: lang === 'ar' ? 'الخزينة النقدية الفعلية' : 'Physical Cash Register' },
            ]}
          />
          <Input label={t.dashboard.amount} type="number" min={0.01} step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setPayTarget(null)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary">{t.common.confirm}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
