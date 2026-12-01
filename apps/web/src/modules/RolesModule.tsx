import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Plus, Pencil, Trash2, Shield, CheckSquare, Square } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { apiRequest, ApiError } from '../services/apiClient';

export interface PermissionItem {
  id: string;
  code: string;
  module: string;
  action: string;
}

export interface RoleItem {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  description: string | null;
  isSystem: boolean;
  usersCount: number;
  permissions: PermissionItem[];
}

export const RolesModule: React.FC = () => {
  const { t, lang, pushNotification } = useApp();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('users:manage');

  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<RoleItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [rolesRes, permsRes] = await Promise.all([
        apiRequest<{ items: RoleItem[] }>('/v1/roles'),
        apiRequest<{ items: PermissionItem[] }>('/v1/roles/permissions'),
      ]);
      setRoles(rolesRes.items);
      setPermissions(permsRes.items);
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : 'Failed to load roles');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const groupedPermissions = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const p of permissions) {
      const list = map.get(p.module) ?? [];
      list.push(p);
      map.set(p.module, list);
    }
    return Array.from(map.entries());
  }, [permissions]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.nameAr.toLowerCase().includes(q) ||
        (r.description ?? '').toLowerCase().includes(q)
    );
  }, [roles, search]);

  const openCreateModal = () => {
    setEditingRole(null);
    setCode('');
    setName('');
    setNameAr('');
    setDescription('');
    setSelectedPerms(new Set(['dashboard:view']));
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (role: RoleItem) => {
    setEditingRole(role);
    setCode(role.code);
    setName(role.name);
    setNameAr(role.nameAr);
    setDescription(role.description ?? '');
    setSelectedPerms(new Set(role.permissions.map((p) => p.code)));
    setFormError(null);
    setModalOpen(true);
  };

  const togglePerm = (permCode: string) => {
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      if (next.has(permCode)) next.delete(permCode);
      else next.add(permCode);
      return next;
    });
  };

  const toggleModuleAll = (perms: PermissionItem[]) => {
    const allSelected = perms.every((p) => selectedPerms.has(p.code));
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      for (const p of perms) {
        if (allSelected) next.delete(p.code);
        else next.add(p.code);
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const permissionCodes = Array.from(selectedPerms);
      if (editingRole) {
        await apiRequest(`/v1/roles/${editingRole.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            nameAr: nameAr || name,
            description: description || undefined,
            permissionCodes,
          }),
        });
        pushNotification({
          title: 'Role Updated',
          titleAr: 'تم تحديث الدور',
          message: `Updated permissions for ${name}`,
          messageAr: `تم تحديث صلاحيات الدور ${nameAr || name}`,
          type: 'success',
        });
      } else {
        await apiRequest('/v1/roles', {
          method: 'POST',
          body: JSON.stringify({
            code: code.trim().toUpperCase(),
            name,
            nameAr: nameAr || name,
            description: description || undefined,
            permissionCodes,
          }),
        });
        pushNotification({
          title: 'Role Created',
          titleAr: 'تم إنشاء الدور',
          message: `Created role ${name}`,
          messageAr: `تم إنشاء الدور ${nameAr || name}`,
          type: 'success',
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save role');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/v1/roles/${deleteTarget.id}`, { method: 'DELETE' });
      pushNotification({
        title: 'Role Deleted',
        titleAr: 'تم حذف الدور',
        message: `${deleteTarget.name} removed`,
        messageAr: `تم حذف الدور ${deleteTarget.nameAr}`,
        type: 'warning',
      });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      pushNotification({
        title: 'Cannot Delete Role',
        titleAr: 'تعذر حذف الدور',
        message: err instanceof ApiError ? err.message : 'Unable to delete role',
        messageAr: err instanceof ApiError ? err.message : 'تعذر حذف الدور',
        type: 'danger',
      });
      setDeleteTarget(null);
    }
  };

  return (
    <div className="module-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={t.roles.title}
        subtitle={t.roles.subtitle}
        actions={
          canManage && (
            <Button variant="primary" icon={<Plus size={16} />} onClick={openCreateModal}>
              {t.roles.createRole}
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

      {loading ? (
        <div className="glass-panel" style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
          {t.common.loading}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: 16,
          }}
        >
          {filteredRoles.map((role) => (
            <div
              key={role.id}
              className="glass-panel"
              style={{
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 11,
                        background: 'rgba(216, 180, 116, 0.12)',
                        border: '1px solid rgba(216, 180, 116, 0.35)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--gold-primary)',
                        flexShrink: 0,
                      }}
                    >
                      <KeyRound size={17} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>
                        {lang === 'ar' ? role.nameAr : role.name}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        {role.code}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Badge tone={role.isSystem ? 'gold' : 'success'} dot={false}>
                      {role.isSystem ? (lang === 'ar' ? 'أساسي' : 'System') : lang === 'ar' ? 'مخصص' : 'Custom'}
                    </Badge>
                    <Badge tone="neutral" dot={false}>
                      {role.usersCount} {lang === 'ar' ? 'مستخدم' : 'users'}
                    </Badge>
                  </div>
                </div>

                {role.description && (
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    {role.description}
                  </p>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 4 }}>
                  {role.permissions.slice(0, 8).map((p) => (
                    <span
                      key={p.code}
                      style={{
                        fontSize: 10.5,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: 'var(--surface-glass)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {p.code}
                    </span>
                  ))}
                  {role.permissions.length > 8 && (
                    <span
                      style={{
                        fontSize: 10.5,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: 'rgba(216, 180, 116, 0.14)',
                        color: 'var(--gold-primary)',
                        fontWeight: 600,
                      }}
                    >
                      +{role.permissions.length - 8} {lang === 'ar' ? 'أخرى' : 'more'}
                    </span>
                  )}
                  {role.permissions.length === 0 && (
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {lang === 'ar' ? 'لا توجد صلاحيات محددة' : 'No permissions assigned'}
                    </span>
                  )}
                </div>
              </div>

              {canManage && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    <Shield size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
                    {role.permissions.length} {lang === 'ar' ? 'صلاحية' : 'permissions'}
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Button
                      variant="glass"
                      size="sm"
                      icon={<Pencil size={13} />}
                      onClick={() => openEditModal(role)}
                    >
                      {t.common.edit}
                    </Button>
                    {!role.isSystem && (
                      <Button
                        variant="danger"
                        size="sm"
                        icon={<Trash2 size={13} />}
                        onClick={() => setDeleteTarget(role)}
                      >
                        {t.common.delete}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidth={720}
        title={
          editingRole
            ? lang === 'ar'
              ? `تعديل الدور: ${editingRole.nameAr}`
              : `Edit Role: ${editingRole.name}`
            : t.roles.createRole
        }
      >
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {formError && <div className="field-error">{formError}</div>}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {!editingRole && (
              <Input
                label={lang === 'ar' ? 'كود الدور (إنجليزي كبير)' : 'Role Code (UPPERCASE)'}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))}
                placeholder="BOUTIQUE_SUPERVISOR"
                required
              />
            )}
            <Input
              label={lang === 'ar' ? 'اسم الدور (بالإنجليزية)' : 'Role Name (EN)'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label={lang === 'ar' ? 'اسم الدور (بالعربية)' : 'Role Name (AR)'}
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              required
            />
            <Input
              label={lang === 'ar' ? 'الوصف' : 'Description'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 340, overflowY: 'auto', paddingInlineEnd: 4 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gold-primary)' }}>
              {lang === 'ar'
                ? `مصفوفة الصلاحيات (${selectedPerms.size} محددة)`
                : `Permission Matrix (${selectedPerms.size} selected)`}
            </div>
            {groupedPermissions.map(([moduleName, perms]) => {
              const allChecked = perms.every((p) => selectedPerms.has(p.code));
              return (
                <div
                  key={moduleName}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    background: 'var(--surface-glass)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 12.5, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      {moduleName}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleModuleAll(perms)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--gold-primary)',
                        fontSize: 11.5,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {allChecked ? <CheckSquare size={14} /> : <Square size={14} />}
                      {allChecked ? (lang === 'ar' ? 'إلغاء الكل' : 'Clear') : lang === 'ar' ? 'تحديد الكل' : 'Select All'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {perms.map((p) => {
                      const active = selectedPerms.has(p.code);
                      return (
                        <button
                          key={p.code}
                          type="button"
                          onClick={() => togglePerm(p.code)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            cursor: 'pointer',
                            border: active
                              ? '1px solid var(--gold-primary)'
                              : '1px solid var(--border-subtle)',
                            background: active ? 'rgba(216, 180, 116, 0.18)' : 'transparent',
                            color: active ? 'var(--gold-primary)' : 'var(--text-secondary)',
                            fontWeight: active ? 600 : 400,
                          }}
                        >
                          {p.action}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="ghost" type="button" onClick={() => setModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? t.common.loading : t.common.save}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={lang === 'ar' ? 'تأكيد حذف الدور' : 'Confirm Delete Role'}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {lang === 'ar'
              ? `هل أنت متأكد من حذف الدور "${deleteTarget?.nameAr}"؟ لا يمكن التراجع عن هذا الإجراء.`
              : `Are you sure you want to delete role "${deleteTarget?.name}"? This action cannot be undone.`}
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button variant="danger" onClick={handleDelete}>
              {t.common.delete}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
