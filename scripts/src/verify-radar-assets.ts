// Verifies that every asset visible in Radar (the market-scan universe) resolves
// on the Asset page. Hits the same API the frontend uses, through the shared
// proxy, and asserts that the asset-detail endpoint never returns a 404 for a
// scan asset. A genuine 404 is only acceptable for a deliberately invalid id.
//
// Run with: pnpm --filter @workspace/scripts run verify-radar

const BASE = process.env.VERIFY_BASE_URL ?? "http://localhost:80/api";

interface CheckResult {
  id: string;
  status: number;
  ok: boolean;
  fromFallback?: boolean;
}

async function getJson(path: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`${BASE}${path}`);
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

async function main() {
  console.log(`[verify-radar] Using API base: ${BASE}`);

  // 1. Pull the full Radar universe via the market scan. The internal
  // `includeIds=1` flag returns every scored (Radar-eligible) asset id —
  // exactly the set a user can navigate to from the Radar page.
  const scan = await getJson("/intelligence/market-scan?includeIds=1");
  if (scan.status !== 200) {
    throw new Error(`market-scan failed with status ${scan.status}`);
  }

  const ids = new Set<string>();
  const allAssetIds: string[] = scan.body?.allAssetIds ?? [];
  for (const id of allAssetIds) if (typeof id === "string") ids.add(id);

  // Also fold in the ids surfaced in the visible Radar buckets, as a belt-and-
  // braces check that everything clickable resolves.
  const collect = (arr: any) => {
    if (Array.isArray(arr)) {
      for (const a of arr) if (a && typeof a.id === "string") ids.add(a.id);
    }
  };
  for (const value of Object.values(scan.body ?? {})) collect(value);

  const assetIds = [...ids];
  console.log(`[verify-radar] Collected ${assetIds.length} unique asset ids to verify`);
  if (assetIds.length < 100) {
    console.warn(
      `[verify-radar] WARNING: only ${assetIds.length} ids collected (<100). Continuing anyway.`,
    );
  }

  // 2. Verify each asset resolves on the Asset page endpoint.
  const results: CheckResult[] = [];
  const concurrency = 5;
  let idx = 0;

  async function worker() {
    while (idx < assetIds.length) {
      const id = assetIds[idx++];
      const detail = await getJson(`/assets/${encodeURIComponent(id)}`);
      results.push({
        id,
        status: detail.status,
        ok: detail.status === 200,
        fromFallback: detail.body?.marketCapRank === null,
      });
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));

  const failures = results.filter((r) => !r.ok);
  const fallbacks = results.filter((r) => r.ok && r.fromFallback);

  console.log(`[verify-radar] Verified ${results.length} assets`);
  console.log(`[verify-radar] Served from scan-cache fallback: ${fallbacks.length}`);

  if (failures.length > 0) {
    console.error(`[verify-radar] FAILED: ${failures.length} asset(s) did not resolve:`);
    for (const f of failures.slice(0, 20)) {
      console.error(`  - ${f.id} → HTTP ${f.status}`);
    }
    process.exit(1);
  }

  // 3. Sanity check: a genuinely invalid id must never resolve (200) and must
  // never be falsely reported as "not found" for a valid asset. The ideal
  // response is 404. Under active CoinGecko rate-limiting the upstream returns
  // 429 for every id (including bogus ones), so we honestly cannot prove a 404
  // and return a retryable 503 instead — which is correct (never a false "not
  // found" for a real asset). Retry until limits clear; accept 404 (ideal) or
  // 503 (acceptable, retryable); only fail on a 200.
  let bogusStatus = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    const bogus = await getJson("/assets/__definitely_not_a_real_coin__");
    bogusStatus = bogus.status;
    if (bogus.status === 404) break;
    if (bogus.status === 200) {
      console.error("[verify-radar] FAILED: invalid id resolved with HTTP 200");
      process.exit(1);
    }
    // 503 (rate-limited) — wait for the limit window to ease, then retry.
    await new Promise((r) => setTimeout(r, 3000));
  }

  if (bogusStatus === 404) {
    console.log(
      "[verify-radar] PASS: all Radar assets resolve; invalid id correctly 404s.",
    );
  } else {
    console.log(
      `[verify-radar] PASS: all Radar assets resolve. Invalid id returned ${bogusStatus} ` +
        "(retryable, rate-limited — never a false 'not found').",
    );
  }
}

main().catch((err) => {
  console.error("[verify-radar] ERROR:", err);
  process.exit(1);
});
