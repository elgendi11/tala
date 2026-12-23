const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let accessTokenStore: string | null = null;
let onSessionExpiredCallback: (() => void) | null = null;
let inflightRefresh: Promise<boolean> | null = null;

function isArabicActive(): boolean {
  try {
    const htmlLang = document.documentElement.getAttribute('lang');
    if (htmlLang === 'en' || htmlLang === 'ar') return htmlLang === 'ar';
    return localStorage.getItem('tala_lang') !== 'en';
  } catch {
    return true;
  }
}

function localizeApiMessage(raw: string, status: number): string {
  if (!isArabicActive()) return raw;
  const lower = raw.toLowerCase();
  if (lower.includes('session expired')) return 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مرة أخرى.';
  if (lower.includes('invalid credentials') || lower.includes('account disabled')) return 'بيانات الدخول غير صحيحة أو الحساب معطّل.';
  if (lower.includes('locked') || lower.includes('too many failed')) return 'تم إيقاف المحاولات مؤقتاً لكثرة محاولات الدخول الخاطئة.';
  if (status === 403 || lower.includes('forbidden') || lower.includes('permission')) return 'ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء.';
  if (status === 401 || lower.includes('unauthorized')) return 'يرجى تسجيل الدخول للمتابعة.';
  if (lower.includes('insufficient stock')) return 'الكمية المتاحة بالمخزون غير كافية لإتمام العملية.';
  if (lower.includes('shift')) return 'يرجى التأكد من فتح وردية الصندوق النقدي أولاً.';
  if (lower.includes('discount')) return 'نسبة الخصم تتجاوز الحد المسموح به لدورك الوظيفي.';
  if (lower.includes('already exists') || lower.includes('duplicate')) return 'هذه البيانات أو العملية مسجلة مسبقاً.';
  if (lower.includes('not found')) return 'السجل المطلوب غير موجود.';
  if (lower.includes('image') || lower.includes('mime') || lower.includes('550 kb')) return 'ملف الصورة غير صالح أو يتجاوز الحد المسموح به (550 كيلوبايت).';
  if (/^request failed \(\d+\)$/i.test(raw.trim())) return `تعذر تنفيذ الطلب (رمز ${status}).`;
  return raw;
}

export function setAuthTokens(accessToken: string | null, _refreshToken?: string | null): void {
  accessTokenStore = accessToken;
}

export function getAccessToken(): string | null {
  return accessTokenStore;
}

export function getApiBase(): string {
  return API_BASE;
}

export async function ensureFreshAccessToken(): Promise<string | null> {
  const refreshed = await refreshAccessToken();
  return refreshed ? accessTokenStore : null;
}

export function setSessionExpiredHandler(cb: () => void): void {
  onSessionExpiredCallback = cb;
}

async function refreshAccessToken(): Promise<boolean> {
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    try {
      const res = await fetch(`${API_BASE}/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) return false;
      const data = await res.json();
      accessTokenStore = data.accessToken ?? null;
      return Boolean(accessTokenStore);
    } catch {
      return false;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessTokenStore) {
    headers.set('Authorization', `Bearer ${accessTokenStore}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401 && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiRequest<T>(path, options, false);
    }
    setAuthTokens(null, null);
    onSessionExpiredCallback?.();
    throw new ApiError(401, localizeApiMessage('Session expired. Please sign in again.', 401));
  }

  const text = await res.text();
  const contentType = res.headers.get('content-type') || '';
  let payload: unknown = text;
  if (
    text &&
    (contentType.includes('application/json') ||
      text.trim().startsWith('{') ||
      text.trim().startsWith('['))
  ) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  } else if (!text) {
    payload = null;
  }

  if (!res.ok) {
    const errObj =
      typeof payload === 'object' && payload !== null
        ? (payload as { message?: string | string[] })
        : null;
    const msg =
      (Array.isArray(errObj?.message) ? errObj.message.join(', ') : errObj?.message) ||
      (typeof payload === 'string' && payload ? payload : `Request failed (${res.status})`);
    throw new ApiError(res.status, localizeApiMessage(msg, res.status));
  }

  return payload as T;
}

export async function uploadWebsiteMedia(
  file: File,
  folder: 'banners' | 'stories' | 'categories' | 'collections' | 'settings'
): Promise<{ url: string; mediaType: 'IMAGE' | 'VIDEO'; mimeType: string; sizeBytes: number }> {
  const form = new FormData();
  form.append('file', file);
  return apiRequest(`/v1/admin/website/media/upload?folder=${encodeURIComponent(folder)}`, {
    method: 'POST',
    body: form,
  });
}

