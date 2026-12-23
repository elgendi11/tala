import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { apiRequest, ApiError } from '../../services/apiClient';
import {
  BannerDestinationType,
  BannerPlacement,
  MediaUploadField,
  PublishStatus,
  statusBadgeTone,
  WebsiteBanner,
} from './websiteTypes';

interface Props {
  lang: 'ar' | 'en';
  banners: WebsiteBanner[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: (msgAr: string, msgEn: string, type?: 'success' | 'danger') => void;
}

export const WebsiteBannersPanel: React.FC<Props> = ({
  lang,
  banners,
  canManage,
  onRefresh,
  notify,
}) => {
  const [placementFilter, setPlacementFilter] = useState<BannerPlacement>('HERO');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WebsiteBanner | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [placement, setPlacement] = useState<BannerPlacement>('HERO');
  const [status, setStatus] = useState<PublishStatus>('PUBLISHED');
  const [desktopImageUrl, setDesktopImageUrl] = useState('');
  const [tabletImageUrl, setTabletImageUrl] = useState('');
  const [mobileImageUrl, setMobileImageUrl] = useState('');
  const [headline, setHeadline] = useState('');
  const [headlineAr, setHeadlineAr] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [subtitleAr, setSubtitleAr] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaLabelAr, setCtaLabelAr] = useState('');
  const [destinationType, setDestinationType] = useState<BannerDestinationType>('NEW_ARRIVALS');
  const [destinationRef, setDestinationRef] = useState('');
  const [autoplay, setAutoplay] = useState(true);
  const [durationMs, setDurationMs] = useState('5500');
  const [transitionStyle, setTransitionStyle] = useState('CURTAIN_CROSSFADE');
  const [publishAt, setPublishAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const visibleBanners = banners
    .filter((b) => b.placement === placementFilter)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const openCreate = () => {
    setEditing(null);
    setPlacement(placementFilter);
    setStatus('PUBLISHED');
    setDesktopImageUrl('');
    setTabletImageUrl('');
    setMobileImageUrl('');
    setHeadline('');
    setHeadlineAr('');
    setSubtitle('');
    setSubtitleAr('');
    setCtaLabel('Discover Collection');
    setCtaLabelAr('اكتشف المجموعة');
    setDestinationType('NEW_ARRIVALS');
    setDestinationRef('');
    setAutoplay(true);
    setDurationMs(placementFilter === 'HERO' ? '5500' : '7000');
    setTransitionStyle('CURTAIN_CROSSFADE');
    setPublishAt('');
    setExpiresAt('');
    setErr(null);
    setModalOpen(true);
  };

  const openEdit = (b: WebsiteBanner) => {
    setEditing(b);
    setPlacement(b.placement);
    setStatus(b.status);
    setDesktopImageUrl(b.desktopImageUrl);
    setTabletImageUrl(b.tabletImageUrl ?? '');
    setMobileImageUrl(b.mobileImageUrl ?? '');
    setHeadline(b.headline ?? '');
    setHeadlineAr(b.headlineAr ?? '');
    setSubtitle(b.subtitle ?? '');
    setSubtitleAr(b.subtitleAr ?? '');
    setCtaLabel(b.ctaLabel ?? '');
    setCtaLabelAr(b.ctaLabelAr ?? '');
    setDestinationType(b.destinationType);
    setDestinationRef(b.destinationRef ?? '');
    setAutoplay(b.autoplay);
    setDurationMs(String(b.durationMs));
    setTransitionStyle(b.transitionStyle);
    setPublishAt(b.publishAt ? b.publishAt.slice(0, 16) : '');
    setExpiresAt(b.expiresAt ? b.expiresAt.slice(0, 16) : '');
    setErr(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const body = {
      placement,
      status,
      desktopImageUrl,
      ...(tabletImageUrl ? { tabletImageUrl } : {}),
      ...(mobileImageUrl ? { mobileImageUrl } : {}),
      ...(headline ? { headline } : {}),
      ...(headlineAr ? { headlineAr } : {}),
      ...(subtitle ? { subtitle } : {}),
      ...(subtitleAr ? { subtitleAr } : {}),
      ...(ctaLabel ? { ctaLabel } : {}),
      ...(ctaLabelAr ? { ctaLabelAr } : {}),
      destinationType,
      ...(destinationRef ? { destinationRef } : {}),
      autoplay,
      durationMs: Number(durationMs) || 5500,
      transitionStyle,
      ...(publishAt ? { publishAt: new Date(publishAt).toISOString() } : {}),
      ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
    };
    try {
      if (editing) {
        await apiRequest(`/v1/admin/website/banners/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        await apiRequest('/v1/admin/website/banners', {
          method: 'POST',
          body: JSON.stringify({ ...body, displayOrder: visibleBanners.length }),
        });
      }
      setModalOpen(false);
      await onRefresh();
      notify('تم حفظ البانر وتحديث الموقع', 'Banner saved & synced', 'success');
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Failed to save banner');
    }
  };

  const moveBanner = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= visibleBanners.length) return;
    const ids = visibleBanners.map((b) => b.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await apiRequest('/v1/admin/website/banners/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ ids }),
    });
    await onRefresh();
  };

  const deleteBanner = async (id: string) => {
    await apiRequest(`/v1/admin/website/banners/${id}`, { method: 'DELETE' });
    await onRefresh();
    notify('تم حذف البانر', 'Banner deleted', 'success');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['HERO', 'SIDE_1', 'SIDE_2'] as BannerPlacement[]).map((p) => (
            <Button
              key={p}
              size="sm"
              variant={placementFilter === p ? 'primary' : 'glass'}
              onClick={() => setPlacementFilter(p)}
            >
              {p === 'HERO'
                ? lang === 'ar'
                  ? 'البانر الرئيسي (Hero)'
                  : 'Main Hero Carousel'
                : p === 'SIDE_1'
                  ? lang === 'ar'
                    ? 'البانر الجانبي 1'
                    : 'Side Placement 1'
                  : lang === 'ar'
                    ? 'البانر الجانبي 2'
                    : 'Side Placement 2'}
            </Button>
          ))}
        </div>
        {canManage && (
          <Button variant="primary" size="md" icon={<Plus size={15} />} onClick={openCreate}>
            {lang === 'ar' ? 'إضافة بانر جديد' : 'Add Banner'}
          </Button>
        )}
      </div>

      {visibleBanners.length === 0 ? (
        <div className="glass-panel" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
          {lang === 'ar' ? 'لا توجد بنرات في هذا الموضع بعد.' : 'No banners configured in this placement yet.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 14 }}>
          {visibleBanners.map((b, idx) => (
            <div key={b.id} className="glass-panel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <img
                src={b.desktopImageUrl}
                alt={b.headline || b.placement}
                style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 12, background: 'var(--bg-secondary)' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Badge tone={statusBadgeTone(b.status)}>{b.status}</Badge>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  #{idx + 1} · {Math.round(b.durationMs / 100) / 10}s · {b.autoplay ? 'Autoplay' : 'Manual'}
                </span>
              </div>
              <div style={{ fontWeight: 700 }}>{lang === 'ar' ? b.headlineAr || b.headline || '—' : b.headline || b.headlineAr || '—'}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {b.destinationType} {b.destinationRef ? `→ ${b.destinationRef}` : ''}
              </div>
              {canManage && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 'auto' }}>
                  <Button size="sm" variant="ghost" disabled={idx === 0} onClick={() => moveBanner(idx, -1)} icon={<ArrowUp size={13} />} />
                  <Button size="sm" variant="ghost" disabled={idx === visibleBanners.length - 1} onClick={() => moveBanner(idx, 1)} icon={<ArrowDown size={13} />} />
                  <Button size="sm" variant="glass" onClick={() => openEdit(b)} icon={<Pencil size={13} />}>
                    {lang === 'ar' ? 'تعديل' : 'Edit'}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => deleteBanner(b.id)} icon={<Trash2 size={13} />} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidth={680}
        title={editing ? (lang === 'ar' ? 'تعديل البانر' : 'Edit Banner') : lang === 'ar' ? 'إضافة بانر' : 'Create Banner'}
      >
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {err && <div className="field-error">{err}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Select
              label={lang === 'ar' ? 'الموضع' : 'Placement'}
              value={placement}
              onChange={(e) => setPlacement(e.target.value as BannerPlacement)}
              options={[
                { value: 'HERO', label: 'HERO (Main Carousel)' },
                { value: 'SIDE_1', label: 'SIDE_1 (Side Placement 1)' },
                { value: 'SIDE_2', label: 'SIDE_2 (Side Placement 2)' },
              ]}
            />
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
          </div>
          <MediaUploadField
            label={lang === 'ar' ? 'صورة سطح المكتب (مطلوبة) *' : 'Desktop Image URL *'}
            value={desktopImageUrl}
            onChange={setDesktopImageUrl}
            folder="banners"
            lang={lang}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <MediaUploadField
              label={lang === 'ar' ? 'صورة التابلت (اختياري)' : 'Tablet Image (Optional)'}
              value={tabletImageUrl}
              onChange={setTabletImageUrl}
              folder="banners"
              lang={lang}
            />
            <MediaUploadField
              label={lang === 'ar' ? 'صورة الموبايل (اختياري)' : 'Mobile Image (Optional)'}
              value={mobileImageUrl}
              onChange={setMobileImageUrl}
              folder="banners"
              lang={lang}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Input label="Headline (EN)" value={headline} onChange={(e) => setHeadline(e.target.value)} />
            <Input label="العنوان (AR)" value={headlineAr} onChange={(e) => setHeadlineAr(e.target.value)} />
            <Input label="CTA (EN)" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} />
            <Input label="نص الزر (AR)" value={ctaLabelAr} onChange={(e) => setCtaLabelAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Select
              label={lang === 'ar' ? 'نوع الوجهة' : 'Destination Type'}
              value={destinationType}
              onChange={(e) => setDestinationType(e.target.value as BannerDestinationType)}
              options={[
                { value: 'NEW_ARRIVALS', label: 'New Arrivals' },
                { value: 'COLLECTION', label: 'Collection Slug' },
                { value: 'CATEGORY', label: 'Category Slug' },
                { value: 'PRODUCT', label: 'Product Slug' },
                { value: 'INTERNAL_PAGE', label: 'Internal Page (/...)' },
                { value: 'EXTERNAL_URL', label: 'External HTTPS URL' },
              ]}
            />
            <Input
              label={lang === 'ar' ? 'مرجع الوجهة / Slug / URL' : 'Destination Ref'}
              value={destinationRef}
              onChange={(e) => setDestinationRef(e.target.value)}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
              <span>{lang === 'ar' ? 'تشغيل تلقائي' : 'Autoplay'}</span>
            </label>
            <Input
              label={lang === 'ar' ? 'المدة (مللي ثانية)' : 'Duration (ms)'}
              type="number"
              value={durationMs}
              onChange={(e) => setDurationMs(e.target.value)}
            />
            <Select
              label={lang === 'ar' ? 'الانتقال' : 'Transition'}
              value={transitionStyle}
              onChange={(e) => setTransitionStyle(e.target.value)}
              options={[
                { value: 'CURTAIN_CROSSFADE', label: 'Curtain Crossfade' },
                { value: 'IMAGE_MASK', label: 'Image Mask' },
                { value: 'EDITORIAL_SLIDE', label: 'Editorial Slide' },
                { value: 'DISSOLVE', label: 'Dissolve' },
              ]}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Input label={lang === 'ar' ? 'تاريخ النشر' : 'Publish At'} type="datetime-local" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} />
            <Input label={lang === 'ar' ? 'تاريخ الانتهاء' : 'Expires At'} type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button type="button" variant="glass" onClick={() => setModalOpen(false)}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary">
              {lang === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
