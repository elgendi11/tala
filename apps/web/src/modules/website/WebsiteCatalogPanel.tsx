import React, { useEffect, useMemo, useState } from 'react';
import { Check, Globe, GripVertical, Layers, Pencil, Plus, Search, Sparkles } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { apiRequest, ApiError } from '../../services/apiClient';
import {
  MediaUploadField,
  PublishStatus,
  statusBadgeTone,
  WebsiteCategoryRow,
  WebsiteCollectionRow,
  WebsiteProductRow,
  WebsiteSettingsData,
} from './websiteTypes';

interface NotifyFn {
  (msgAr: string, msgEn: string, type?: 'success' | 'danger'): void;
}

const slugify = (val: string) =>
  val
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

/* ===================== 1. CATEGORIES PANEL ===================== */
export const WebsiteCategoriesPanel: React.FC<{
  lang: 'ar' | 'en';
  categories: WebsiteCategoryRow[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: NotifyFn;
}> = ({ lang, categories, canManage, onRefresh, notify }) => {
  const [editing, setEditing] = useState<WebsiteCategoryRow | null>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [slug, setSlug] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [displayNameAr, setDisplayNameAr] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [mobileImageUrl, setMobileImageUrl] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoTitleAr, setSeoTitleAr] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [seoDescriptionAr, setSeoDescriptionAr] = useState('');
  const [saving, setSaving] = useState(false);

  const openEdit = (cat: WebsiteCategoryRow) => {
    const m = cat.websiteMeta;
    setEditing(cat);
    setIsVisible(m?.isVisible ?? false);
    setIsFeatured(m?.isFeatured ?? false);
    setSlug(m?.slug || slugify(cat.name) || cat.code.toLowerCase());
    setDisplayName(m?.displayName || cat.name);
    setDisplayNameAr(m?.displayNameAr || cat.nameAr);
    setDescription(m?.description || '');
    setDescriptionAr(m?.descriptionAr || '');
    setCoverImageUrl(m?.coverImageUrl || '');
    setMobileImageUrl(m?.mobileImageUrl || '');
    setDisplayOrder(String(m?.displayOrder ?? 0));
    setSeoTitle(m?.seoTitle || '');
    setSeoTitleAr(m?.seoTitleAr || '');
    setSeoDescription(m?.seoDescription || '');
    setSeoDescriptionAr(m?.seoDescriptionAr || '');
  };

  const quickToggleVisibility = async (cat: WebsiteCategoryRow) => {
    if (!canManage) return;
    const m = cat.websiteMeta;
    try {
      await apiRequest(`/v1/admin/website/categories/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isVisible: !(m?.isVisible ?? false),
          isFeatured: m?.isFeatured ?? false,
          slug: m?.slug || slugify(cat.name) || cat.code.toLowerCase(),
          displayOrder: m?.displayOrder ?? 0,
        }),
      });
      await onRefresh();
      notify('تم تحديث ظهور الفئة على الموقع', 'Category website visibility updated');
    } catch (e) {
      notify(
        e instanceof ApiError ? e.message : 'فشل تحديث الفئة',
        e instanceof ApiError ? e.message : 'Failed to update category',
        'danger'
      );
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiRequest(`/v1/admin/website/categories/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isVisible,
          isFeatured,
          slug: slug.trim() || slugify(editing.name) || editing.code.toLowerCase(),
          displayName: displayName.trim() || undefined,
          displayNameAr: displayNameAr.trim() || undefined,
          description: description.trim() || undefined,
          descriptionAr: descriptionAr.trim() || undefined,
          coverImageUrl: coverImageUrl.trim() || undefined,
          mobileImageUrl: mobileImageUrl.trim() || undefined,
          displayOrder: Number(displayOrder) || 0,
          seoTitle: seoTitle.trim() || undefined,
          seoTitleAr: seoTitleAr.trim() || undefined,
          seoDescription: seoDescription.trim() || undefined,
          seoDescriptionAr: seoDescriptionAr.trim() || undefined,
        }),
      });
      setEditing(null);
      await onRefresh();
      notify('تم حفظ إعدادات الفئة', 'Category website settings saved');
    } catch (err) {
      notify(
        err instanceof ApiError ? err.message : 'تعذر حفظ الفئة',
        err instanceof ApiError ? err.message : 'Failed to save category',
        'danger'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
        {lang === 'ar'
          ? 'إظهار أو إخفاء فئات النظام وتعديل صورها وعناوين SEO دون التأثير على الفئات التشغيلية أو المخزون.'
          : 'Control website visibility, editorial photography, and SEO per ERP category without affecting operational inventory.'}
      </p>

      <div className="glass-panel" style={{ overflowX: 'auto' }}>
        <table className="luxury-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>{lang === 'ar' ? 'الصورة' : 'Cover'}</th>
              <th>{lang === 'ar' ? 'الفئة (ERP)' : 'ERP Category'}</th>
              <th>{lang === 'ar' ? 'الرابط (Slug)' : 'Public Slug'}</th>
              <th>{lang === 'ar' ? 'الترتيب' : 'Order'}</th>
              <th>{lang === 'ar' ? 'الحالة' : 'Website Status'}</th>
              <th>{lang === 'ar' ? 'الإجراءات' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => {
              const visible = cat.websiteMeta?.isVisible ?? false;
              const featured = cat.websiteMeta?.isFeatured ?? false;
              return (
                <tr key={cat.id}>
                  <td>
                    {cat.websiteMeta?.coverImageUrl ? (
                      <img
                        src={cat.websiteMeta.coverImageUrl}
                        alt={cat.name}
                        style={{ width: 52, height: 38, objectFit: 'cover', borderRadius: 8 }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 52,
                          height: 38,
                          borderRadius: 8,
                          background: 'var(--surface-2)',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 11,
                          color: 'var(--text-muted)',
                        }}
                      >
                        —
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{lang === 'ar' ? cat.nameAr : cat.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{cat.code}</div>
                  </td>
                  <td>
                    <code>{cat.websiteMeta?.slug || slugify(cat.name)}</code>
                  </td>
                  <td>{cat.websiteMeta?.displayOrder ?? 0}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <Badge tone={visible ? 'success' : 'neutral'}>
                        {visible ? (lang === 'ar' ? 'ظاهر بالموقع' : 'Visible') : lang === 'ar' ? 'مخفي' : 'Hidden'}
                      </Badge>
                      {featured && <Badge tone="gold">{lang === 'ar' ? 'مميز' : 'Featured'}</Badge>}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {canManage && (
                        <>
                          <Button size="sm" variant="glass" onClick={() => quickToggleVisibility(cat)}>
                            {visible ? (lang === 'ar' ? 'إخفاء' : 'Hide') : lang === 'ar' ? 'إظهار' : 'Show'}
                          </Button>
                          <Button size="sm" variant="gold-glass" icon={<Pencil size={13} />} onClick={() => openEdit(cat)}>
                            {lang === 'ar' ? 'إعدادات' : 'Edit'}
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={
          editing
            ? `${lang === 'ar' ? 'إعدادات الفئة:' : 'Category Settings:'} ${lang === 'ar' ? editing.nameAr : editing.name}`
            : ''
        }
        maxWidth={680}
      >
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={isVisible} onChange={(e) => setIsVisible(e.target.checked)} />
              {lang === 'ar' ? 'إظهار في الموقع العام' : 'Visible on Public Storefront'}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
              {lang === 'ar' ? 'فئة مميزة بالصفحة الرئيسية' : 'Featured on Homepage'}
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12 }}>
            <Input label="Slug" value={slug} onChange={(e) => setSlug(e.target.value)} required />
            <Input label={lang === 'ar' ? 'الترتيب' : 'Order'} type="number" value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="Display Name (EN)" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            <Input label="الاسم المعروض (AR)" value={displayNameAr} onChange={(e) => setDisplayNameAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="Description (EN)" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Input label="الوصف (AR)" value={descriptionAr} onChange={(e) => setDescriptionAr(e.target.value)} />
          </div>
          <MediaUploadField
            label={lang === 'ar' ? 'صورة غلاف الفئة' : 'Category Cover Image'}
            value={coverImageUrl}
            onChange={setCoverImageUrl}
            folder="categories"
            lang={lang}
          />
          <MediaUploadField
            label={lang === 'ar' ? 'صورة الجوال (اختياري)' : 'Mobile Cover Image (Optional)'}
            value={mobileImageUrl}
            onChange={setMobileImageUrl}
            folder="categories"
            lang={lang}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="SEO Title (EN)" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
            <Input label="عنوان SEO (AR)" value={seoTitleAr} onChange={(e) => setSeoTitleAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="SEO Description (EN)" value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} />
            <Input label="وصف SEO (AR)" value={seoDescriptionAr} onChange={(e) => setSeoDescriptionAr(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

/* ===================== 2. PRODUCTS PANEL ===================== */
export const WebsiteProductsPanel: React.FC<{
  lang: 'ar' | 'en';
  products: WebsiteProductRow[];
  formatMoney: (v: number) => string;
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: NotifyFn;
}> = ({ lang, products, formatMoney, canManage, onRefresh, notify }) => {
  const [search, setSearch] = useState('');
  const [pubFilter, setPubFilter] = useState<'ALL' | 'PUBLISHED' | 'UNPUBLISHED'>('ALL');
  const [editing, setEditing] = useState<WebsiteProductRow | null>(null);

  const [isPublished, setIsPublished] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [isNewArrival, setIsNewArrival] = useState(false);
  const [showPrice, setShowPrice] = useState(true);
  const [showAvailability, setShowAvailability] = useState(true);
  const [slug, setSlug] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [displayNameAr, setDisplayNameAr] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoTitleAr, setSeoTitleAr] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [seoDescriptionAr, setSeoDescriptionAr] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const pub = p.websiteMeta?.isPublished ?? false;
      if (pubFilter === 'PUBLISHED' && !pub) return false;
      if (pubFilter === 'UNPUBLISHED' && pub) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.nameAr.toLowerCase().includes(q) ||
        p.category.name.toLowerCase().includes(q) ||
        p.category.nameAr.toLowerCase().includes(q)
      );
    });
  }, [products, search, pubFilter]);

  const openEdit = (p: WebsiteProductRow) => {
    const m = p.websiteMeta;
    setEditing(p);
    setIsPublished(m?.isPublished ?? false);
    setIsFeatured(m?.isFeatured ?? false);
    setIsNewArrival(m?.isNewArrival ?? false);
    setShowPrice(m?.showPrice ?? true);
    setShowAvailability(m?.showAvailability ?? true);
    setSlug(m?.slug || slugify(p.name) || p.id.slice(0, 8));
    setDisplayName(m?.displayName || p.name);
    setDisplayNameAr(m?.displayNameAr || p.nameAr);
    setDescription(m?.description || '');
    setDescriptionAr(m?.descriptionAr || '');
    setSeoTitle(m?.seoTitle || '');
    setSeoTitleAr(m?.seoTitleAr || '');
    setSeoDescription(m?.seoDescription || '');
    setSeoDescriptionAr(m?.seoDescriptionAr || '');
  };

  const quickTogglePublish = async (p: WebsiteProductRow) => {
    if (!canManage) return;
    const m = p.websiteMeta;
    try {
      await apiRequest(`/v1/admin/website/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isPublished: !(m?.isPublished ?? false),
          isFeatured: m?.isFeatured ?? false,
          isNewArrival: m?.isNewArrival ?? false,
          showPrice: m?.showPrice ?? true,
          showAvailability: m?.showAvailability ?? true,
          slug: m?.slug || slugify(p.name) || p.id.slice(0, 8),
        }),
      });
      await onRefresh();
      notify('تم تحديث حالة نشر المنتج على الموقع', 'Product publish status updated');
    } catch (err) {
      notify(
        err instanceof ApiError ? err.message : 'تعذر تحديث المنتج',
        err instanceof ApiError ? err.message : 'Failed to update product',
        'danger'
      );
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiRequest(`/v1/admin/website/products/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isPublished,
          isFeatured,
          isNewArrival,
          showPrice,
          showAvailability,
          slug: slug.trim() || slugify(editing.name) || editing.id.slice(0, 8),
          displayName: displayName.trim() || undefined,
          displayNameAr: displayNameAr.trim() || undefined,
          description: description.trim() || undefined,
          descriptionAr: descriptionAr.trim() || undefined,
          seoTitle: seoTitle.trim() || undefined,
          seoTitleAr: seoTitleAr.trim() || undefined,
          seoDescription: seoDescription.trim() || undefined,
          seoDescriptionAr: seoDescriptionAr.trim() || undefined,
        }),
      });
      setEditing(null);
      await onRefresh();
      notify('تم حفظ إعدادات المنتج للموقع', 'Website product merchandising saved');
    } catch (err) {
      notify(
        err instanceof ApiError ? err.message : 'فشل الحفظ',
        err instanceof ApiError ? err.message : 'Save failed',
        'danger'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ minWidth: 260, flex: '1 1 280px' }}>
          <Input
            icon={<Search size={15} />}
            placeholder={lang === 'ar' ? 'ابحث باسم المنتج أو الفئة...' : 'Search product or category...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
          />
        </div>
        <div style={{ width: 200 }}>
          <Select
            value={pubFilter}
            onChange={(e) => setPubFilter(e.target.value as 'ALL' | 'PUBLISHED' | 'UNPUBLISHED')}
            options={[
              { value: 'ALL', label: lang === 'ar' ? 'كل المنتجات' : 'All Products' },
              { value: 'PUBLISHED', label: lang === 'ar' ? 'منشور بالموقع' : 'Published Only' },
              { value: 'UNPUBLISHED', label: lang === 'ar' ? 'غير منشور' : 'Unpublished Only' },
            ]}
          />
        </div>
      </div>

      <div className="glass-panel" style={{ overflowX: 'auto' }}>
        <table className="luxury-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>{lang === 'ar' ? 'المنتج (ERP)' : 'ERP Product'}</th>
              <th>{lang === 'ar' ? 'الفئة' : 'Category'}</th>
              <th>{lang === 'ar' ? 'سعر البيع' : 'Retail Price'}</th>
              <th>{lang === 'ar' ? 'حالة الموقع' : 'Website Flags'}</th>
              <th>{lang === 'ar' ? 'الإجراءات' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => {
              const m = p.websiteMeta;
              const pub = m?.isPublished ?? false;
              const thumb = p.images.find((i) => i.isPrimary)?.url || p.images[0]?.url;
              return (
                <tr key={p.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {thumb && (
                        <img
                          src={thumb}
                          alt={p.name}
                          style={{ width: 38, height: 38, objectFit: 'cover', borderRadius: 8 }}
                        />
                      )}
                      <div>
                        <div style={{ fontWeight: 600 }}>{lang === 'ar' ? p.nameAr : p.name}</div>
                        {m?.slug && <code style={{ fontSize: 11, color: 'var(--text-muted)' }}>/{m.slug}</code>}
                      </div>
                    </div>
                  </td>
                  <td>{lang === 'ar' ? p.category.nameAr : p.category.name}</td>
                  <td>{formatMoney(Number(p.sellingPrice || 0))}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <Badge tone={pub ? 'success' : 'neutral'}>
                        {pub ? (lang === 'ar' ? 'منشور' : 'Published') : lang === 'ar' ? 'مسودة' : 'Private'}
                      </Badge>
                      {m?.isFeatured && <Badge tone="gold">{lang === 'ar' ? 'مميز' : 'Featured'}</Badge>}
                      {m?.isNewArrival && <Badge tone="gold">{lang === 'ar' ? 'وصل حديثاً' : 'New'}</Badge>}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {canManage && (
                        <>
                          <Button size="sm" variant="glass" onClick={() => quickTogglePublish(p)}>
                            {pub ? (lang === 'ar' ? 'إلغاء النشر' : 'Unpublish') : lang === 'ar' ? 'نشر' : 'Publish'}
                          </Button>
                          <Button size="sm" variant="gold-glass" icon={<Pencil size={13} />} onClick={() => openEdit(p)}>
                            {lang === 'ar' ? 'تخصيص' : 'Merchandise'}
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={
          editing
            ? `${lang === 'ar' ? 'إعدادات عرض المنتج:' : 'Product Website Controls:'} ${lang === 'ar' ? editing.nameAr : editing.name}`
            : ''
        }
        maxWidth={680}
      >
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
              {lang === 'ar' ? 'نشر على الموقع' : 'Published'}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
              {lang === 'ar' ? 'منتج مميز' : 'Featured'}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={isNewArrival} onChange={(e) => setIsNewArrival(e.target.checked)} />
              {lang === 'ar' ? 'وصل حديثاً' : 'New Arrival'}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
              {lang === 'ar' ? 'إظهار السعر' : 'Show Price'}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={showAvailability} onChange={(e) => setShowAvailability(e.target.checked)} />
              {lang === 'ar' ? 'إظهار التوفر (متاح/غير متاح)' : 'Show Availability'}
            </label>
          </div>
          <Input label="Slug" value={slug} onChange={(e) => setSlug(e.target.value)} required />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="Website Title (EN)" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            <Input label="اسم العرض بالموقع (AR)" value={displayNameAr} onChange={(e) => setDisplayNameAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="Website Description (EN)" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Input label="وصف الموقع (AR)" value={descriptionAr} onChange={(e) => setDescriptionAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="SEO Title (EN)" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
            <Input label="عنوان SEO (AR)" value={seoTitleAr} onChange={(e) => setSeoTitleAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="SEO Description (EN)" value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} />
            <Input label="وصف SEO (AR)" value={seoDescriptionAr} onChange={(e) => setSeoDescriptionAr(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

/* ===================== 3. COLLECTIONS PANEL ===================== */
export const WebsiteCollectionsPanel: React.FC<{
  lang: 'ar' | 'en';
  collections: WebsiteCollectionRow[];
  products: WebsiteProductRow[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: NotifyFn;
}> = ({ lang, collections, products, canManage, onRefresh, notify }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WebsiteCollectionRow | null>(null);
  const [title, setTitle] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [status, setStatus] = useState<PublishStatus>('PUBLISHED');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setTitleAr('');
    setSlug('');
    setDescription('');
    setDescriptionAr('');
    setCoverImageUrl('');
    setStatus('PUBLISHED');
    setDisplayOrder(String(collections.length));
    setSelectedProductIds([]);
    setModalOpen(true);
  };

  const openEdit = (c: WebsiteCollectionRow) => {
    setEditing(c);
    setTitle(c.title);
    setTitleAr(c.titleAr);
    setSlug(c.slug);
    setDescription(c.description || '');
    setDescriptionAr(c.descriptionAr || '');
    setCoverImageUrl(c.coverImageUrl || '');
    setStatus(c.status);
    setDisplayOrder(String(c.displayOrder));
    setSelectedProductIds(c.products.map((x) => x.productId));
    setModalOpen(true);
  };

  const toggleProduct = (id: string) => {
    setSelectedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      title: title.trim(),
      titleAr: titleAr.trim(),
      slug: slug.trim() || slugify(title) || `col-${Date.now()}`,
      description: description.trim() || undefined,
      descriptionAr: descriptionAr.trim() || undefined,
      coverImageUrl: coverImageUrl.trim() || undefined,
      status,
      displayOrder: Number(displayOrder) || 0,
      productIds: selectedProductIds,
    };
    try {
      if (editing) {
        await apiRequest(`/v1/admin/website/collections/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/v1/admin/website/collections', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await onRefresh();
      notify('تم حفظ المجموعة بنجاح', 'Collection saved');
    } catch (err) {
      notify(
        err instanceof ApiError ? err.message : 'تعذر حفظ المجموعة',
        err instanceof ApiError ? err.message : 'Failed to save collection',
        'danger'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          {lang === 'ar'
            ? 'المجموعات التحريرية (Collections) تجمع منتجات ERP مختارة للعرض التسويقي على الموقع.'
            : 'Merchandising collections group curated ERP products for editorial storefront storytelling.'}
        </p>
        {canManage && (
          <Button variant="primary" size="sm" icon={<Plus size={15} />} onClick={openCreate}>
            {lang === 'ar' ? 'إضافة مجموعة' : 'New Collection'}
          </Button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
        {collections.map((c) => (
          <div key={c.id} className="glass-panel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {c.coverImageUrl && (
              <img
                src={c.coverImageUrl}
                alt={c.title}
                style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 10 }}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{lang === 'ar' ? c.titleAr : c.title}</div>
                <code style={{ fontSize: 11, color: 'var(--text-muted)' }}>/{c.slug}</code>
              </div>
              <Badge tone={statusBadgeTone(c.status)}>{c.status}</Badge>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {lang === 'ar' ? `${c.products.length} منتج مرتبط` : `${c.products.length} linked products`}
            </div>
            {canManage && (
              <Button size="sm" variant="gold-glass" icon={<Pencil size={13} />} onClick={() => openEdit(c)}>
                {lang === 'ar' ? 'تعديل المجموعة' : 'Edit Collection'}
              </Button>
            )}
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? (lang === 'ar' ? 'تعديل المجموعة' : 'Edit Collection') : lang === 'ar' ? 'مجموعة جديدة' : 'New Collection'}
        maxWidth={700}
      >
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="Title (EN)" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <Input label="العنوان (AR)" value={titleAr} onChange={(e) => setTitleAr(e.target.value)} required />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px 100px', gap: 12 }}>
            <Input label="Slug" value={slug} onChange={(e) => setSlug(e.target.value)} required />
            <Select
              label={lang === 'ar' ? 'الحالة' : 'Status'}
              value={status}
              onChange={(e) => setStatus(e.target.value as PublishStatus)}
              options={[
                { value: 'DRAFT', label: 'DRAFT' },
                { value: 'SCHEDULED', label: 'SCHEDULED' },
                { value: 'PUBLISHED', label: 'PUBLISHED' },
                { value: 'ARCHIVED', label: 'ARCHIVED' },
              ]}
            />
            <Input label={lang === 'ar' ? 'الترتيب' : 'Order'} type="number" value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label="Description (EN)" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Input label="الوصف (AR)" value={descriptionAr} onChange={(e) => setDescriptionAr(e.target.value)} />
          </div>
          <MediaUploadField
            label={lang === 'ar' ? 'صورة غلاف المجموعة' : 'Collection Cover Image'}
            value={coverImageUrl}
            onChange={setCoverImageUrl}
            folder="collections"
            lang={lang}
          />
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              {lang === 'ar' ? `المنتجات المرتبطة (${selectedProductIds.length})` : `Linked Products (${selectedProductIds.length})`}
            </div>
            <div
              style={{
                maxHeight: 190,
                overflowY: 'auto',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: 8,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                gap: 6,
              }}
            >
              {products.map((p) => {
                const checked = selectedProductIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12,
                      padding: '6px 8px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      background: checked ? 'var(--gold-soft)' : 'transparent',
                    }}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggleProduct(p.id)} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {lang === 'ar' ? p.nameAr : p.name}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

/* ===================== 4. HOMEPAGE & SETTINGS PANEL ===================== */
export const WebsiteSettingsPanel: React.FC<{
  lang: 'ar' | 'en';
  settings: WebsiteSettingsData | null;
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: NotifyFn;
}> = ({ lang, settings, canManage, onRefresh, notify }) => {
  const [isLive, setIsLive] = useState(true);
  const [enablePublicAvailability, setEnablePublicAvailability] = useState(true);
  const [siteName, setSiteName] = useState('TALA');
  const [siteNameAr, setSiteNameAr] = useState('تالا');
  const [defaultLang, setDefaultLang] = useState<'ar' | 'en'>('ar');
  const [logoUrl, setLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storeAddressAr, setStoreAddressAr] = useState('');
  const [instagram, setInstagram] = useState('');
  const [tiktok, setTiktok] = useState('');
  const [defaultSeoTitle, setDefaultSeoTitle] = useState('');
  const [defaultSeoTitleAr, setDefaultSeoTitleAr] = useState('');
  const [defaultSeoDescription, setDefaultSeoDescription] = useState('');
  const [defaultSeoDescriptionAr, setDefaultSeoDescriptionAr] = useState('');
  const [sections, setSections] = useState<{ key: string; enabled: boolean; title?: string; titleAr?: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setIsLive(settings.isLive);
    setEnablePublicAvailability(settings.enablePublicAvailability);
    setSiteName(settings.siteName || 'TALA');
    setSiteNameAr(settings.siteNameAr || 'تالا');
    setDefaultLang(settings.defaultLang || 'ar');
    setLogoUrl(settings.logoUrl || '');
    setFaviconUrl(settings.faviconUrl || '');
    setContactPhone(settings.contactPhone || '');
    setContactEmail(settings.contactEmail || '');
    setStoreAddress(settings.storeAddress || '');
    setStoreAddressAr(settings.storeAddressAr || '');
    setInstagram(settings.socialLinks?.instagram || '');
    setTiktok(settings.socialLinks?.tiktok || '');
    setDefaultSeoTitle(settings.defaultSeoTitle || '');
    setDefaultSeoTitleAr(settings.defaultSeoTitleAr || '');
    setDefaultSeoDescription(settings.defaultSeoDescription || '');
    setDefaultSeoDescriptionAr(settings.defaultSeoDescriptionAr || '');
    setSections(
      settings.homepageSections && settings.homepageSections.length > 0
        ? settings.homepageSections
        : [
            { key: 'hero', enabled: true, title: 'Hero & Side Campaigns', titleAr: 'البانر الرئيسي والجانبي' },
            { key: 'stories', enabled: true, title: 'TALA Stories', titleAr: 'القصص' },
            { key: 'categories', enabled: true, title: 'Categories', titleAr: 'الأقسام' },
            { key: 'new_arrivals', enabled: true, title: 'New Arrivals', titleAr: 'وصل حديثاً' },
            { key: 'collections', enabled: true, title: 'Collections', titleAr: 'المجموعات' },
            { key: 'featured_products', enabled: true, title: 'Featured Pieces', titleAr: 'قطع مختارة' },
          ]
    );
  }, [settings]);

  const moveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setSections(next);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/v1/admin/website/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          isLive,
          enablePublicAvailability,
          siteName: siteName.trim(),
          siteNameAr: siteNameAr.trim(),
          defaultLang,
          logoUrl: logoUrl.trim() || undefined,
          faviconUrl: faviconUrl.trim() || undefined,
          contactPhone: contactPhone.trim() || undefined,
          contactEmail: contactEmail.trim() || undefined,
          storeAddress: storeAddress.trim() || undefined,
          storeAddressAr: storeAddressAr.trim() || undefined,
          socialLinks: {
            ...(instagram.trim() ? { instagram: instagram.trim() } : {}),
            ...(tiktok.trim() ? { tiktok: tiktok.trim() } : {}),
          },
          defaultSeoTitle: defaultSeoTitle.trim() || undefined,
          defaultSeoTitleAr: defaultSeoTitleAr.trim() || undefined,
          defaultSeoDescription: defaultSeoDescription.trim() || undefined,
          defaultSeoDescriptionAr: defaultSeoDescriptionAr.trim() || undefined,
          homepageSections: sections,
        }),
      });
      await onRefresh();
      notify('تم حفظ إعدادات الموقع والصفحة الرئيسية', 'Website & homepage settings saved');
    } catch (err) {
      notify(
        err instanceof ApiError ? err.message : 'فشل حفظ الإعدادات',
        err instanceof ApiError ? err.message : 'Failed to save settings',
        'danger'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="glass-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <Globe size={16} />
          {lang === 'ar' ? 'الحالة والتوفر العام' : 'Storefront Publishing & Availability'}
        </div>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={isLive} onChange={(e) => setIsLive(e.target.checked)} disabled={!canManage} />
            {lang === 'ar' ? 'الموقع متاح للزوار (Live)' : 'Public Website Live'}
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={enablePublicAvailability}
              onChange={(e) => setEnablePublicAvailability(e.target.checked)}
              disabled={!canManage}
            />
            {lang === 'ar'
              ? 'إظهار حالة التوفر فقط (متاح / غير متاح بدون كميات)'
              : 'Show Public Availability Status (Available / Unavailable only)'}
          </label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 180px', gap: 12 }}>
          <Input label="Site Name (EN)" value={siteName} onChange={(e) => setSiteName(e.target.value)} disabled={!canManage} />
          <Input label="اسم الموقع (AR)" value={siteNameAr} onChange={(e) => setSiteNameAr(e.target.value)} disabled={!canManage} />
          <Select
            label={lang === 'ar' ? 'اللغة الافتراضية' : 'Default Lang'}
            value={defaultLang}
            onChange={(e) => setDefaultLang(e.target.value as 'ar' | 'en')}
            disabled={!canManage}
            options={[
              { value: 'ar', label: 'العربية (RTL)' },
              { value: 'en', label: 'English (LTR)' },
            ]}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <MediaUploadField label={lang === 'ar' ? 'شعار الموقع (Logo)' : 'Website Logo'} value={logoUrl} onChange={setLogoUrl} folder="settings" lang={lang} disabled={!canManage} />
          <MediaUploadField label={lang === 'ar' ? 'أيقونة التبويب (Favicon)' : 'Favicon'} value={faviconUrl} onChange={setFaviconUrl} folder="settings" lang={lang} disabled={!canManage} />
        </div>
      </div>

      <div className="glass-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <Layers size={16} />
          {lang === 'ar' ? 'ترتيب وتفعيل أقسام الصفحة الرئيسية' : 'Homepage Section Order & Visibility'}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sections.map((sec, idx) => (
            <div
              key={sec.key}
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto 120px 1fr 1fr auto',
                gap: 10,
                alignItems: 'center',
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--surface-2)',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={sec.enabled}
                  disabled={!canManage}
                  onChange={(e) =>
                    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, enabled: e.target.checked } : s)))
                  }
                />
                <GripVertical size={14} style={{ opacity: 0.5 }} />
              </label>
              <code style={{ fontSize: 11 }}>{sec.key}</code>
              <Input
                value={sec.title || ''}
                placeholder="EN Section Title"
                disabled={!canManage}
                onChange={(e) =>
                  setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s)))
                }
              />
              <Input
                value={sec.titleAr || ''}
                placeholder="عنوان القسم (AR)"
                disabled={!canManage}
                onChange={(e) =>
                  setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, titleAr: e.target.value } : s)))
                }
              />
              <div style={{ display: 'flex', gap: 4 }}>
                <Button type="button" size="sm" variant="glass" disabled={!canManage || idx === 0} onClick={() => moveSection(idx, -1)}>
                  ↑
                </Button>
                <Button type="button" size="sm" variant="glass" disabled={!canManage || idx === sections.length - 1} onClick={() => moveSection(idx, 1)}>
                  ↓
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="glass-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
          <Sparkles size={16} />
          {lang === 'ar' ? 'بيانات التواصل والروابط الاجتماعية و SEO' : 'Contact, Social Links & Default SEO'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Input label={lang === 'ar' ? 'هاتف المتجر' : 'Contact Phone'} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} disabled={!canManage} />
          <Input label={lang === 'ar' ? 'البريد الإلكتروني' : 'Contact Email'} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} disabled={!canManage} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Input label="Store Address (EN)" value={storeAddress} onChange={(e) => setStoreAddress(e.target.value)} disabled={!canManage} />
          <Input label="عنوان المتجر (AR)" value={storeAddressAr} onChange={(e) => setStoreAddressAr(e.target.value)} disabled={!canManage} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Input label="Instagram URL" value={instagram} onChange={(e) => setInstagram(e.target.value)} disabled={!canManage} />
          <Input label="TikTok URL" value={tiktok} onChange={(e) => setTiktok(e.target.value)} disabled={!canManage} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Input label="Default SEO Title (EN)" value={defaultSeoTitle} onChange={(e) => setDefaultSeoTitle(e.target.value)} disabled={!canManage} />
          <Input label="عنوان SEO الافتراضي (AR)" value={defaultSeoTitleAr} onChange={(e) => setDefaultSeoTitleAr(e.target.value)} disabled={!canManage} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Input label="Default SEO Description (EN)" value={defaultSeoDescription} onChange={(e) => setDefaultSeoDescription(e.target.value)} disabled={!canManage} />
          <Input label="وصف SEO الافتراضي (AR)" value={defaultSeoDescriptionAr} onChange={(e) => setDefaultSeoDescriptionAr(e.target.value)} disabled={!canManage} />
        </div>
      </div>

      {canManage && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="submit" variant="primary" icon={<Check size={15} />} disabled={saving}>
            {saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings'}
          </Button>
        </div>
      )}
    </form>
  );
};
