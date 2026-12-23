import React, { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  Film,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Package,
  RefreshCw,
  Settings,
  Tags,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { KpiCard } from '../components/ui/KpiCard';
import { PageHeader } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { apiRequest, ApiError } from '../services/apiClient';
import { WebsiteBannersPanel } from './website/WebsiteBannersPanel';
import {
  WebsiteCategoriesPanel,
  WebsiteCollectionsPanel,
  WebsiteProductsPanel,
  WebsiteSettingsPanel,
} from './website/WebsiteCatalogPanel';
import { WebsiteStoriesPanel } from './website/WebsiteStoriesPanel';
import {
  WebsiteBanner,
  WebsiteCategoryRow,
  WebsiteCollectionRow,
  WebsiteOverview,
  WebsiteProductRow,
  WebsiteSettingsData,
  WebsiteStoryGroup,
} from './website/websiteTypes';

type WebsiteTab =
  | 'overview'
  | 'banners'
  | 'stories'
  | 'categories'
  | 'products'
  | 'collections'
  | 'settings';

export const WebsiteManagementModule: React.FC = () => {
  const { lang, formatMoney, pushNotification } = useApp();
  const { hasPermission } = useAuth();

  const [tab, setTab] = useState<WebsiteTab>('overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<WebsiteOverview | null>(null);
  const [banners, setBanners] = useState<WebsiteBanner[]>([]);
  const [storyGroups, setStoryGroups] = useState<WebsiteStoryGroup[]>([]);
  const [categories, setCategories] = useState<WebsiteCategoryRow[]>([]);
  const [products, setProducts] = useState<WebsiteProductRow[]>([]);
  const [collections, setCollections] = useState<WebsiteCollectionRow[]>([]);
  const [settings, setSettings] = useState<WebsiteSettingsData | null>(null);
  const [previewInfo, setPreviewInfo] = useState<{ token: string; expiresAt: string } | null>(null);

  const notify = useCallback(
    (msgAr: string, msgEn: string, type: 'success' | 'danger' = 'success') => {
      pushNotification({
        title: type === 'danger' ? 'Website CMS Error' : 'Website CMS',
        titleAr: type === 'danger' ? 'خطأ في إدارة الموقع' : 'إدارة الموقع',
        message: msgEn,
        messageAr: msgAr,
        type,
      });
    },
    [pushNotification]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, bn, sg, ct, pr, cl, st] = await Promise.all([
        apiRequest<WebsiteOverview>('/v1/admin/website/overview'),
        apiRequest<WebsiteBanner[]>('/v1/admin/website/banners'),
        apiRequest<WebsiteStoryGroup[]>('/v1/admin/website/story-groups'),
        apiRequest<WebsiteCategoryRow[]>('/v1/admin/website/categories'),
        apiRequest<WebsiteProductRow[]>('/v1/admin/website/products'),
        apiRequest<WebsiteCollectionRow[]>('/v1/admin/website/collections'),
        apiRequest<WebsiteSettingsData>('/v1/admin/website/settings'),
      ]);
      setOverview(ov);
      setBanners(bn);
      setStoryGroups(sg);
      setCategories(ct);
      setProducts(pr);
      setCollections(cl);
      setSettings(st);
    } catch (err) {
      notify(
        err instanceof ApiError ? err.message : 'تعذر تحميل بيانات الموقع',
        err instanceof ApiError ? err.message : 'Failed to load website CMS data',
        'danger'
      );
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleGeneratePreviewToken = async () => {
    try {
      const res = await apiRequest<{ token: string; expiresAt: string }>('/v1/admin/website/preview-token', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setPreviewInfo(res);
      notify('تم إنشاء رمز المعاينة المؤقت (30 دقيقة)', 'Signed preview token generated (30 min)');
    } catch (err) {
      notify(
        err instanceof ApiError ? err.message : 'تعذر إنشاء رمز المعاينة',
        err instanceof ApiError ? err.message : 'Failed to create preview token',
        'danger'
      );
    }
  };

  const canBanners = hasPermission('website:banners') || hasPermission('website:edit');
  const canStories = hasPermission('website:stories') || hasPermission('website:edit');
  const canCategories = hasPermission('website:categories') || hasPermission('website:edit');
  const canProducts = hasPermission('website:products') || hasPermission('website:edit');
  const canCollections = hasPermission('website:collections') || hasPermission('website:edit');
  const canSettings = hasPermission('website:settings') || hasPermission('website:publish');
  const canPublish = hasPermission('website:publish');

  const tabs: { id: WebsiteTab; labelAr: string; labelEn: string; icon: React.ReactNode }[] = [
    { id: 'overview', labelAr: 'نظرة عامة', labelEn: 'Overview', icon: <LayoutDashboard size={15} /> },
    { id: 'banners', labelAr: 'البانرات الرئيسية والجانبية', labelEn: 'Hero & Side Banners', icon: <ImageIcon size={15} /> },
    { id: 'stories', labelAr: 'القصص (Stories)', labelEn: 'Stories', icon: <Film size={15} /> },
    { id: 'categories', labelAr: 'أقسام الموقع', labelEn: 'Categories', icon: <Tags size={15} /> },
    { id: 'products', labelAr: 'منتجات الموقع', labelEn: 'Products', icon: <Package size={15} /> },
    { id: 'collections', labelAr: 'المجموعات', labelEn: 'Collections', icon: <FolderKanban size={15} /> },
    { id: 'settings', labelAr: 'الصفحة الرئيسية والإعدادات', labelEn: 'Homepage & Settings', icon: <Settings size={15} /> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title={lang === 'ar' ? 'إدارة الموقع الإلكتروني' : 'Website Management'}
        subtitle={
          lang === 'ar'
            ? 'تحكم كامل في محتوى المتجر العام (Cherry Cola) من داخل نظام TALA ERP دون التأثير على نقاط البيع أو المخزون'
            : 'Control TALA public luxury storefront content directly from ERP without impacting POS or inventory'
        }
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {overview && (
              <Badge tone={overview.isLive ? 'success' : 'warning'} dot>
                {overview.isLive ? (lang === 'ar' ? 'الموقع منشور' : 'Website Live') : lang === 'ar' ? 'وضع الصيانة' : 'Offline'}
              </Badge>
            )}
            {canPublish && (
              <Button variant="gold-glass" size="sm" icon={<Eye size={14} />} onClick={handleGeneratePreviewToken}>
                {lang === 'ar' ? 'رمز معاينة المسودات' : 'Generate Preview Token'}
              </Button>
            )}
            <Button variant="glass" size="sm" icon={<RefreshCw size={14} />} onClick={loadAll} disabled={loading}>
              {lang === 'ar' ? 'تحديث' : 'Refresh'}
            </Button>
          </div>
        }
      />

      {previewInfo && (
        <div
          className="glass-panel"
          style={{
            padding: '10px 14px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            borderColor: 'var(--gold-border)',
          }}
        >
          <div style={{ fontSize: 12 }}>
            <strong>{lang === 'ar' ? 'رمز المعاينة الآمن (HMAC):' : 'Signed Preview Query:'}</strong>{' '}
            <code>?previewToken={previewInfo.token}</code>
            <span style={{ color: 'var(--text-muted)', marginInlineStart: 10 }}>
              ({lang === 'ar' ? 'ينتهي:' : 'Expires:'} {new Date(previewInfo.expiresAt).toLocaleTimeString()})
            </span>
          </div>
          <Button
            size="sm"
            variant="glass"
            onClick={() => {
              navigator.clipboard?.writeText(previewInfo.token);
              notify('تم نسخ رمز المعاينة', 'Preview token copied');
            }}
          >
            {lang === 'ar' ? 'نسخ الرمز' : 'Copy Token'}
          </Button>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? 'primary' : 'glass'}
            icon={t.icon}
            onClick={() => setTab(t.id)}
          >
            {lang === 'ar' ? t.labelAr : t.labelEn}
          </Button>
        ))}
      </div>

      {tab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 14 }}>
            <KpiCard
              label={lang === 'ar' ? 'البانرات الرئيسية النشطة' : 'Active Main Banners'}
              value={String(overview?.activeMainBanners ?? 0)}
              icon={<ImageIcon size={17} />}
              accent
            />
            <KpiCard
              label={lang === 'ar' ? 'البانرات الجانبية النشطة' : 'Active Side Banners'}
              value={String(overview?.activeSideBanners ?? 0)}
              icon={<ImageIcon size={17} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'مجموعات القصص' : 'Published Story Groups'}
              value={String(overview?.publishedStoryGroups ?? 0)}
              subtitle={lang === 'ar' ? `${overview?.publishedStoryItems ?? 0} عنصر قصة` : `${overview?.publishedStoryItems ?? 0} story items`}
              icon={<Film size={17} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'الفئات الظاهرة' : 'Visible Categories'}
              value={String(overview?.visibleCategories ?? 0)}
              icon={<Tags size={17} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'المنتجات المنشورة' : 'Published Products'}
              value={String(overview?.publishedProducts ?? 0)}
              subtitle={lang === 'ar' ? `من أصل ${products.length} منتج` : `of ${products.length} ERP products`}
              icon={<Package size={17} />}
            />
            <KpiCard
              label={lang === 'ar' ? 'المجموعات النشطة' : 'Active Collections'}
              value={String(overview?.activeCollections ?? 0)}
              icon={<FolderKanban size={17} />}
            />
          </div>

          <div className="glass-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
              <Globe size={16} />
              {lang === 'ar' ? 'إجراءات سريعة لإدارة المحتوى' : 'Quick Content Actions'}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button size="sm" variant="gold-glass" onClick={() => setTab('banners')}>
                {lang === 'ar' ? 'إدارة البانرات' : 'Manage Banners'}
              </Button>
              <Button size="sm" variant="gold-glass" onClick={() => setTab('stories')}>
                {lang === 'ar' ? 'إدارة القصص (Stories)' : 'Manage Stories'}
              </Button>
              <Button size="sm" variant="glass" onClick={() => setTab('products')}>
                {lang === 'ar' ? 'نشر المنتجات' : 'Publish Products'}
              </Button>
              <Button size="sm" variant="glass" onClick={() => setTab('categories')}>
                {lang === 'ar' ? 'إظهار الفئات' : 'Manage Categories'}
              </Button>
              <Button size="sm" variant="glass" onClick={() => setTab('collections')}>
                {lang === 'ar' ? 'المجموعات' : 'Collections'}
              </Button>
              <Button size="sm" variant="glass" onClick={() => setTab('settings')}>
                {lang === 'ar' ? 'إعدادات الموقع' : 'Website Settings'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {tab === 'banners' && (
        <WebsiteBannersPanel lang={lang} banners={banners} canManage={canBanners} onRefresh={loadAll} notify={notify} />
      )}

      {tab === 'stories' && (
        <WebsiteStoriesPanel lang={lang} groups={storyGroups} canManage={canStories} onRefresh={loadAll} notify={notify} />
      )}

      {tab === 'categories' && (
        <WebsiteCategoriesPanel lang={lang} categories={categories} canManage={canCategories} onRefresh={loadAll} notify={notify} />
      )}

      {tab === 'products' && (
        <WebsiteProductsPanel
          lang={lang}
          products={products}
          formatMoney={formatMoney}
          canManage={canProducts}
          onRefresh={loadAll}
          notify={notify}
        />
      )}

      {tab === 'collections' && (
        <WebsiteCollectionsPanel
          lang={lang}
          collections={collections}
          products={products}
          canManage={canCollections}
          onRefresh={loadAll}
          notify={notify}
        />
      )}

      {tab === 'settings' && (
        <WebsiteSettingsPanel lang={lang} settings={settings} canManage={canSettings} onRefresh={loadAll} notify={notify} />
      )}
    </div>
  );
};
