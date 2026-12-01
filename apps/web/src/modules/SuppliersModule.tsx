import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Pencil, Archive, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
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
  balance: string | number;
  isActive: boolean;
  _count?: { purchaseOrders: number; purchaseInvoices: number };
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
  }[];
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
  const [statement, setStatement] = useState<StatementResponse | null>(null);

  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [contactName, setContactName] = useState('');
  const [origin, setOrigin] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('14');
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
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const payload = {
        name,
        nameAr: nameAr || name,
        contactName: contactName || undefined,
        origin: origin || undefined,
        phone: phone || undefined,
        email: email || undefined,
        taxNumber: taxNumber || undefined,
        leadTimeDays: Number(leadTimeDays) || 14,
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
              <Button variant="danger" size="sm" icon={<Archive size={13} />} onClick={() => setArchiveTarget(r)}>
                {lang === 'ar' ? 'أرشفة' : 'Archive'}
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
          hasPermission('suppliers.create') && (
            <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>
              {t.suppliers.addSupplier}
            </Button>
          )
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
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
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
                  </tr>
                </thead>
                <tbody>
                  {statement.lines.map((l, idx) => (
                    <tr key={idx}>
                      <td className="cell-nowrap tabular-nums">{formatLocalizedDate(l.date, lang)}</td>
                      <td className="cell-nowrap" style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{l.reference}</td>
                      <td className="cell-nowrap tabular-nums" style={{ textAlign: 'end' }}>{formatMoney(l.debit)}</td>
                      <td className="cell-nowrap tabular-nums" style={{ textAlign: 'end' }}>{formatMoney(l.credit)}</td>
                      <td className="cell-nowrap tabular-nums" style={{ textAlign: 'end', fontWeight: 700 }}>{formatMoney(l.runningBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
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
    </div>
  );
};
