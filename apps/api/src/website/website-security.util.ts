import { BadRequestException, ForbiddenException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as net from 'net';

const ALLOWED_LOCAL_MEDIA_RE =
  /^\/api\/v1\/uploads\/(?:products|website\/(?:banners|stories|categories|collections|settings))\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|avif|mp4|webm)$/;

const ALLOWED_INTERNAL_PATH_RE = /^\/(?:[a-zA-Z0-9/_-]*)$/;

const PRIVATE_IPV4_RE =
  /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/;

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    return PRIVATE_IPV4_RE.test(lower);
  }
  if (net.isIPv6(lower)) {
    return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  return false;
}

/**
 * Validates URLs stored in Website CMS (media, links, social URLs) to prevent XSS (`javascript:`, `data:`)
 * and SSRF against internal/loopback hosts.
 */
export function assertSafeWebsiteUrl(
  rawUrl: string | undefined | null,
  options: { allowInternalPage?: boolean; allowRelativeMedia?: boolean } = {}
): string | undefined {
  if (rawUrl === undefined || rawUrl === null) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    throw new BadRequestException('Unsafe URL scheme is not allowed');
  }

  if (options.allowRelativeMedia !== false && ALLOWED_LOCAL_MEDIA_RE.test(trimmed)) {
    return trimmed;
  }

  if (options.allowInternalPage && ALLOWED_INTERNAL_PATH_RE.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException('Invalid URL format');
  }

  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('External URLs must use HTTPS');
  }
  if (parsed.username || parsed.password) {
    throw new BadRequestException('URLs must not embed credentials');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new BadRequestException('Private or loopback destination hosts are not allowed');
  }

  return parsed.toString();
}

/**
 * Strips script/style blocks, HTML tags, and control characters from CMS plain-text fields.
 */
export function sanitizePlainText(value: string | undefined | null): string | undefined {
  if (value === undefined || value === null) return undefined;
  const cleaned = value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return cleaned;
}

export function normalizeSlug(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!slug || slug.length < 2) {
    throw new BadRequestException('Slug must contain at least 2 alphanumeric characters');
  }
  return slug;
}

export const ALLOWED_MEDIA_FOLDERS = [
  'banners',
  'stories',
  'categories',
  'collections',
  'settings',
] as const;

export type WebsiteMediaFolder = (typeof ALLOWED_MEDIA_FOLDERS)[number];

export interface ValidatedMediaFile {
  ext: 'jpg' | 'png' | 'webp' | 'avif' | 'mp4' | 'webm';
  mimeType: string;
  mediaType: 'IMAGE' | 'VIDEO';
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Verifies uploaded file buffer against strict magic-byte signatures (rejects SVG, HTML, scripts, and spoofed extensions).
 */
export function verifyWebsiteMediaBuffer(
  buf: Buffer,
  declaredMime: string
): ValidatedMediaFile {
  if (!buf || buf.length === 0) {
    throw new BadRequestException('Uploaded file is empty');
  }

  const mime = (declaredMime || '').toLowerCase().trim();
  if (mime.includes('svg') || mime.includes('html') || mime.includes('xml') || mime.includes('javascript')) {
    throw new BadRequestException('Active content (SVG/HTML/XML) is forbidden');
  }

  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP';
  const isFtyp = buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  const ftypBrand = isFtyp ? buf.subarray(8, 12).toString('ascii') : '';
  const isAvif = isFtyp && (ftypBrand === 'avif' || ftypBrand === 'avis');
  const isMp4 =
    isFtyp &&
    ['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'qt  '].includes(ftypBrand);
  const isWebm =
    buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;

  if (isJpeg && (mime === 'image/jpeg' || mime === 'image/jpg')) {
    if (buf.length > MAX_IMAGE_BYTES) throw new BadRequestException('Image exceeds 5 MB limit');
    return { ext: 'jpg', mimeType: 'image/jpeg', mediaType: 'IMAGE' };
  }
  if (isPng && mime === 'image/png') {
    if (buf.length > MAX_IMAGE_BYTES) throw new BadRequestException('Image exceeds 5 MB limit');
    return { ext: 'png', mimeType: 'image/png', mediaType: 'IMAGE' };
  }
  if (isWebp && mime === 'image/webp') {
    if (buf.length > MAX_IMAGE_BYTES) throw new BadRequestException('Image exceeds 5 MB limit');
    return { ext: 'webp', mimeType: 'image/webp', mediaType: 'IMAGE' };
  }
  if (isAvif && mime === 'image/avif') {
    if (buf.length > MAX_IMAGE_BYTES) throw new BadRequestException('Image exceeds 5 MB limit');
    return { ext: 'avif', mimeType: 'image/avif', mediaType: 'IMAGE' };
  }
  if (isMp4 && mime === 'video/mp4') {
    if (buf.length > MAX_VIDEO_BYTES) throw new BadRequestException('Video exceeds 15 MB limit');
    return { ext: 'mp4', mimeType: 'video/mp4', mediaType: 'VIDEO' };
  }
  if (isWebm && mime === 'video/webm') {
    if (buf.length > MAX_VIDEO_BYTES) throw new BadRequestException('Video exceeds 15 MB limit');
    return { ext: 'webm', mimeType: 'video/webm', mediaType: 'VIDEO' };
  }

  throw new BadRequestException(
    'Unsupported or spoofed media file. Allowed: JPG, PNG, WebP, AVIF (<=5MB) and MP4, WebM (<=15MB).'
  );
}

function getPreviewSigningSecret(): string {
  return (
    process.env.WEBSITE_PREVIEW_SECRET ||
    process.env.JWT_ACCESS_SECRET ||
    'tala-local-preview-signing-key-2026'
  );
}

export interface PreviewTokenPayload {
  storeId: string;
  userId: string;
  exp: number;
}

export function signWebsitePreviewToken(
  storeId: string,
  userId: string,
  ttlSeconds = 900
): { token: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + Math.min(3600, Math.max(60, ttlSeconds));
  const payloadB64 = Buffer.from(JSON.stringify({ storeId, userId, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getPreviewSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyWebsitePreviewToken(token: string | undefined): PreviewTokenPayload {
  if (!token || !token.includes('.')) {
    throw new ForbiddenException('Missing or invalid preview token');
  }
  const [payloadB64, sig] = token.split('.', 2);
  if (!payloadB64 || !sig) {
    throw new ForbiddenException('Malformed preview token');
  }

  const expectedSig = crypto
    .createHmac('sha256', getPreviewSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new ForbiddenException('Invalid preview token signature');
  }

  let parsed: PreviewTokenPayload;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as PreviewTokenPayload;
  } catch {
    throw new ForbiddenException('Invalid preview token payload');
  }

  if (!parsed.storeId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
    throw new ForbiddenException('Preview token expired');
  }
  return parsed;
}
