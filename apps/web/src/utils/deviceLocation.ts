export type DeviceLocationSource = 'gps' | 'ip';

export interface DeviceLocationInfo {
  labelAr: string;
  labelEn: string;
  latitude: number;
  longitude: number;
  syncedAt: string;
  source: DeviceLocationSource;
}

export interface DeviceLocationSyncResult {
  location: DeviceLocationInfo | null;
  error?: string;
  errorAr?: string;
}

const STORAGE_KEY = 'tala_device_location_v1';
const LOCATION_UPDATED_EVENT = 'tala:device-location-updated';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 5000;
const GPS_TIMEOUT_MS = 8000;

let inFlightAutoSync: Promise<DeviceLocationSyncResult> | null = null;

function normalizeCachedLocation(raw: unknown): DeviceLocationInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<DeviceLocationInfo>;
  if (!parsed.labelAr || !parsed.syncedAt) return null;
  return {
    labelAr: parsed.labelAr,
    labelEn: parsed.labelEn || parsed.labelAr,
    latitude: typeof parsed.latitude === 'number' ? parsed.latitude : 0,
    longitude: typeof parsed.longitude === 'number' ? parsed.longitude : 0,
    syncedAt: parsed.syncedAt,
    source: parsed.source === 'ip' ? 'ip' : 'gps',
  };
}

export function getCachedDeviceLocation(): DeviceLocationInfo | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return normalizeCachedLocation(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function isDeviceLocationCacheFresh(info: DeviceLocationInfo | null): boolean {
  if (!info?.syncedAt) return false;
  const age = Date.now() - new Date(info.syncedAt).getTime();
  return !Number.isNaN(age) && age < CACHE_TTL_MS;
}

function persistAndBroadcast(info: DeviceLocationInfo): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(info));
  } catch {
    // Ignore storage quota errors
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<DeviceLocationInfo>(LOCATION_UPDATED_EVENT, { detail: info })
    );
  }
}

export function subscribeDeviceLocation(
  cb: (info: DeviceLocationInfo | null) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const handleCustomEvent = (event: Event) => {
    const customEvent = event as CustomEvent<DeviceLocationInfo | undefined>;
    cb(normalizeCachedLocation(customEvent.detail) ?? getCachedDeviceLocation());
  };

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      cb(getCachedDeviceLocation());
    }
  };

  window.addEventListener(LOCATION_UPDATED_EVENT, handleCustomEvent);
  window.addEventListener('storage', handleStorageEvent);

  return () => {
    window.removeEventListener(LOCATION_UPDATED_EVENT, handleCustomEvent);
    window.removeEventListener('storage', handleStorageEvent);
  };
}

function joinUniqueParts(parts: Array<string | null | undefined>, sep: string): string | null {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of parts) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
    if (unique.length >= 2) break;
  }
  return unique.length > 0 ? unique.join(sep) : null;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface BigDataCloudResponse {
  locality?: string;
  city?: string;
  principalSubdivision?: string;
  countryName?: string;
}

async function reverseGeocodeBigDataCloud(
  lat: number,
  lon: number,
  lang: 'ar' | 'en'
): Promise<string | null> {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
    lat.toFixed(6)
  )}&longitude=${encodeURIComponent(lon.toFixed(6))}&localityLanguage=${lang}`;

  const data = await fetchJsonWithTimeout<BigDataCloudResponse>(url);
  if (!data) return null;

  const sep = lang === 'ar' ? '، ' : ', ';
  return joinUniqueParts(
    [data.locality, data.city, data.principalSubdivision, data.countryName],
    sep
  );
}

interface NominatimResponse {
  address?: {
    neighbourhood?: string;
    suburb?: string;
    quarter?: string;
    city_district?: string;
    town?: string;
    village?: string;
    city?: string;
    state?: string;
    county?: string;
  };
  display_name?: string;
}

async function reverseGeocodeNominatim(
  lat: number,
  lon: number,
  lang: 'ar' | 'en'
): Promise<string | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    lat.toFixed(6)
  )}&lon=${encodeURIComponent(lon.toFixed(6))}&accept-language=${lang}`;

  const data = await fetchJsonWithTimeout<NominatimResponse>(url);
  if (!data) return null;

  const sep = lang === 'ar' ? '، ' : ', ';
  const addr = data.address ?? {};
  const district =
    addr.neighbourhood ||
    addr.suburb ||
    addr.quarter ||
    addr.city_district ||
    addr.town ||
    addr.village;
  const city = addr.city || addr.state || addr.county;
  const formatted = joinUniqueParts([district, city], sep);
  if (formatted) return formatted;

  if (typeof data.display_name === 'string') {
    return data.display_name
      .split(',')
      .slice(0, 2)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(sep);
  }
  return null;
}

async function reverseGeocode(lat: number, lon: number, lang: 'ar' | 'en'): Promise<string | null> {
  const bdc = await reverseGeocodeBigDataCloud(lat, lon, lang);
  if (bdc) return bdc;
  return reverseGeocodeNominatim(lat, lon, lang);
}

async function tryGpsLocation(force: boolean): Promise<DeviceLocationInfo | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return null;
  }

  try {
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: GPS_TIMEOUT_MS,
        maximumAge: force ? 0 : 10 * 60 * 1000,
      });
    });

    const { latitude, longitude } = pos.coords;
    const [arName, enName] = await Promise.all([
      reverseGeocode(latitude, longitude, 'ar'),
      reverseGeocode(latitude, longitude, 'en'),
    ]);

    const fallbackCoords = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
    return {
      labelAr: arName || enName || fallbackCoords,
      labelEn: enName || arName || fallbackCoords,
      latitude,
      longitude,
      syncedAt: new Date().toISOString(),
      source: 'gps',
    };
  } catch {
    return null;
  }
}

interface IpWhoIsResponse {
  success?: boolean;
  city?: string;
  region?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
}

interface IpApiCoResponse {
  error?: boolean;
  city?: string;
  region?: string;
  country_name?: string;
  latitude?: number;
  longitude?: number;
}

async function buildIpLocationInfo(
  city: string | undefined,
  region: string | undefined,
  country: string | undefined,
  latitude: number | undefined,
  longitude: number | undefined
): Promise<DeviceLocationInfo | null> {
  const enLabel = joinUniqueParts([city, region, country], ', ');
  const hasCoords =
    typeof latitude === 'number' &&
    !Number.isNaN(latitude) &&
    typeof longitude === 'number' &&
    !Number.isNaN(longitude);

  if (!enLabel && !hasCoords) return null;

  let arLabel: string | null = null;
  if (hasCoords) {
    arLabel = await reverseGeocodeBigDataCloud(latitude, longitude, 'ar');
  }

  const fallbackCoords = hasCoords ? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}` : '';
  const resolvedEn = enLabel || arLabel || fallbackCoords;
  const resolvedAr = arLabel || resolvedEn;
  if (!resolvedEn) return null;

  return {
    labelAr: resolvedAr,
    labelEn: resolvedEn,
    latitude: hasCoords ? latitude : 0,
    longitude: hasCoords ? longitude : 0,
    syncedAt: new Date().toISOString(),
    source: 'ip',
  };
}

async function tryIpLocation(): Promise<DeviceLocationInfo | null> {
  const ipWho = await fetchJsonWithTimeout<IpWhoIsResponse>('https://ipwho.is/');
  if (ipWho && ipWho.success !== false) {
    const info = await buildIpLocationInfo(
      ipWho.city,
      ipWho.region,
      ipWho.country,
      ipWho.latitude,
      ipWho.longitude
    );
    if (info) return info;
  }

  const ipApi = await fetchJsonWithTimeout<IpApiCoResponse>('https://ipapi.co/json/');
  if (ipApi && !ipApi.error) {
    const info = await buildIpLocationInfo(
      ipApi.city,
      ipApi.region,
      ipApi.country_name,
      ipApi.latitude,
      ipApi.longitude
    );
    if (info) return info;
  }

  return null;
}

async function performLocationSync(force: boolean): Promise<DeviceLocationSyncResult> {
  const cached = getCachedDeviceLocation();
  if (!force && isDeviceLocationCacheFresh(cached)) {
    return { location: cached };
  }

  const gpsInfo = await tryGpsLocation(force);
  if (gpsInfo) {
    persistAndBroadcast(gpsInfo);
    return { location: gpsInfo };
  }

  const ipInfo = await tryIpLocation();
  if (ipInfo) {
    persistAndBroadcast(ipInfo);
    return { location: ipInfo };
  }

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const error = isOffline
    ? 'Device appears offline. Check your internet connection and try again.'
    : 'Unable to determine location via GPS or network. Please check permissions or connection.';
  const errorAr = isOffline
    ? 'الجهاز غير متصل بالإنترنت. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
    : 'تعذر تحديد الموقع عبر GPS أو الشبكة. يرجى التحقق من الصلاحيات أو الاتصال بالإنترنت.';

  if (force) {
    return { location: null, error, errorAr };
  }

  return { location: cached, error, errorAr };
}

export async function syncDeviceLocationDetailed(
  force = false
): Promise<DeviceLocationSyncResult> {
  if (!force) {
    const cached = getCachedDeviceLocation();
    if (isDeviceLocationCacheFresh(cached)) {
      return { location: cached };
    }
    if (!inFlightAutoSync) {
      inFlightAutoSync = performLocationSync(false).finally(() => {
        inFlightAutoSync = null;
      });
    }
    return inFlightAutoSync;
  }

  return performLocationSync(true);
}

export async function syncDeviceLocation(force = false): Promise<DeviceLocationInfo | null> {
  const result = await syncDeviceLocationDetailed(force);
  return result.location;
}
