import { Router } from "express";
import { cgFetch, CoinGeckoError } from "../lib/coingecko";
import { findScanAsset } from "../lib/scanCache";
import { ensureScan } from "./intelligence";

const router = Router();

// Build an asset-detail payload from a cached scan asset. Fields not captured by
// the scan (rank/supply/description/links) are null; the ATH is derived from the
// scan's all-time-high change percentage relative to the current price.
function detailFromScanAsset(a: any) {
  const cp: number = a.currentPrice ?? 0;
  const athPct: number = a.athChangePercentage ?? 0;
  const ath = athPct < 0 ? cp / (1 + athPct / 100) : cp;
  return {
    id: a.id,
    name: a.name,
    symbol: a.symbol,
    image: a.image ?? null,
    currentPrice: cp,
    marketCap: a.marketCap ?? 0,
    volume24h: a.volume24h ?? 0,
    priceChange24h: a.priceChange24h ?? 0,
    priceChange7d: a.priceChange7d ?? null,
    priceChange30d: a.priceChange30d ?? null,
    marketCapRank: null,
    circulatingSupply: null,
    totalSupply: null,
    maxSupply: null,
    allTimeHigh: ath,
    allTimeHighDate: null,
    description: null,
    homepage: null,
    twitterHandle: null,
  };
}

router.get("/assets/search", async (req, res) => {
  const q = req.query.q as string;
  if (!q) {
    res.status(400).json({ error: "Query parameter q is required" });
    return;
  }

  try {
    const data = await cgFetch(`/search?query=${encodeURIComponent(q)}`);
    const results = (data.coins || []).slice(0, 10).map((c: any) => ({
      id: c.id,
      name: c.name,
      symbol: c.symbol,
      thumb: c.thumb || null,
      marketCapRank: c.market_cap_rank || null,
    }));
    res.json(results);
  } catch (err) {
    req.log.error({ err }, "Asset search error");
    res.status(500).json({ error: "Failed to search assets" });
  }
});

router.get("/assets/trending", async (req, res) => {
  try {
    const data = await cgFetch("/search/trending");
    const coins = (data.coins || []).slice(0, 8).map((c: any) => ({
      id: c.item.id,
      name: c.item.name,
      symbol: c.item.symbol,
      thumb: c.item.small || c.item.thumb || "",
      score: c.item.score ?? 0,
      priceChange24h: c.item.data?.price_change_percentage_24h?.usd ?? null,
      price: c.item.data?.price != null
        ? (typeof c.item.data.price === "string"
            ? parseFloat((c.item.data.price as string).replace(/[^0-9.]/g, ""))
            : Number(c.item.data.price))
        : null,
    }));
    res.json(coins);
  } catch (err) {
    req.log.error({ err }, "Trending assets error");
    res.status(500).json({ error: "Failed to fetch trending assets" });
  }
});

router.get("/assets/markets", async (req, res) => {
  const page = parseInt(req.query.page as string) || 1;

  try {
    const data = await cgFetch(
      `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=20&page=${page}&sparkline=false&price_change_percentage=7d`
    );
    const markets = data.map((c: any) => ({
      id: c.id,
      name: c.name,
      symbol: c.symbol,
      image: c.image || null,
      currentPrice: c.current_price ?? 0,
      marketCap: c.market_cap ?? 0,
      volume24h: c.total_volume ?? 0,
      priceChange24h: c.price_change_percentage_24h ?? 0,
      priceChange7d: c.price_change_percentage_7d_in_currency ?? null,
      marketCapRank: c.market_cap_rank ?? 0,
      circulatingSupply: c.circulating_supply ?? null,
    }));
    res.json(markets);
  } catch (err) {
    req.log.error({ err }, "Top markets error");
    res.status(500).json({ error: "Failed to fetch markets" });
  }
});

router.get("/assets/:assetId", async (req, res) => {
  const { assetId } = req.params;

  try {
    const data = await cgFetch(
      `/coins/${assetId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`
    );

    const md = data.market_data || {};
    const result = {
      id: data.id,
      name: data.name,
      symbol: data.symbol,
      image: data.image?.large || data.image?.small || null,
      currentPrice: md.current_price?.usd ?? 0,
      marketCap: md.market_cap?.usd ?? 0,
      volume24h: md.total_volume?.usd ?? 0,
      priceChange24h: md.price_change_percentage_24h ?? 0,
      priceChange7d: md.price_change_percentage_7d ?? null,
      priceChange30d: md.price_change_percentage_30d ?? null,
      marketCapRank: data.market_cap_rank ?? 0,
      circulatingSupply: md.circulating_supply ?? null,
      totalSupply: md.total_supply ?? null,
      maxSupply: md.max_supply ?? null,
      allTimeHigh: md.ath?.usd ?? null,
      allTimeHighDate: md.ath_date?.usd ?? null,
      description: data.description?.en
        ? data.description.en.replace(/<[^>]*>/g, "").slice(0, 500)
        : null,
      homepage: data.links?.homepage?.[0] || null,
      twitterHandle: data.links?.twitter_screen_name || null,
    };
    res.json(result);
  } catch (err) {
    const status = err instanceof CoinGeckoError ? err.status : 0;

    // Transient failure (429/5xx/network): fall back to the cached scan so any
    // asset visible in Radar still resolves. If the scan isn't populated yet,
    // build it once and retry the lookup.
    if (status !== 404) {
      let scanAsset = findScanAsset(assetId);
      if (!scanAsset) {
        try {
          await ensureScan();
          scanAsset = findScanAsset(assetId);
        } catch (scanErr) {
          req.log.error({ scanErr }, "Scan fallback failed for asset detail");
        }
      }
      if (scanAsset) {
        req.log.warn({ assetId }, "Asset detail served from scan-cache fallback");
        res.json(detailFromScanAsset(scanAsset));
        return;
      }
    }

    // Genuine 404: the id is invalid and not in the scan universe.
    if (status === 404) {
      req.log.info({ assetId }, "Asset not found (genuine 404)");
      res.status(404).json({ error: "Asset not found" });
      return;
    }

    // Transient failure with no fallback available — signal retryable error.
    req.log.error({ err, assetId }, "Get asset error (transient, no fallback)");
    res.status(503).json({ error: "Asset data temporarily unavailable" });
  }
});

router.get("/assets/:assetId/chart/:days", async (req, res) => {
  const { assetId, days } = req.params;
  const daysNum = parseInt(days) || 7;

  try {
    const data = await cgFetch(
      `/coins/${assetId}/market_chart?vs_currency=usd&days=${daysNum}&interval=daily`,
      { ttlMs: 5 * 60 * 1000 }
    );
    res.json({ prices: data.prices || [] });
  } catch (err) {
    // The chart is non-critical; the UI renders a graceful "NO TELEMETRY" state
    // for an empty series, so never fail the page over a rate-limited chart.
    req.log.warn({ err, assetId }, "Chart data unavailable — returning empty series");
    res.json({ prices: [] });
  }
});

export default router;
