import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { ApiError, uploadWebsiteMedia } from '../../services/apiClient';

export type PublishStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';
export type BannerPlacement = 'HERO' | 'SIDE_1' | 'SIDE_2';
export type BannerDestinationType =
  | 'PRODUCT'
  | 'CATEGORY'
  | 'COLLECTION'
  | 'NEW_ARRALS'
  | 'NEW_ARRIVALS'
  | 'INTERNAL_PAGE'
  | 'EXTERNAL_URL';

export interface WebsiteOverview {
  isLive: boolean;
  enablePublicAvailability: boolean;
  activeMainBanners: number;
  activeSideBanners: number;
  publishedStoryGroups: number;
  publishedStoryItems: number;
  visibleCategories: number;
  publishedProducts: number;
  activeCollections: number;
}

export interface WebsiteBanner {
  id: string;
  placement: BannerPlacement;
  status: PublishStatus;
  desktopImageUrl: string;
  tabletImageUrl?: string | null;
  mobileImageUrl?: string | null;
  videoUrl?: string | null;
  headline?: string | null;
  headlineAr?: string | null;
  subtitle?: string | null;
  subtitleAr?: string | null;
  description?: string | null;
  descriptionAr?: string | null;
  ctaLabel?: string | null;
  ctaLabelAr?: string | null;
  destinationType: BannerDestinationType;
  destinationRef?: string | null;
  displayOrder: number;
  autoplay: boolean;
  durationMs: number;
  transitionStyle: string;
  publishAt?: string | null;
  expiresAt?: string | null;
}

export interface WebsiteStoryItem {
  id: string;
  groupId: string;
  mediaType: 'IMAGE' | 'VIDEO';
  mediaUrl: string;
  thumbnailUrl?: string | null;
  durationMs: number;
  displayOrder: number;
  title?: string | null;
  titleAr?: string | null;
  description?: string | null;
  descriptionAr?: string | null;
  ctaLabel?: string | null;
  ctaLabelAr?: string | null;
  destinationType?: BannerDestinationType | null;
  destinationRef?: string | null;
  status: PublishStatus;
  publishAt?: string | null;
  expiresAt?: string | null;
}

export interface WebsiteStoryGroup {
  id: string;
  title: string;
  titleAr: string;
  coverImageUrl: string;
  status: PublishStatus;
  displayOrder: number;
  publishAt?: string | null;
  expiresAt?: string | null;
  items: WebsiteStoryItem[];
}

export interface WebsiteCategoryRow {
  id: string;
  code: string;
  name: string;
  nameAr: string;
  isActive: boolean;
  websiteMeta?: {
    id: string;
    isVisible: boolean;
    isFeatured: boolean;
    slug: string;
    displayName?: string | null;
    displayNameAr?: string | null;
    description?: string | null;
    descriptionAr?: string | null;
    coverImageUrl?: string | null;
    mobileImageUrl?: string | null;
    displayOrder: number;
    seoTitle?: string | null;
    seoTitleAr?: string | null;
    seoDescription?: string | null;
    seoDescriptionAr?: string | null;
  } | null;
}

export interface WebsiteProductRow {
  id: string;
  name: string;
  nameAr: string;
  sellingPrice: string | number;
  isActive: boolean;
  category: { id: string; name: string; nameAr: string; code: string };
  images: { url: string; isPrimary: boolean }[];
  websiteMeta?: {
    id: string;
    isPublished: boolean;
    isFeatured: boolean;
    isNewArrival: boolean;
    showPrice: boolean;
    showAvailability: boolean;
    slug: string;
    displayName?: string | null;
    displayNameAr?: string | null;
    description?: string | null;
    descriptionAr?: string | null;
    galleryUrls?: string[] | null;
    seoTitle?: string | null;
    seoTitleAr?: string | null;
    seoDescription?: string | null;
    seoDescriptionAr?: string | null;
  } | null;
}

export interface WebsiteCollectionRow {
  id: string;
  slug: string;
  title: string;
  titleAr: string;
  description?: string | null;
  descriptionAr?: string | null;
  coverImageUrl?: string | null;
  status: PublishStatus;
  displayOrder: number;
  publishAt?: string | null;
  expiresAt?: string | null;
  products: { productId: string; displayOrder: number; product: { id: string; name: string; nameAr: string } }[];
}

export interface WebsiteSettingsData {
  id: string;
  isLive: boolean;
  enablePublicAvailability: boolean;
  siteName: string;
  siteNameAr: string;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  defaultLang: 'ar' | 'en';
  contactPhone?: string | null;
  contactEmail?: string | null;
  storeAddress?: string | null;
  storeAddressAr?: string | null;
  socialLinks?: Record<string, string> | null;
  defaultSeoTitle?: string | null;
  defaultSeoTitleAr?: string | null;
  defaultSeoDescription?: string | null;
  defaultSeoDescriptionAr?: string | null;
  homepageSections?: { key: string; enabled: boolean; title?: string; titleAr?: string }[] | null;
}

export const statusBadgeTone = (status: PublishStatus) => {
  if (status === 'PUBLISHED') return 'success';
  if (status === 'SCHEDULED') return 'gold';
  if (status === 'ARCHIVED') return 'danger';
  return 'neutral';
};

interface MediaUploadFieldProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  folder: 'banners' | 'stories' | 'categories' | 'collections' | 'settings';
  allowVideo?: boolean;
  lang: 'ar' | 'en';
  disabled?: boolean;
}

export const MediaUploadField: React.FC<MediaUploadFieldProps> = ({
  label,
  value,
  onChange,
  folder,
  allowVideo = false,
  lang,
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(null);

    const isVideo = file.type.startsWith('video/');
    if (isVideo && !allowVideo) {
      setErr(lang === 'ar' ? 'يُسمح بالصور فقط لهذا الحقل' : 'Only image files are allowed here');
      return;
    }
    const maxBytes = isVideo ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErr(
        lang === 'ar'
          ? `الحجم يتجاوز الحد الأقصى (${isVideo ? '15MB' : '5MB'})`
          : `File exceeds max size (${isVideo ? '15MB' : '5MB'})`
      );
      return;
    }

    setUploading(true);
    try {
      const res = await uploadWebsiteMedia(file, folder);
      onChange(res.url);
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Input
        label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="/api/v1/uploads/website/..."
        disabled={disabled}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <input
          ref={inputRef}
          type="file"
          accept={
            allowVideo
              ? 'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm'
              : 'image/jpeg,image/png,image/webp,image/avif'
          }
          style={{ display: 'none' }}
          onChange={handleFile}
        />
        <Button
          type="button"
          size="sm"
          variant="glass"
          disabled={disabled || uploading}
          icon={<Upload size={13} />}
          onClick={() => inputRef.current?.click()}
        >
          {uploading
            ? lang === 'ar'
              ? 'جارٍ الرفع...'
              : 'Uploading...'
            : lang === 'ar'
              ? allowVideo
                ? 'رفع صورة / فيديو'
                : 'رفع صورة'
              : allowVideo
                ? 'Upload Image / Video'
                : 'Upload Image'}
        </Button>
        {err && <span className="field-error">{err}</span>}
      </div>
    </div>
  );
};
