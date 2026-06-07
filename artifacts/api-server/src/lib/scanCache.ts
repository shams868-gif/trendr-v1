// Shared server-side market-scan cache.
//
// The market scan (top-200 scored assets, including the internal `allAssets`
// list) is the same data that powers the Radar page. The asset-detail and
// single-asset intelligence routes fall back to this cache when a live
// CoinGecko call is rate-limited, which is what guarantees that any asset
// visible in Radar always resolves on the Asset page.

export interface ScanCacheEntry {
  data: unknown;
  expiresAt: number;
}

let scanCache: ScanCacheEntry | null = null;

export function getScanCache(): ScanCacheEntry | null {
  return scanCache;
}

export function setScanCache(entry: ScanCacheEntry): void {
  scanCache = entry;
}

// Find a scored asset by CoinGecko id in the cached scan's full asset list.
export function findScanAsset(id: string): any | null {
  const all = (scanCache?.data as any)?.allAssets as any[] | undefined;
  if (!all || all.length === 0) return null;
  const target = id.toLowerCase();
  return all.find((a) => String(a.id).toLowerCase() === target) ?? null;
}
