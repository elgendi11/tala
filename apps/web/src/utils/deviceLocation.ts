export interface DeviceLocationInfo {
  labelAr: string;
  labelEn: string;
  latitude: number;
  longitude: number;
  syncedAt: string;
}

const STORAGE_KEY = 'tala_device_location_v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function getCachedDeviceLocation(): DeviceLocationInfo | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceLocationInfo;
    if (!parsed?.labelAr || !parsed?.syncedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isDeviceLocationCacheFresh(info: DeviceLocationInfo | null): boolean {
  if (!info?.syncedAt) return false;
  const age = Date.now() - new Date(info.syncedAt).getTime();
  return !Number.isNaN(age) && age < CACHE_TTL_MS;
}

async function reverseGeocode(
  lat: number,
  lon: number,
  lang: 'ar' | 'en'
): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(6)
      )}&lon=${encodeURIComponent(lon.toFixed(6))}&accept-language=${lang}`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data?.address ?? {};
    const district =
      addr.neighbourhood ||
      addr.suburb ||
      addr.quarter ||
      addr.city_district ||
      addr.town ||
      addr.village;
    const city = addr.city || addr.state || addr.county;
    const parts = [district, city].filter(Boolean);
    if (parts.length > 0) return parts.join(lang === 'ar' ? '، ' : ', ');
    if (typeof data?.display_name === 'string') {
      return data.display_name.split(',').slice(0, 2).join(lang === 'ar' ? '، ' : ', ').trim();
    }
    return null;
  } catch {
    return null;
  }
}

export async function syncDeviceLocation(force = false): Promise<DeviceLocationInfo | null> {
  const cached = getCachedDeviceLocation();
  if (!force && isDeviceLocationCacheFresh(cached)) {
    return cached;
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return cached;
  }

  try {
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 6000,
        maximumAge: 10 * 60 * 1000,
      });
    });

    const { latitude, longitude } = pos.coords;
    const [arName, enName] = await Promise.all([
      reverseGeocode(latitude, longitude, 'ar'),
      reverseGeocode(latitude, longitude, 'en'),
    ]);

    const fallbackCoords = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
    const info: DeviceLocationInfo = {
      labelAr: arName || enName || fallbackCoords,
      labelEn: enName || arName || fallbackCoords,
      latitude,
      longitude,
      syncedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(info));
    } catch {
      // Ignore storage quota errors
    }

    return info;
  } catch {
    return cached;
  }
}
