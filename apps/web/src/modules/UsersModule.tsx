import React, { useState, useEffect, useCallback } from 'react';
import {
  UserPlus,
  ShieldOff,
  Pencil,
  Ban,
  CheckCircle2,
  Trash2,
  Activity,
  Clock,
  Receipt,
} from 'lucide-react';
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
import { formatRoleLabel } from '../utils/i18nFormatters';

interface ApiUserItem {
  id: string;
  email: string;
  fullName: string;
  fullNameAr: string;
  phone: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  roles: { code: string; name: string; nameAr: string }[];
}

interface UsersListResponse {
  items: ApiUserItem[];
  meta: { page: number; limit: number; total: number };
}

interface RoleOption {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  permissions?: { code: string }[];
}

interface ShiftMeta {
  id: string;
  status: string;
  openedAt: string;
  closedAt: string | null;
  registerName: string;
  registerNameAr: string;
}

interface ActivityEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  afterData: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

interface ShiftActivityResponse {
  user: ApiUserItem;
  shift: ShiftMeta | null;
  shifts: ShiftMeta[];
  summary: {
    totalActions: number;
    invoicesCount: number;
    invoicesTotal: number;
  };
  activities: ActivityEntry[];
}

export const UsersModule: React.FC = () => {
  const { t, lang, formatMoney, pushNotification } = useApp();
  const { hasPermission, user: currentUser } = useAuth();
  const canCreate = hasPermission('users:create');
  const canEditProfile = hasPermission('users:edit');
  const canManage = hasPermission('users:manage');
  const isSuperAdmin = currentUser?.roles?.includes('SUPER_ADMIN') ?? false;
  const isOwner = currentUser?.roles?.includes('OWNER') ?? false;
  const actorPermSet = new Set(
    (currentUser?.permissions ?? []).map((p) => p.replace('.', ':'))
  );

  const [users, setUsers] = useState<ApiUserItem[]>([]);
  const [availableRoles, setAvailableRoles] = useState<RoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [fullNameAr, setFullNameAr] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [roleCode, setRoleCode] = useState('CASHIER');
  const [formError, setFormError] = useState<string | null>(null);

  // Edit user & roles modal
  const [editTarget, setEditTarget] = useState<ApiUserItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editNameAr, setEditNameAr] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoleCodes, setEditRoleCodes] = useState<string[]>([]);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ApiUserItem | null>(null);

  // Shift activity modal
  const [activityTarget, setActivityTarget] = useState<ApiUserItem | null>(null);
  const [activityData, setActivityData] = useState<ShiftActivityResponse | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const [usersRes, rolesRes] = await Promise.all([
        apiRequest<UsersListResponse>(`/v1/users${qs}`),
        apiRequest<{ items: RoleOption[] }>('/v1/roles').catch(() => ({ items: [] })),
      ]);
      setUsers(usersRes.items);
      setAvailableRoles(rolesRes.items);
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleToggleStatus = async (user: ApiUserItem) => {
    if (!canManage) return;
    try {
      await apiRequest(`/v1/users/${user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      pushNotification({
        title: user.isActive ? 'User Blocked' : 'User Activated',
        titleAr: user.isActive ? 'تم حظر المستخدم' : 'تم تفعيل المستخدم',
        message: `${user.fullName} is now ${user.isActive ? 'blocked' : 'active'}`,
        messageAr: `${user.fullNameAr} أصبح الآن ${user.isActive ? 'محظوراً' : 'نشطاً'}`,
        type: user.isActive ? 'warning' : 'success',
      });
      await loadUsers();
    } catch (err) {
      pushNotification({
        title: 'Action Denied',
        titleAr: 'تم رفض الإجراء',
        message: err instanceof ApiError ? err.message : 'Unable to update status',
        messageAr: err instanceof ApiError ? err.message : 'تعذر تحديث الحالة',
        type: 'danger',
      });
    }
  };

  const handleRevokeSessions = async (user: ApiUserItem) => {
    if (!canManage) return;
    try {
      await apiRequest(`/v1/users/${user.id}/revoke-sessions`, { method: 'POST' });
      pushNotification({
        title: 'Sessions Revoked',
        titleAr: 'تم إنهاء الجلسات',
        message: `All active sessions revoked for ${user.email}`,
        messageAr: `تم إنهاء جميع الجلسات النشطة للمستخدم ${user.email}`,
        type: 'warning',
      });
    } catch (err) {
      pushNotification({
        title: 'Error',
        titleAr: 'خطأ',
        message: err instanceof ApiError ? err.message : 'Unable to revoke sessions',
        messageAr: err instanceof ApiError ? err.message : 'تعذر إنهاء الجلسات',
        type: 'danger',
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setFormError(null);
    if (!roleCode) {
      setFormError(
        lang === 'ar'
          ? 'لا توجد أدوار مصرح بها ضمن نطاق صلاحياتك'
          : 'No assignable roles available within your permission scope'
      );
      return;
    }
    try {
      await apiRequest('/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          fullNameAr: fullNameAr || fullName,
          email,
          phone: phone || undefined,
          password,
          roleCodes: [roleCode],
        }),
      });
      setCreateOpen(false);
      setFullName('');
      setFullNameAr('');
      setEmail('');
      setPhone('');
      setPassword('');
      await loadUsers();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to create user');
    }
  };

  const openEditModal = (user: ApiUserItem) => {
    setEditTarget(user);
    setEditName(user.fullName);
    setEditNameAr(user.fullNameAr);
    setEditEmail(user.email);
    setEditPassword('');
    setEditPhone(user.phone ?? '');
    setEditRoleCodes(user.roles.map((r) => r.code));
    setEditError(null);
  };

  const toggleEditRole = (code: string) => {
    setEditRoleCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const editingRolesAllowed = canManage && editTarget.id !== currentUser?.id;
    if (editingRolesAllowed && editRoleCodes.length === 0) {
      setEditError(lang === 'ar' ? 'يجب اختيار دور واحد على الأقل' : 'Select at least one role');
      return;
    }
    setEditError(null);
    setSavingEdit(true);
    try {
      if (canEditProfile) {
        await apiRequest(`/v1/users/${editTarget.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: editName,
            fullNameAr: editNameAr || editName,
            phone: editPhone || undefined,
            ...(editEmail.trim() && editEmail.trim().toLowerCase() !== editTarget.email
              ? { email: editEmail.trim().toLowerCase() }
              : {}),
            ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
          }),
        });
      }

      const originalCodes = editTarget.roles.map((r) => r.code).sort().join(',');
      const nextCodes = [...editRoleCodes].sort().join(',');
      if (editingRolesAllowed && originalCodes !== nextCodes) {
        await apiRequest(`/v1/users/${editTarget.id}/roles`, {
          method: 'PATCH',
          body: JSON.stringify({ roleCodes: editRoleCodes }),
        });
      }

      pushNotification({
        title: 'User Updated',
        titleAr: 'تم تحديث المستخدم',
        message: `Updated ${editName}`,
        messageAr: `تم تحديث بيانات وصلاحيات ${editNameAr || editName}`,
        type: 'success',
      });
      setEditTarget(null);
      await loadUsers();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to update user');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/v1/users/${deleteTarget.id}`, { method: 'DELETE' });
      pushNotification({
        title: 'User Deleted',
        titleAr: 'تم حذف المستخدم',
        message: `${deleteTarget.fullName} deleted`,
        messageAr: `تم حذف ${deleteTarget.fullNameAr}`,
        type: 'warning',
      });
      setDeleteTarget(null);
      await loadUsers();
    } catch (err) {
      pushNotification({
        title: 'Cannot Delete User',
        titleAr: 'تعذر حذف المستخدم',
        message: err instanceof ApiError ? err.message : 'Unable to delete user',
        messageAr: err instanceof ApiError ? err.message : 'تعذر حذف المستخدم',
        type: 'danger',
      });
      setDeleteTarget(null);
    }
  };

  const loadShiftActivity = async (user: ApiUserItem, shiftId?: string) => {
    setActivityTarget(user);
    setActivityLoading(true);
    setActivityError(null);
    try {
      const qs = shiftId ? `?shiftId=${encodeURIComponent(shiftId)}` : '';
      const res = await apiRequest<ShiftActivityResponse>(`/v1/users/${user.id}/shift-activity${qs}`);
      setActivityData(res);
    } catch (err) {
      setActivityError(err instanceof ApiError ? err.message : 'Failed to load shift activity');
    } finally {
      setActivityLoading(false);
    }
  };

  const isRoleWithinScope = (r: RoleOption): boolean => {
    if (r.code === 'SUPER_ADMIN' && !isSuperAdmin) return false;
    if (r.code === 'OWNER' && !isSuperAdmin && !isOwner) return false;
    if (isSuperAdmin) return true;
    return (r.permissions ?? []).every((p) => actorPermSet.has(p.code.replace('.', ':')));
  };

  const assignableRoles = (
    availableRoles.length
      ? availableRoles
      : [
          { id: '1', code: 'STORE_MANAGER', name: formatRoleLabel('STORE_MANAGER', 'en'), nameAr: formatRoleLabel('STORE_MANAGER', 'ar') },
          { id: '2', code: 'ACCOUNTANT', name: formatRoleLabel('ACCOUNTANT', 'en'), nameAr: formatRoleLabel('ACCOUNTANT', 'ar') },
          { id: '3', code: 'INVENTORY_MANAGER', name: formatRoleLabel('INVENTORY_MANAGER', 'en'), nameAr: formatRoleLabel('INVENTORY_MANAGER', 'ar') },
          { id: '4', code: 'CASHIER', name: formatRoleLabel('CASHIER', 'en'), nameAr: formatRoleLabel('CASHIER', 'ar') },
          { id: '5', code: 'SALES_EMPLOYEE', name: formatRoleLabel('SALES_EMPLOYEE', 'en'), nameAr: formatRoleLabel('SALES_EMPLOYEE', 'ar') },
        ]
  ).filter(isRoleWithinScope);

  const canManageTarget = (target: ApiUserItem): boolean => {
    if (isSuperAdmin) return true;
    const codes = target.roles.map((rl) => rl.code);
    if (codes.includes('SUPER_ADMIN')) return false;
    if (codes.includes('OWNER') && !isOwner) return false;
    return true;
  };

  const columns: Column<ApiUserItem>[] = [
    {
      key: 'name',
      header: lang === 'ar' ? 'المستخدم' : 'User',
      render: (r) => (
        <div className="cell-nowrap">
          <div style={{ fontWeight: 600 }}>{lang === 'ar' ? r.fullNameAr : r.fullName}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {r.email}
            {r.phone ? ` • ${r.phone}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'roles',
      header: t.users.role,
      render: (r) => (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {r.roles.map((role) => (
            <Badge key={role.code} tone="gold" dot={false}>
              {lang === 'ar' ? role.nameAr : role.name}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      header: t.common.status,
      align: 'center',
      render: (r) => (
        <Badge tone={r.isActive ? 'success' : 'danger'}>
          {r.isActive ? t.status.active : lang === 'ar' ? 'محظور' : 'Blocked'}
        </Badge>
      ),
    },
    {
      key: 'shiftActivity',
      header: lang === 'ar' ? 'سجل الوردية' : 'Shift Activity',
      align: 'center',
      render: (r) => (
        <Button
          variant="gold-glass"
          size="sm"
          icon={<Activity size={13} />}
          onClick={() => loadShiftActivity(r)}
        >
          {lang === 'ar' ? 'عمليات الوردية' : 'Shift Ops'}
        </Button>
      ),
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) => (
        <div className="table-actions" style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {(canEditProfile || (canManage && r.id !== currentUser?.id)) && canManageTarget(r) && (
            <Button
              variant="gold-glass"
              size="sm"
              icon={<Pencil size={13} />}
              onClick={() => openEditModal(r)}
            >
              {t.common.edit}
            </Button>
          )}
          {canManage && r.id !== currentUser?.id && canManageTarget(r) && (
            <>
              <Button
                variant={r.isActive ? 'danger' : 'glass'}
                size="sm"
                icon={r.isActive ? <Ban size={13} /> : <CheckCircle2 size={13} />}
                onClick={() => handleToggleStatus(r)}
              >
                {r.isActive ? (lang === 'ar' ? 'حظر' : 'Block') : lang === 'ar' ? 'تفعيل' : 'Unblock'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<ShieldOff size={13} />}
                onClick={() => handleRevokeSessions(r)}
                title={lang === 'ar' ? 'إنهاء الجلسات' : 'Revoke Sessions'}
              >
                {lang === 'ar' ? 'جلسات' : 'Revoke'}
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 size={13} />}
                onClick={() => setDeleteTarget(r)}
                title={t.common.delete}
              >
                {t.common.delete}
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
        title={t.users.title}
        subtitle={t.users.subtitle}
        actions={
          canCreate && (
            <Button
              variant="primary"
              icon={<UserPlus size={16} />}
              onClick={() => {
                if (!assignableRoles.some((r) => r.code === roleCode)) {
                  setRoleCode(assignableRoles[0]?.code ?? '');
                }
                setFormError(null);
                setCreateOpen(true);
              }}
            >
              {t.users.inviteUser}
            </Button>
          )
        }
      />

      <SearchFilterBar search={search} onSearchChange={setSearch} placeholder={t.common.search} />

      {apiError && (
        <div
          className="glass-panel"
          style={{
            padding: 14,
            borderColor: 'var(--status-danger)',
            color: 'var(--status-danger)',
            fontSize: 13,
          }}
        >
          {apiError}
        </div>
      )}

      <DataTable
        columns={columns}
        data={users}
        rowKey={(r) => r.id}
        loading={loading}
        onResetFilters={() => setSearch('')}
      />

      {/* Add User Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t.users.inviteUser}>
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {formError && <div className="field-error">{formError}</div>}
          <Input
            label={lang === 'ar' ? 'الاسم الكامل (بالإنجليزية)' : 'Full Name (EN)'}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label={lang === 'ar' ? 'الاسم الكامل (بالعربية)' : 'Full Name (AR)'}
            value={fullNameAr}
            onChange={(e) => setFullNameAr(e.target.value)}
            required
          />
          <Input
            label={lang === 'ar' ? 'البريد الإلكتروني للعمل' : 'Work Email'}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label={lang === 'ar' ? 'رقم الجوال (اختياري)' : 'Phone (Optional)'}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Input
            label={lang === 'ar' ? 'كلمة المرور الأولية' : 'Initial Password'}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={lang === 'ar' ? '8 أحرف على الأقل (كبيرة وصغيرة ورقم ورمز)' : 'Min 8 chars, upper, lower, number, symbol'}
            required
          />
          <Select
            label={t.users.role}
            value={roleCode}
            onChange={(e) => setRoleCode(e.target.value)}
            options={assignableRoles.map((r) => ({
              value: r.code,
              label: lang === 'ar' ? r.nameAr : r.name,
            }))}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <Button variant="ghost" type="button" onClick={() => setCreateOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" type="submit">
              {t.common.save}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit User & Roles Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={
          editTarget
            ? lang === 'ar'
              ? `تعديل المستخدم: ${editTarget.fullNameAr}`
              : `Edit User: ${editTarget.fullName}`
            : ''
        }
      >
        <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {editError && <div className="field-error">{editError}</div>}
          {canEditProfile && (
            <>
              <Input
                label={lang === 'ar' ? 'الاسم الكامل (بالإنجليزية)' : 'Full Name (EN)'}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
              <Input
                label={lang === 'ar' ? 'الاسم الكامل (بالعربية)' : 'Full Name (AR)'}
                value={editNameAr}
                onChange={(e) => setEditNameAr(e.target.value)}
                required
              />
              <Input
                label={lang === 'ar' ? 'رقم الجوال' : 'Phone'}
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'var(--surface-glass)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gold-primary)' }}>
                  {lang === 'ar'
                    ? 'بيانات الدخول (الويب وتطبيق الموبايل)'
                    : 'Login Credentials (Web & Mobile App)'}
                </div>
                <Input
                  label={lang === 'ar' ? 'البريد الإلكتروني للدخول' : 'Login Email'}
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  required
                />
                <Input
                  label={lang === 'ar' ? 'كلمة مرور جديدة (اتركه فارغاً للإبقاء على الحالية)' : 'New Password (leave blank to keep current)'}
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder={lang === 'ar' ? '8 أحرف على الأقل (كبيرة وصغيرة ورقم ورمز)' : 'Min 8 chars, upper, lower, number, symbol'}
                />
              </div>
            </>
          )}

          {canManage && editTarget?.id !== currentUser?.id && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gold-primary)' }}>
                {lang === 'ar' ? 'الأدوار والصلاحيات الممنوحة' : 'Assigned Roles'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {assignableRoles.map((r) => {
                  const selected = editRoleCodes.includes(r.code);
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => toggleEditRole(r.code)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 999,
                        fontSize: 12,
                        cursor: 'pointer',
                        border: selected
                          ? '1px solid var(--gold-primary)'
                          : '1px solid var(--border-subtle)',
                        background: selected ? 'rgba(216, 180, 116, 0.18)' : 'var(--surface-glass)',
                        color: selected ? 'var(--gold-primary)' : 'var(--text-secondary)',
                        fontWeight: selected ? 600 : 400,
                      }}
                    >
                      {lang === 'ar' ? r.nameAr : r.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <Button variant="ghost" type="button" onClick={() => setEditTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" type="submit" disabled={savingEdit}>
              {savingEdit ? t.common.loading : t.common.save}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete User Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={lang === 'ar' ? 'تأكيد حذف المستخدم' : 'Confirm Delete User'}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {lang === 'ar'
              ? `هل أنت متأكد من حذف "${deleteTarget?.fullNameAr}" (${deleteTarget?.email})؟`
              : `Are you sure you want to delete "${deleteTarget?.fullName}" (${deleteTarget?.email})?`}
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button variant="danger" onClick={handleDeleteUser}>
              {t.common.delete}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Shift Activity Log Modal */}
      <Modal
        open={Boolean(activityTarget)}
        onClose={() => {
          setActivityTarget(null);
          setActivityData(null);
        }}
        maxWidth={740}
        title={
          activityTarget
            ? lang === 'ar'
              ? `عمليات الوردية — ${activityTarget.fullNameAr}`
              : `Shift Operations — ${activityTarget.fullName}`
            : ''
        }
      >
        {activityLoading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
            {t.common.loading}
          </div>
        ) : activityError ? (
          <div className="field-error">{activityError}</div>
        ) : activityData ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {activityData.shifts.length > 0 && (
              <Select
                label={lang === 'ar' ? 'اختر الوردية' : 'Select Shift'}
                value={activityData.shift?.id ?? ''}
                onChange={(e) => activityTarget && loadShiftActivity(activityTarget, e.target.value)}
                options={activityData.shifts.map((s) => ({
                  value: s.id,
                  label: `${lang === 'ar' ? s.registerNameAr : s.registerName} • ${new Date(s.openedAt).toLocaleString()} (${s.status})`,
                }))}
              />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <div className="glass-panel" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {lang === 'ar' ? 'إجمالي العمليات' : 'Total Operations'}
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--gold-primary)', marginTop: 4 }}>
                  {activityData.summary.totalActions}
                </div>
              </div>
              <div className="glass-panel" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {lang === 'ar' ? 'فواتير البيع' : 'Sales Invoices'}
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
                  {activityData.summary.invoicesCount}
                </div>
              </div>
              <div className="glass-panel" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {lang === 'ar' ? 'مبيعات الوردية' : 'Shift Sales Total'}
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--status-success)', marginTop: 4 }}>
                  {formatMoney(activityData.summary.invoicesTotal)}
                </div>
              </div>
            </div>

            {!activityData.shift && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {lang === 'ar'
                  ? 'لا توجد وردية نقدية مفتوحة لهذا المستخدم — يتم عرض أحدث عملياته على النظام.'
                  : 'No cash shift linked to this user — showing their latest system operations.'}
              </div>
            )}

            <div style={{ maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {activityData.activities.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  {lang === 'ar' ? 'لا توجد عمليات مسجلة في هذه الوردية.' : 'No operations recorded in this shift.'}
                </div>
              ) : (
                activityData.activities.map((act) => (
                  <div
                    key={act.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--surface-glass)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          background: 'rgba(216, 180, 116, 0.14)',
                          color: 'var(--gold-primary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Receipt size={14} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{act.action}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {act.entityType}
                          {act.entityId ? ` • ${act.entityId.slice(0, 8)}...` : ''}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={12} />
                      {new Date(act.createdAt).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};
