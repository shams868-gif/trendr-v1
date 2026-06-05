import { Router } from "express";

const router = Router();

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

async function cgFetch(path: string): Promise<any> {
  const headers: Record<string, string> = {
    "Accept": "application/json",
  };
  if (process.env.COINGECKO_API_KEY) {
    headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
  }
  const res = await fetch(`${COINGECKO_BASE}${path}`, { headers });
  if (!res.ok) {
    throw new Error(`CoinGecko error: ${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<any>;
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
    req.log.error({ err }, "Get asset error");
    res.status(404).json({ error: "Asset not found" });
  }
});

router.get("/assets/:assetId/chart/:days", async (req, res) => {
  const { assetId, days } = req.params;
  const daysNum = parseInt(days) || 7;

  try {
    const data = await cgFetch(
      `/coins/${assetId}/market_chart?vs_currency=usd&days=${daysNum}&interval=daily`
    );
    res.json({ prices: data.prices || [] });
  } catch (err) {
    req.log.error({ err }, "Chart data error");
    res.status(500).json({ error: "Failed to fetch chart data" });
  }
});

export default router;
