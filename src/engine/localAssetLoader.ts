// Local-first asset resolver ready for 100% offline 100MB+ Android APKs.
// Checks ./assets/* first and falls back cleanly to jsDelivr CDN whenever the local file
// is missing (!res.ok) OR Vite/SPA serves an HTML fallback (content-type includes text/html).

export const ASSET_URLS = {
  carGlb: {
    local: './assets/car.glb',
    cdn: 'https://cdn.jsdelivr.net/gh/kingshivapoorv-cloud/apex-assets@main/car.glb',
  },
  roadColor: {
    local: './assets/road_color.jpg',
    cdn: 'https://cdn.jsdelivr.net/gh/kingshivapoorv-cloud/apex-assets@main/road_color.jpg',
  },
  roadNormal: {
    local: './assets/road_normal.jpg',
    cdn: 'https://cdn.jsdelivr.net/gh/kingshivapoorv-cloud/apex-assets@main/road_normal.jpg',
  },
} as const;

export type AssetKey = keyof typeof ASSET_URLS;

const resolvedCache = new Map<AssetKey, Promise<string>>();

export function isValidLocalAssetResponse(ok: boolean, contentType: string | null): boolean {
  if (!ok) return false;
  if (contentType && contentType.toLowerCase().includes('text/html')) return false;
  return true;
}

export function resolveLocalFirstAssetUrl(key: AssetKey): Promise<string> {
  const cached = resolvedCache.get(key);
  if (cached) return cached;

  const entry = ASSET_URLS[key];
  const promise = (async () => {
    try {
      const res = await fetch(entry.local, { method: 'HEAD', cache: 'force-cache' });
      const ct = res.headers.get('content-type');
      if (isValidLocalAssetResponse(res.ok, ct)) {
        return entry.local;
      }
    } catch {
      // Offline/missing local bundle — fall through to CDN
    }
    return entry.cdn;
  })();

  resolvedCache.set(key, promise);
  return promise;
}

export function tryLockLandscapeOrientation(): void {
  try {
    const orient = (typeof screen !== 'undefined' && screen.orientation) as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
      | undefined;
    const maybePromise = orient?.lock?.('landscape');
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {});
    }
  } catch {
    // Ignore on browsers/WebViews that reject orientation lock
  }
}
