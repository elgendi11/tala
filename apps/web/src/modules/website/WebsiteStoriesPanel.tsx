import React, { useState } from 'react';
import { Film, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { apiRequest, ApiError } from '../../services/apiClient';
import {
  MediaUploadField,
  PublishStatus,
  statusBadgeTone,
  WebsiteStoryGroup,
} from './websiteTypes';

interface Props {
  lang: 'ar' | 'en';
  groups: WebsiteStoryGroup[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  notify: (msgAr: string, msgEn: string, type?: 'success' | 'danger') => void;
}

export const WebsiteStoriesPanel: React.FC<Props> = ({
  lang,
  groups,
  canManage,
  onRefresh,
  notify,
}) => {
  const [groupModal, setGroupModal] = useState(false);
  const [itemModalGroupId, setItemModalGroupId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [gTitle, setGTitle] = useState('');
  const [gTitleAr, setGTitleAr] = useState('');
  const [gCover, setGCover] = useState('');
  const [gStatus, setGStatus] = useState<PublishStatus>('PUBLISHED');
  const [gExpires, setGExpires] = useState('');

  const [mediaType, setMediaType] = useState<'IMAGE' | 'VIDEO'>('IMAGE');
  const [mediaUrl, setMediaUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [durationMs, setDurationMs] = useState('5000');
  const [iTitle, setITitle] = useState('');
  const [iTitleAr, setITitleAr] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaLabelAr, setCtaLabelAr] = useState('');
  const [destType, setDestType] = useState('PRODUCT');
  const [destRef, setDestRef] = useState('');
  const [iStatus, setIStatus] = useState<PublishStatus>('PUBLISHED');
  const [iExpires, setIExpires] = useState('');

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/v1/admin/website/story-groups', {
        method: 'POST',
        body: JSON.stringify({
          title: gTitle,
          titleAr: gTitleAr || gTitle,
          coverImageUrl: gCover,
          status: gStatus,
          displayOrder: groups.length,
          ...(gExpires ? { expiresAt: new Date(gExpires).toISOString() } : {}),
        }),
      });
      setGroupModal(false);
      await onRefresh();
      notify('تم إنشاء مجموعة القصص', 'Story group created', 'success');
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Failed to create Story group');
    }
  };

  const addStoryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemModalGroupId) return;
    setErr(null);
    try {
      await apiRequest(`/v1/admin/website/story-groups/${itemModalGroupId}/items`, {
        method: 'POST',
        body: JSON.stringify({
          mediaType,
          mediaUrl,
          ...(thumbnailUrl ? { thumbnailUrl } : {}),
          durationMs: Number(durationMs) || 5000,
          ...(iTitle ? { title: iTitle } : {}),
          ...(iTitleAr ? { titleAr: iTitleAr } : {}),
          ...(ctaLabel ? { ctaLabel } : {}),
          ...(ctaLabelAr ? { ctaLabelAr } : {}),
          ...(destRef ? { destinationType: destType, destinationRef: destRef } : {}),
          status: iStatus,
          ...(iExpires ? { expiresAt: new Date(iExpires).toISOString() } : {}),
        }),
      });
      setItemModalGroupId(null);
      await onRefresh();
      notify('تمت إضافة القصة للمجموعة', 'Story item added', 'success');
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Failed to add Story item');
    }
  };

  const deleteItem = async (groupId: string, itemId: string) => {
    await apiRequest(`/v1/admin/website/story-groups/${groupId}/items/${itemId}`, { method: 'DELETE' });
    await onRefresh();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          {lang === 'ar'
            ? 'يدعم مجموعات متعددة، صور وفيديو (9:16 حتى 15MB / 30 ثانية) مع انتهاء صلاحية قابل للتخصيص.'
            : 'Supports multiple Story groups, images & 9:16 videos (<=15MB / 30s), and configurable expiration.'}
        </div>
        {canManage && (
          <Button
            variant="primary"
            icon={<Plus size={15} />}
            onClick={() => {
              setGTitle('');
              setGTitleAr('');
              setGCover('');
              setGExpires('');
              setErr(null);
              setGroupModal(true);
            }}
          >
            {lang === 'ar' ? 'إضافة مجموعة قصص' : 'New Story Group'}
          </Button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {groups.map((g) => (
          <div key={g.id} className="glass-panel" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={g.coverImageUrl}
                  alt={g.title}
                  style={{ width: 48, height: 64, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border-gold)' }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{lang === 'ar' ? g.titleAr : g.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {g.items.length} {lang === 'ar' ? 'عناصر' : 'items'}
                  </div>
                </div>
                <Badge tone={statusBadgeTone(g.status)}>{g.status}</Badge>
              </div>
              {canManage && (
                <Button
                  size="sm"
                  variant="gold-glass"
                  icon={<Plus size={13} />}
                  onClick={() => {
                    setMediaType('IMAGE');
                    setMediaUrl('');
                    setThumbnailUrl('');
                    setDurationMs('5000');
                    setITitle('');
                    setITitleAr('');
                    setCtaLabel('');
                    setCtaLabelAr('');
                    setDestRef('');
                    setIExpires('');
                    setErr(null);
                    setItemModalGroupId(g.id);
                  }}
                >
                  {lang === 'ar' ? 'إضافة صورة / فيديو' : 'Add Story Item'}
                </Button>
              )}
            </div>

            {g.items.length > 0 && (
              <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
                {g.items.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      minWidth: 150,
                      padding: 10,
                      borderRadius: 12,
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Badge tone={item.mediaType === 'VIDEO' ? 'gold' : 'neutral'} dot={false}>
                        {item.mediaType === 'VIDEO' ? <Film size={11} /> : null} {item.mediaType}
                      </Badge>
                      {canManage && (
                        <Button size="sm" variant="ghost" onClick={() => deleteItem(g.id, item.id)} icon={<Trash2 size={12} />} />
                      )}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>
                      {lang === 'ar' ? item.titleAr || item.title || 'قصة' : item.title || item.titleAr || 'Story'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {Math.round(item.durationMs / 1000)}s · {item.status}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal open={groupModal} onClose={() => setGroupModal(false)} title={lang === 'ar' ? 'مجموعة قصص جديدة' : 'New Story Group'}>
        <form onSubmit={createGroup} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {err && <div className="field-error">{err}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Input label="Title (EN) *" value={gTitle} onChange={(e) => setGTitle(e.target.value)} required />
            <Input label="العنوان (AR) *" value={gTitleAr} onChange={(e) => setGTitleAr(e.target.value)} required />
          </div>
          <MediaUploadField label={lang === 'ar' ? 'صورة الغلاف *' : 'Cover Image *'} value={gCover} onChange={setGCover} folder="stories" lang={lang} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Select
              label={lang === 'ar' ? 'الحالة' : 'Status'}
              value={gStatus}
              onChange={(e) => setGStatus(e.target.value as PublishStatus)}
              options={[
                { value: 'DRAFT', label: 'DRAFT' },
                { value: 'PUBLISHED', label: 'PUBLISHED' },
              ]}
            />
            <Input label={lang === 'ar' ? 'انتهاء الصلاحية (اختياري)' : 'Expires At (Optional)'} type="datetime-local" value={gExpires} onChange={(e) => setGExpires(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button type="button" variant="glass" onClick={() => setGroupModal(false)}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary">
              {lang === 'ar' ? 'حفظ' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!itemModalGroupId} onClose={() => setItemModalGroupId(null)} maxWidth={620} title={lang === 'ar' ? 'إضافة عنصر قصة' : 'Add Story Item'}>
        <form onSubmit={addStoryItem} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {err && <div className="field-error">{err}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Select
              label={lang === 'ar' ? 'نوع الوسائط' : 'Media Type'}
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as 'IMAGE' | 'VIDEO')}
              options={[
                { value: 'IMAGE', label: 'Image (9:16)' },
                { value: 'VIDEO', label: 'Video MP4/WebM (<=15MB, <=30s)' },
              ]}
            />
            <Input label={lang === 'ar' ? 'مدة العرض (ms)' : 'Duration (ms)'} type="number" value={durationMs} onChange={(e) => setDurationMs(e.target.value)} />
          </div>
          <MediaUploadField
            label={lang === 'ar' ? 'ملف القصة (صورة أو فيديو) *' : 'Story Media URL *'}
            value={mediaUrl}
            onChange={setMediaUrl}
            folder="stories"
            allowVideo
            lang={lang}
          />
          {mediaType === 'VIDEO' && (
            <MediaUploadField
              label={lang === 'ar' ? 'صورة مصغرة للفيديو (اختياري)' : 'Video Thumbnail (Optional)'}
              value={thumbnailUrl}
              onChange={setThumbnailUrl}
              folder="stories"
              lang={lang}
            />
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Input label="Title (EN)" value={iTitle} onChange={(e) => setITitle(e.target.value)} />
            <Input label="العنوان (AR)" value={iTitleAr} onChange={(e) => setITitleAr(e.target.value)} />
            <Input label="CTA (EN)" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} />
            <Input label="نص الزر (AR)" value={ctaLabelAr} onChange={(e) => setCtaLabelAr(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Select
              label={lang === 'ar' ? 'ربط بوجهة' : 'Link Type'}
              value={destType}
              onChange={(e) => setDestType(e.target.value)}
              options={[
                { value: 'PRODUCT', label: 'Product Slug' },
                { value: 'CATEGORY', label: 'Category Slug' },
                { value: 'COLLECTION', label: 'Collection Slug' },
              ]}
            />
            <Input label={lang === 'ar' ? 'Slug الوجهة' : 'Destination Slug'} value={destRef} onChange={(e) => setDestRef(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Select
              label={lang === 'ar' ? 'الحالة' : 'Status'}
              value={iStatus}
              onChange={(e) => setIStatus(e.target.value as PublishStatus)}
              options={[
                { value: 'DRAFT', label: 'DRAFT' },
                { value: 'PUBLISHED', label: 'PUBLISHED' },
              ]}
            />
            <Input label={lang === 'ar' ? 'انتهاء الصلاحية' : 'Expires At'} type="datetime-local" value={iExpires} onChange={(e) => setIExpires(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button type="button" variant="glass" onClick={() => setItemModalGroupId(null)}>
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
