---
name: Intelligence scan cache shape
description: Why the Trendra intelligence scan cache must always carry the full asset list
---

# Trendra intelligence scan cache must carry the full asset list

The intelligence engine keeps a single shared in-memory `scanCache`. Two
endpoints populate it: `GET /intelligence/market-scan` and
`POST /intelligence/query`. The comparison / single-asset path resolves
mentioned tickers (e.g. BTC, ETH) against the **full top-200 scored list**
(`scan.allAssets`), NOT the curated subsets (topOpportunities, momentumLeaders,
volumeBreakouts, highConvictionTrends ≈26 assets). Large caps like BTC/ETH rarely
appear in those subsets.

**Rule:** every producer that writes `scanCache` MUST include `allAssets`. If only
one producer includes it, the other path silently falls back to top opportunities
("wrong assets" + "insufficient data"). Keep `allAssets` server-side only — strip
it from the `market-scan` client payload (both the fresh and cache-hit branches)
to keep the response lean.

**Why:** the original bug was that `market-scan` cached without `allAssets`; whichever
endpoint warmed the cache first decided whether comparisons worked. Asymmetric cache
shapes between producers reproduce the failure intermittently.

**Also:** asset matching uses `findAssetInList` with exact-priority order
(symbol → id → name → shortest-id prefix) plus an `ASSET_ALIASES` map (btc→bitcoin,
eth→ethereum). Avoid `id.includes(term)` — it matched `bitcoin-cash` for `bitcoin`.

**Note:** `detectMode` only recognizes "X vs Y", "compare X and/with Y", and
"analyze/about/for/on X". Phrasings like "is X better than Y" are NOT parsed as a
comparison (fall through to discovery). Gemini's own `parsed.mode` can disagree with
the local `detectMode`, so the response mode label may say "comparison" while the
attached assets came from the discovery fallback.
