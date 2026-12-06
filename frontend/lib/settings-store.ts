import { posFetch } from '@/lib/api-client';
import type { StoreSettings } from '@/lib/types';

/**
 * Shared loader for store settings.
 *
 * Settings are needed by the app shell (header name/logo) and by nearly every
 * page (receipt logo, tax display), so a single navigation used to fire several
 * identical `GET settings` requests. This collapses them onto one in-flight
 * promise plus a short-lived cache.
 *
 * The cache is deliberately short-lived rather than permanent: settings are
 * edited from another tab or device, and a stale tax rate or store name would
 * be worse than an extra request. Callers that change settings must call
 * `invalidateSettings()` so their own UI reflects the write immediately.
 */
const CACHE_TTL_MS = 30_000;

let cached: StoreSettings | null = null;
let cachedAt = 0;
let inflight: Promise<StoreSettings> | null = null;

export function loadSettings(): Promise<StoreSettings> {
  if (cached && Date.now() - cachedAt < CACHE_TTL_MS) {
    return Promise.resolve(cached);
  }
  if (!inflight) {
    inflight = posFetch<StoreSettings>('settings')
      .then((settings) => {
        cached = settings;
        cachedAt = Date.now();
        return settings;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Drop the cached copy so the next `loadSettings()` refetches. */
export function invalidateSettings(): void {
  cached = null;
  cachedAt = 0;
  inflight = null;
}

/** Seed the cache with a freshly returned value after a successful write. */
export function setCachedSettings(settings: StoreSettings): void {
  cached = settings;
  cachedAt = Date.now();
}