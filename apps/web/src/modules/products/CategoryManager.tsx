import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Power, ArrowLeft, ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { DataTable, Column } from '../../components/ui/DataTable';
import { SearchFilterBar } from '../../components/ui/SearchFilterBar';
import { apiRequest, ApiError } from '../../services/apiClient';

export interface ManagedCategory {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  isActive: boolean;
  productCount: number;
}

type StatusFilter = 'all' | 'active' | 'inactive';

/** Mirrors the server rule: starts with a letter, then uppercase letters / digits / underscores (2-64). */
const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

interface CategoryManagerProps {
  open: boolean;
  /** Open directly on the "Add Category" form. */
  startInCreate?: boolean;
  onClose: () => void;
  /** Called after any create/edit/status change so the host screen can refresh its category list. */
  onChanged: () => void;
}

/** Category management dialog hosted inside the Products module (list, search, create, edit, activate). */
export const CategoryManager: React.FC<CategoryManagerProps> = ({
  open,
  startInCreate = false,
  onClose,
  onChanged,
}) => {
  const { lang, dir, pushNotification } = useApp();
  const { hasPermission } = useAuth();
  const ar = lang === 'ar';
  const canCreate = hasPermission('products:create');
  const canEdit = hasPermission('products:edit');

  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<ManagedCategory | null>(null);

  const [rows, setRows] = useState<ManagedCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (status !== 'all') params.set('status', status);
      const qs = params.toString();
      setRows(await apiRequest<ManagedCategory[]>(`/v1/categories${qs ? `?${qs}` : ''}`));
    } catch (err) {
      setListError(err instanceof ApiError ? err.message : ar ? 'تعذر تحميل الفئات' : 'Failed to load categories');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, status, ar]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setCode('');
    setName('');
    setNameAr('');
    setFormError(null);
    setView('form');
  }, []);

  // Reset to the requested starting view every time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setSearch('');
    setDebouncedSearch('');
    setStatus('all');
    if (startInCreate && canCreate) openCreate();
    else setView('list');
  }, [open, startInCreate, canCreate, openCreate]);

  useEffect(() => {
    if (open && view === 'list') void load();
  }, [open, view, load]);

  const openEdit = (cat: ManagedCategory) => {
    setEditing(cat);
    setCode(cat.code);
    setName(cat.name);
    setNameAr(cat.nameAr);
    setFormError(null);
    setView('form');
  };

  const errorMessage = (err: unknown): string => {
    if (err instanceof ApiError) {
      if (err.status === 409) {
        const raw = err.message.toLowerCase();
        if (raw.includes('code')) return ar ? 'رمز الفئة مستخدم بالفعل.' : 'This category code already exists.';
        if (raw.includes('english')) return ar ? 'اسم الفئة بالإنجليزية مستخدم بالفعل.' : 'A category with this English name already exists.';
        if (raw.includes('arabic')) return ar ? 'اسم الفئة بالعربية مستخدم بالفعل.' : 'A category with this Arabic name already exists.';
      }
      return err.message;
    }
    return ar ? 'تعذر حفظ الفئة' : 'Failed to save category';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const cleanName = name.trim().replace(/\s+/g, ' ');
    const cleanNameAr = nameAr.trim().replace(/\s+/g, ' ');
    const cleanCode = code.trim().toUpperCase();

    if (!editing && !CODE_PATTERN.test(cleanCode)) {
      setFormError(
        ar
          ? 'رمز الفئة: حروف إنجليزية كبيرة وأرقام وشرطة سفلية فقط، يبدأ بحرف (2–64 خانة).'
          : 'Code must start with a letter and use only A–Z, 0–9 and underscores (2–64 characters).'
      );
      return;
    }
    if (!cleanName || !cleanNameAr) {
      setFormError(ar ? 'الاسم بالعربية والإنجليزية مطلوبان.' : 'Both the English and Arabic names are required.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await apiRequest(`/v1/categories/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: cleanName, nameAr: cleanNameAr }),
        });
      } else {
        await apiRequest('/v1/categories', {
          method: 'POST',
          body: JSON.stringify({ code: cleanCode, name: cleanName, nameAr: cleanNameAr }),
        });
      }
      pushNotification({
        title: editing ? 'Category Updated' : 'Category Created',
        titleAr: editing ? 'تم تحديث الفئة' : 'تمت إضافة الفئة',
        message: cleanName,
        messageAr: cleanNameAr,
        type: 'success',
      });
      onChanged();
      setView('list');
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (cat: ManagedCategory) => {
    try {
      await apiRequest(`/v1/categories/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      pushNotification({
        title: cat.isActive ? 'Category Deactivated' : 'Category Activated',
        titleAr: cat.isActive ? 'تم تعطيل الفئة' : 'تم تفعيل الفئة',
        message: cat.name,
        messageAr: cat.nameAr,
        type: cat.isActive ? 'warning' : 'success',
      });
      onChanged();
      await load();
    } catch (err) {
      pushNotification({
        title: 'Action Denied',
        titleAr: 'تم رفض الإجراء',
        message: errorMessage(err),
        messageAr: errorMessage(err),
        type: 'danger',
      });
    }
  };

  const columns: Column<ManagedCategory>[] = useMemo(
    () => [
      {
        key: 'code',
        header: ar ? 'الرمز' : 'Code',
        render: (r) => (
          <span className="cell-nowrap" style={{ fontFamily: 'monospace', fontSize: 12.5 }}>
            {r.code}
          </span>
        ),
      },
      {
        key: 'name',
        header: ar ? 'الاسم' : 'Name',
        render: (r) => (
          <div className="cell-nowrap">
            <div style={{ fontWeight: 600 }}>{ar ? r.nameAr : r.name}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{ar ? r.name : r.nameAr}</div>
          </div>
        ),
      },
      {
        key: 'products',
        header: ar ? 'المنتجات' : 'Products',
        align: 'center',
        render: (r) => <span className="tabular-nums">{r.productCount}</span>,
      },
      {
        key: 'status',
        header: ar ? 'الحالة' : 'Status',
        align: 'center',
        render: (r) => (
          <Badge tone={r.isActive ? 'success' : 'neutral'}>
            {r.isActive ? (ar ? 'مفعّلة' : 'Active') : ar ? 'معطّلة' : 'Inactive'}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: ar ? 'إجراءات' : 'Actions',
        align: 'end',
        render: (r) =>
          canEdit ? (
            <div className="table-actions">
              <Button variant="glass" size="sm" icon={<Pencil size={13} />} onClick={() => openEdit(r)}>
                {ar ? 'تعديل' : 'Edit'}
              </Button>
              <Button
                variant={r.isActive ? 'danger' : 'glass'}
                size="sm"
                icon={<Power size={13} />}
                onClick={() => toggleActive(r)}
              >
                {r.isActive ? (ar ? 'تعطيل' : 'Deactivate') : ar ? 'تفعيل' : 'Activate'}
              </Button>
            </div>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ar, canEdit]
  );

  const title =
    view === 'form'
      ? editing
        ? ar ? 'تعديل الفئة' : 'Edit Category'
        : ar ? 'إضافة فئة' : 'Add Category'
      : ar ? 'إدارة فئات المنتجات' : 'Product Categories';

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth={view === 'list' ? 860 : 520}>
      {view === 'list' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <SearchFilterBar
            search={search}
            onSearchChange={setSearch}
            placeholder={ar ? 'ابحث بالاسم أو الرمز...' : 'Search by name or code...'}
            pills={[
              { id: 'all', label: ar ? 'الكل' : 'All' },
              { id: 'active', label: ar ? 'مفعّلة' : 'Active' },
              { id: 'inactive', label: ar ? 'معطّلة' : 'Inactive' },
            ]}
            activePill={status}
            onPillChange={(id) => setStatus(id as StatusFilter)}
            rightActions={
              canCreate ? (
                <Button variant="primary" size="md" icon={<Plus size={16} />} onClick={openCreate}>
                  {ar ? 'إضافة فئة' : 'Add Category'}
                </Button>
              ) : undefined
            }
          />
          {listError && <div className="field-error">{listError}</div>}
          <DataTable
            columns={columns}
            data={rows}
            rowKey={(r) => r.id}
            loading={loading}
            onResetFilters={() => {
              setSearch('');
              setStatus('all');
            }}
          />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {ar
              ? 'لا يمكن حذف الفئات. عطّل الفئة لإخفائها من المنتجات الجديدة؛ المنتجات الحالية تحتفظ بفئتها.'
              : 'Categories cannot be deleted. Deactivate a category to hide it from new products; existing products keep their category.'}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {formError && <div className="field-error">{formError}</div>}
          <Input
            label={ar ? 'رمز الفئة' : 'Category Code'}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))}
            placeholder="ANKLETS"
            disabled={!!editing}
            maxLength={64}
            dir="ltr"
          />
          <Input
            label={ar ? 'الاسم (بالإنجليزية)' : 'Name (EN)'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            dir="ltr"
          />
          <Input
            label={ar ? 'الاسم (بالعربية)' : 'Name (AR)'}
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            maxLength={120}
            dir="rtl"
          />
          {editing && (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {ar ? 'لا يمكن تغيير رمز الفئة بعد إنشائها.' : 'The category code cannot be changed after creation.'}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <Button type="button" variant="ghost" icon={<BackIcon size={14} />} onClick={() => setView('list')}>
              {ar ? 'رجوع' : 'Back'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (ar ? 'جاري الحفظ...' : 'Saving...') : ar ? 'حفظ' : 'Save'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
