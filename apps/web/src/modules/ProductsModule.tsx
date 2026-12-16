import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Archive, Pencil, Upload, RefreshCw, Tag, FolderTree } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Input, Select } from '../components/ui/Input';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CategoryManager } from './products/CategoryManager';
import { apiRequest, ApiError } from '../services/apiClient';
import {
  CATALOG_IMAGE_PRESETS,
  compressImageToDataUrl,
  resolveProductImage,
} from '../utils/productMedia';
import { formatCompactDateTime, formatGenderLabel } from '../utils/i18nFormatters';

interface ApiCategory {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  isActive: boolean;
}

interface ApiProductOffer {
  id: string;
  title?: string | null;
  originalPrice: number;
  offerPrice: number;
  discountPercent: number | null;
  endsAt: string;
}

interface ApiProductVariant {
  id: string;
  sku: string;
  variantName: string;
  variantNameAr: string;
  sellingPrice?: string | number | null;
  purchaseCost?: string | number | null;
  minSellingPrice?: string | number | null;
  barcodes: { code: string }[];
  prices?: { retailPrice: string | number; isActive?: boolean; effectiveAt?: string }[];
  inventoryBalances: { quantity: number; averageCost: string | number }[];
  activeOffer?: ApiProductOffer | null;
}

interface ApiProduct {
  id: string;
  name: string;
  nameAr: string;
  gender: 'UNISEX' | 'WOMEN' | 'MEN';
  purchaseCost: string | number;
  sellingPrice: string | number;
  minSellingPrice: string | number;
  reorderPoint: number;
  taxRate?: string | number;
  isTaxable?: boolean;
  isArchived: boolean;
  category: ApiCategory;
  brand: { name: string; nameAr: string } | null;
  images?: { id: string; url: string; isPrimary: boolean }[];
  variants: ApiProductVariant[];
}

function resolveProductBasePrice(product: ApiProduct): number {
  const pricedVariant =
    product.variants.find(
      (v) => v.prices?.[0]?.retailPrice !== undefined || v.sellingPrice !== undefined && v.sellingPrice !== null
    ) ?? product.variants[0];
  const raw =
    pricedVariant?.prices?.[0]?.retailPrice ??
    pricedVariant?.sellingPrice ??
    product.sellingPrice;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : Number(product.sellingPrice ?? 0);
}

function findActiveOfferVariant(product: ApiProduct): ApiProductVariant | null {
  return product.variants.find((v) => Boolean(v.activeOffer)) ?? null;
}

const PRODUCT_SYNC_EVENTS = [
  'PRODUCT_UPDATED',
  'OFFER_UPDATED',
  'INVENTORY_UPDATED',
  'STOCK_ADJUSTED',
] as const;

export const ProductsModule: React.FC = () => {
  const { t, lang, vatRate, formatMoney, pushNotification, globalSearch, setGlobalSearch } = useApp();
  const { hasPermission } = useAuth();

  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [search, setSearch] = useState(globalSearch);
  const [categoryId, setCategoryId] = useState<string>('all');

  useEffect(() => {
    if (globalSearch) {
      setSearch(globalSearch);
      setGlobalSearch('');
    }
  }, [globalSearch, setGlobalSearch]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ApiProduct | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ApiProduct | null>(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [categoryManagerCreate, setCategoryManagerCreate] = useState(false);

  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [catId, setCatId] = useState('');
  const [gender, setGender] = useState<'UNISEX' | 'WOMEN' | 'MEN'>('UNISEX');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [isTaxable, setIsTaxable] = useState(false);
  const [taxRatePct, setTaxRatePct] = useState('0');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadCatalog = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setApiError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (categoryId !== 'all') params.set('categoryId', categoryId);

      const [prodRes, catRes] = await Promise.all([
        apiRequest<{ items: ApiProduct[] }>(`/v1/products?${params.toString()}`),
        apiRequest<ApiCategory[]>('/v1/categories'),
      ]);
      setProducts(prodRes.items);
      setCategories(catRes);
      setCatId((prev) => prev || catRes.find((c) => c.isActive)?.id || catRes[0]?.id || '');
    } catch (err) {
      if (!silent) {
        setApiError(err instanceof ApiError ? err.message : 'Failed to load products catalog');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [search, categoryId]);

  useEffect(() => {
    loadCatalog(false);
  }, [loadCatalog]);

  useRealtimeSync({
    events: PRODUCT_SYNC_EVENTS,
    onSync: () => loadCatalog(true),
  });

  const openCreate = () => {
    setEditing(null);
    setName('');
    setNameAr('');
    setSku('');
    setBarcode('');
    setCatId((prev) => {
      const currentActive = categories.find((c) => c.id === prev && c.isActive);
      return currentActive?.id ?? categories.find((c) => c.isActive)?.id ?? '';
    });
    setGender('UNISEX');
    setCost('');
    setPrice('');
    setMinPrice('');
    const storeHasTax = vatRate > 0;
    setIsTaxable(storeHasTax);
    setTaxRatePct(storeHasTax ? String(Math.round(vatRate * 10000) / 100) : '0');
    setImageUrl('');
    setUploadingMedia(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (p: ApiProduct) => {
    setEditing(p);
    setName(p.name);
    setNameAr(p.nameAr);
    setSku(p.variants[0]?.sku ?? '');
    setBarcode(p.variants[0]?.barcodes[0]?.code ?? '');
    setCatId(p.category.id);
    setGender(p.gender);
    setCost(String(p.purchaseCost));
    setPrice(String(resolveProductBasePrice(p)));
    setMinPrice(String(p.minSellingPrice));
    const itemTaxRate = Number(p.taxRate ?? 0);
    setIsTaxable(Boolean(p.isTaxable) && itemTaxRate > 0);
    setTaxRatePct(String(Math.round(itemTaxRate * 10000) / 100));
    const primaryImg =
      p.images?.find((img) => img.isPrimary)?.url ?? p.images?.[0]?.url ?? '';
    setImageUrl(primaryImg);
    setUploadingMedia(false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingMedia(true);
    setFormError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await apiRequest<{ url: string }>('/v1/products/upload-media', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setImageUrl(res.url);
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to upload product image'
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const effectiveTaxRate = isTaxable ? Math.min(100, Math.max(0, Number(taxRatePct) || 0)) / 100 : 0;
    const cleanImageUrl = imageUrl.trim() || undefined;
    try {
      if (editing) {
        await apiRequest(`/v1/products/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            nameAr: nameAr || name,
            categoryId: catId,
            gender,
            purchaseCost: Number(cost),
            sellingPrice: Number(price),
            minSellingPrice: Number(minPrice || price),
            isTaxable,
            taxRate: effectiveTaxRate,
            ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
          }),
        });
      } else {
        await apiRequest('/v1/products', {
          method: 'POST',
          body: JSON.stringify({
            name,
            nameAr: nameAr || name,
            sku,
            barcode,
            categoryId: catId,
            gender,
            purchaseCost: Number(cost),
            sellingPrice: Number(price),
            minSellingPrice: Number(minPrice || price),
            isTaxable,
            taxRate: effectiveTaxRate,
            ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
          }),
        });
        pushNotification({
          title: 'Product Created (0 Stock)',
          titleAr: 'تم إضافة المنتج (الرصيد 0)',
          message: 'Add stock via Purchases (PO/GRN) or Inventory Opening Stock.',
          messageAr: 'أضف الكمية عبر أمر شراء في المشتريات أو رصيد افتتاحي في المخزون.',
          type: 'success',
        });
      }
      setModalOpen(false);
      await loadCatalog();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save product');
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    try {
      await apiRequest(`/v1/products/${archiveTarget.id}/archive`, { method: 'PATCH' });
      setArchiveTarget(null);
      await loadCatalog();
    } catch (err) {
      pushNotification({
        title: 'Archive Failed',
        titleAr: 'فشل الأرشفة',
        message: err instanceof ApiError ? err.message : 'Unable to archive product',
        messageAr: err instanceof ApiError ? err.message : 'تعذر أرشفة المنتج',
        type: 'danger',
      });
    }
  };

  const columns: Column<ApiProduct>[] = [
    {
      key: 'sku',
      header: t.products.sku,
      render: (r) => {
        const primary = r.variants[0];
        return (
          <div className="cell-nowrap">
            <div className="tabular-nums" style={{ color: 'var(--gold-primary)', fontWeight: 600 }}>
              {primary?.sku ?? '—'}
            </div>
            <div className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {primary?.barcodes[0]?.code ?? '—'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'name',
      header: t.products.name,
      render: (r) => {
        const primaryImg =
          r.images?.find((img) => img.isPrimary)?.url ?? r.images?.[0]?.url ?? null;
        return (
          <div className="cell-nowrap" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img
              src={resolveProductImage(primaryImg, r.category.code)}
              alt={lang === 'ar' ? r.nameAr : r.name}
              className="ecommerce-table-thumb"
              loading="lazy"
            />
            <div>
              <div style={{ fontWeight: 600 }}>{lang === 'ar' ? r.nameAr : r.name}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {r.variants.length} {lang === 'ar' ? 'متغيرات' : 'variants'} • {formatGenderLabel(r.gender, lang)}
                {r.isTaxable && Number(r.taxRate ?? 0) > 0
                  ? ` • ${lang === 'ar' ? 'ضريبة' : 'Tax'} ${Math.round(Number(r.taxRate) * 10000) / 100}%`
                  : ''}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: 'category',
      header: t.products.category,
      align: 'center',
      render: (r) => (
        <Badge tone="neutral" dot={false}>
          {lang === 'ar' ? r.category.nameAr : r.category.name}
        </Badge>
      ),
    },
    {
      key: 'cost',
      header: t.products.cost,
      align: 'end',
      render: (r) => (
        <span className="cell-nowrap tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          {formatMoney(Number(r.purchaseCost))}
        </span>
      ),
    },
    {
      key: 'price',
      header: t.products.price,
      align: 'end',
      render: (r) => {
        const basePrice = resolveProductBasePrice(r);
        const offerVariant = findActiveOfferVariant(r);
        const offer = offerVariant?.activeOffer;
        if (offer) {
          return (
            <div className="cell-nowrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Badge tone="gold" dot={false}>
                  -{Math.round(offer.discountPercent ?? 0)}%
                </Badge>
                <span className="tabular-nums" style={{ fontWeight: 700, color: 'var(--gold-primary)' }}>
                  {formatMoney(Number(offer.offerPrice))}
                </span>
              </div>
              <span
                className="tabular-nums"
                style={{ fontSize: 11, color: 'var(--text-muted)', textDecoration: 'line-through' }}
              >
                {formatMoney(Number(offer.originalPrice || basePrice))}
              </span>
            </div>
          );
        }
        return (
          <span className="cell-nowrap tabular-nums" style={{ fontWeight: 600 }}>
            {formatMoney(basePrice)}
          </span>
        );
      },
    },
    {
      key: 'stock',
      header: t.products.stock,
      align: 'center',
      render: (r) => {
        const totalQty = r.variants.reduce(
          (sum, v) => sum + v.inventoryBalances.reduce((s, b) => s + b.quantity, 0),
          0
        );
        return (
          <Badge tone={totalQty === 0 ? 'danger' : totalQty <= r.reorderPoint ? 'warning' : 'success'}>
            {totalQty}
          </Badge>
        );
      },
    },
    {
      key: 'actions',
      header: t.common.actions,
      align: 'end',
      render: (r) => (
        <div className="table-actions">
          {hasPermission('products:edit') && (
            <>
              <Button variant="glass" size="sm" icon={<Pencil size={13} />} onClick={() => openEdit(r)}>
                {t.common.edit}
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={<Archive size={13} />}
                onClick={() => setArchiveTarget(r)}
              >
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
        title={t.products.title}
        subtitle={t.products.subtitle}
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Button
              variant="glass"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={() => loadCatalog(false)}
              disabled={loading}
            >
              {t.common.refresh}
            </Button>
            <Button
              variant="glass"
              size="md"
              icon={<FolderTree size={15} />}
              onClick={() => {
                setCategoryManagerCreate(false);
                setCategoryManagerOpen(true);
              }}
            >
              {lang === 'ar' ? 'إدارة الفئات' : 'Categories'}
            </Button>
            {hasPermission('products:create') && (
              <Button
                variant="glass"
                size="md"
                icon={<Plus size={15} />}
                onClick={() => {
                  setCategoryManagerCreate(true);
                  setCategoryManagerOpen(true);
                }}
              >
                {lang === 'ar' ? 'إضافة فئة' : 'Add Category'}
              </Button>
            )}
            {hasPermission('products:create') && (
              <Button variant="primary" size="md" icon={<Plus size={16} />} onClick={openCreate}>
                {t.products.addProduct}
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
            ? 'ابحث باسم الصنف، رمز SKU، أو الباركود...'
            : 'Search product name, SKU, or barcode...'
        }
        pills={[
          { id: 'all', label: t.products.categories.all },
          ...categories
            .filter((c) => c.isActive || c.id === categoryId)
            .slice(0, 5)
            .map((c) => ({
              id: c.id,
              label: lang === 'ar' ? c.nameAr : c.name,
            })),
        ]}
        activePill={categoryId}
        onPillChange={setCategoryId}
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
        data={products}
        rowKey={(r) => r.id}
        loading={loading}
        onResetFilters={() => {
          setSearch('');
          setCategoryId('all');
        }}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.common.edit : t.products.addProduct}>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {formError && <div className="field-error">{formError}</div>}
          {editing && (() => {
            const activeOfferVariants = editing.variants.filter((v) => Boolean(v.activeOffer));
            if (activeOfferVariants.length === 0) return null;
            return (
              <div
                className="recessed-glass"
                style={{
                  padding: '11px 14px',
                  borderRadius: 12,
                  borderColor: 'var(--border-gold)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--gold-primary)', fontWeight: 700, fontSize: 12.5 }}>
                  <Tag size={14} />
                  <span>{t.products.activeOfferBannerTitle}</span>
                </div>
                {activeOfferVariants.map((v) => {
                  const offer = v.activeOffer!;
                  return (
                    <div
                      key={v.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {editing.variants.length > 1 && (
                          <span className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {v.sku}
                          </span>
                        )}
                        <Badge tone="gold" dot={false}>
                          -{Math.round(offer.discountPercent ?? 0)}%
                        </Badge>
                        <strong className="tabular-nums" style={{ color: 'var(--gold-primary)' }}>
                          {formatMoney(Number(offer.offerPrice))}
                        </strong>
                        <span
                          className="tabular-nums"
                          style={{ fontSize: 11.5, color: 'var(--text-muted)', textDecoration: 'line-through' }}
                        >
                          {formatMoney(Number(offer.originalPrice))}
                        </span>
                      </div>
                      <span className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {t.products.activeOfferBannerDesc} {formatCompactDateTime(offer.endsAt, lang)}
                      </span>
                    </div>
                  );
                })}
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {t.products.basePriceHint}
                </div>
              </div>
            );
          })()}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Input label={lang === 'ar' ? 'الاسم (بالإنجليزية)' : 'Name (EN)'} value={name} onChange={(e) => setName(e.target.value)} />
            <Input label={lang === 'ar' ? 'الاسم (بالعربية)' : 'Name (AR)'} value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
          </div>
          {!editing && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Input label={t.products.sku} value={sku} onChange={(e) => setSku(e.target.value)} placeholder="TL-WCH-001" />
              <Input label={lang === 'ar' ? 'الباركود' : 'Barcode'} value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="6221000001011" />
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Select
              label={t.products.category}
              value={catId}
              onChange={(e) => setCatId(e.target.value)}
              options={categories
                .filter((c) => c.isActive || c.id === catId)
                .map((c) => ({
                  value: c.id,
                  label: `${lang === 'ar' ? c.nameAr : c.name}${
                    !c.isActive ? (lang === 'ar' ? ' (معطّلة)' : ' (inactive)') : ''
                  }`,
                }))}
            />
            <Select
              label={lang === 'ar' ? 'الفئة المناسبة' : 'Gender'}
              value={gender}
              onChange={(e) => setGender(e.target.value as 'UNISEX' | 'WOMEN' | 'MEN')}
              options={[
                { value: 'UNISEX', label: formatGenderLabel('UNISEX', lang) },
                { value: 'WOMEN', label: formatGenderLabel('WOMEN', lang) },
                { value: 'MEN', label: formatGenderLabel('MEN', lang) },
              ]}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <Input label={t.products.cost} type="number" value={cost} onChange={(e) => setCost(e.target.value)} />
            <Input label={t.products.price} type="number" value={price} onChange={(e) => setPrice(e.target.value)} />
            <Input label={lang === 'ar' ? 'أدنى سعر' : 'Min Price'} type="number" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isTaxable}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIsTaxable(next);
                  if (!next) {
                    setTaxRatePct('0');
                  } else if (Number(taxRatePct) <= 0) {
                    setTaxRatePct(vatRate > 0 ? String(Math.round(vatRate * 10000) / 100) : '14');
                  }
                }}
              />
              <span>{lang === 'ar' ? 'صنف خاضع للضريبة' : 'Taxable Item'}</span>
            </label>
            {isTaxable && (
              <Input
                label={lang === 'ar' ? 'نسبة الضريبة (%)' : 'Tax Rate (%)'}
                type="number"
                step="0.01"
                min={0}
                max={100}
                value={taxRatePct}
                onChange={(e) => setTaxRatePct(e.target.value)}
              />
            )}
          </div>
          <div
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={resolveProductImage(
                  imageUrl || null,
                  categories.find((c) => c.id === catId)?.code
                )}
                alt={lang === 'ar' ? 'معاينة الصورة' : 'Product Preview'}
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 10,
                  objectFit: 'cover',
                  flexShrink: 0,
                  border: '1px solid var(--border-gold)',
                }}
              />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Input
                  label={lang === 'ar' ? 'صورة المنتج (رابط أو رفع)' : 'Product Image (URL or Upload)'}
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="/uploads/catalog/bags.jpg"
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={handleImageFileChange}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="glass"
                    disabled={uploadingMedia}
                    icon={<Upload size={13} />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploadingMedia
                      ? lang === 'ar'
                        ? 'جارٍ الرفع...'
                        : 'Uploading...'
                      : lang === 'ar'
                        ? 'رفع صورة'
                        : 'Upload Photo'}
                  </Button>
                  {imageUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setImageUrl('')}
                    >
                      {lang === 'ar' ? 'افتراضي الفئة' : 'Use Category Default'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
            <div className="ecommerce-preset-grid">
              {CATALOG_IMAGE_PRESETS.slice(0, 8).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`ecommerce-preset-btn${imageUrl === preset.url ? ' active' : ''}`}
                  onClick={() => setImageUrl(preset.url)}
                >
                  <img
                    src={preset.url}
                    alt={lang === 'ar' ? preset.labelAr : preset.labelEn}
                    loading="lazy"
                  />
                  <span>{lang === 'ar' ? preset.labelAr : preset.labelEn}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button type="button" variant="glass" onClick={() => setModalOpen(false)}>{t.common.cancel}</Button>
            <Button type="submit" variant="primary" disabled={uploadingMedia}>{t.common.save}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleArchive}
        title={lang === 'ar' ? 'أرشفة المنتج' : 'Archive Product'}
        message={`${lang === 'ar' ? 'أرشفة' : 'Archive'} ${archiveTarget ? (lang === 'ar' ? archiveTarget.nameAr : archiveTarget.name) : ''}?`}
      />

      <CategoryManager
        open={categoryManagerOpen}
        startInCreate={categoryManagerCreate}
        onClose={() => setCategoryManagerOpen(false)}
        onChanged={() => loadCatalog(false)}
      />
    </div>
  );
};
