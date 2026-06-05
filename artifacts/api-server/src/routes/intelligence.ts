import { Router } from "express";

const router = Router();

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

async function cgFetch(path: string): Promise<any> {
  const headers: Record<string, string> = { "Accept": "application/json" };
  if (process.env.COINGECKO_API_KEY) {
    headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
  }
  const res = await fetch(`${COINGECKO_BASE}${path}`, { headers });
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
  return res.json() as Promise<any>;
}

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

interface ScoredAsset {
  id: string;
  name: string;
  symbol: string;
  image: string | null;
  currentPrice: number;
  priceChange24h: number;
  priceChange7d: number;
  marketCap: number;
  volume24h: number;
  trendScore: number;
  momentumScore: number;
  volumeScore: number;
  riskScore: number;
  opportunityScore: number;
}

function scoreAsset(c: any): ScoredAsset {
  const change24h: number = c.price_change_percentage_24h ?? 0;
  const change7d: number = c.price_change_percentage_7d_in_currency ?? 0;
  const volume: number = c.total_volume ?? 0;
  const marketCap: number = c.market_cap ?? 1;
  const turnoverRate = marketCap > 0 ? volume / marketCap : 0;

  // --- Trend Score (0-100) ---
  // Measures directional momentum. 50 = flat, >50 = bullish pressure
  const trendRaw = 50 + change24h * 1.8 + change7d * 0.7;
  const trendScore = Math.round(clamp(trendRaw, 0, 100));

  // --- Momentum Score (0-100) ---
  // Measures acceleration: is today outperforming the weekly average?
  // Positive = gaining speed; negative = losing speed
  const avg7dDaily = change7d / 7;
  const acceleration = change24h - avg7dDaily;
  const momentumScore = Math.round(clamp(50 + acceleration * 6, 0, 100));

  // --- Volume Growth Score (0-100) ---
  // Turnover >5% = normal, >10% = elevated, >20% = breakout
  // Map: 2% → ~13, 10% → ~67, 15% → 100
  const volumeScore = Math.round(clamp((turnoverRate / 0.15) * 100, 0, 100));

  // --- Risk Score (0-100) ---
  // Combines volatility (bad) + market cap risk tier
  // Higher = riskier. Large caps are safer.
  const absVol = Math.abs(change24h) * 2.5 + Math.abs(change7d) * 0.4;
  const capRisk =
    marketCap > 100_000_000_000 ? 5 :
    marketCap > 20_000_000_000 ? 15 :
    marketCap > 5_000_000_000 ? 28 :
    marketCap > 1_000_000_000 ? 42 :
    marketCap > 200_000_000 ? 58 : 75;
  const riskScore = Math.round(clamp(absVol * 0.55 + capRisk * 0.45, 0, 100));

  // --- Opportunity Score (0-100) ---
  // Bullish trend + accelerating momentum + unusual volume activity − risk penalty
  const opportunityScore = Math.round(clamp(
    trendScore * 0.35 +
    momentumScore * 0.30 +
    volumeScore * 0.20 +
    (100 - riskScore) * 0.15,
    0, 100
  ));

  return {
    id: c.id,
    name: c.name,
    symbol: c.symbol,
    image: c.image || null,
    currentPrice: c.current_price ?? 0,
    priceChange24h: change24h,
    priceChange7d: change7d,
    marketCap,
    volume24h: volume,
    trendScore,
    momentumScore,
    volumeScore,
    riskScore,
    opportunityScore,
  };
}

// Server-side cache: avoid hammering CoinGecko on every page load
let scanCache: { data: unknown; expiresAt: number } | null = null;
const SCAN_TTL_MS = 5 * 60 * 1000; // 5 minutes

// Market scan must be registered BEFORE /:assetId to avoid capture
router.get("/intelligence/market-scan", async (req, res) => {
  // Return cached result if still fresh
  if (scanCache && Date.now() < scanCache.expiresAt) {
    res.json(scanCache.data);
    return;
  }

  try {
    // Stagger the two requests slightly to stay under rate limits
    const page1 = await cgFetch(
      "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=7d"
    );
    await new Promise((r) => setTimeout(r, 300));
    const page2 = await cgFetch(
      "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=2&sparkline=false&price_change_percentage=7d"
    );

    const allCoins: any[] = [...(page1 || []), ...(page2 || [])];
    const scored = allCoins.map(scoreAsset);

    // Section 1: Top Emerging Opportunities — highest composite score
    const topOpportunities = [...scored]
      .sort((a, b) => b.opportunityScore - a.opportunityScore)
      .slice(0, 8);

    // Section 2: Momentum Leaders — accelerating positive price movement
    const momentumLeaders = [...scored]
      .filter((a) => a.priceChange24h > 0 && a.momentumScore > 52)
      .sort((a, b) => b.momentumScore - a.momentumScore)
      .slice(0, 6);

    // Section 3: Volume Breakouts — unusually high turnover vs market cap
    const volumeBreakouts = [...scored]
      .filter((a) => a.volumeScore > 40)
      .sort((a, b) => b.volumeScore - a.volumeScore)
      .slice(0, 6);

    // Section 4: High Conviction Trends — strong & sustained directional trend
    const highConvictionTrends = [...scored]
      .filter(
        (a) => a.priceChange24h > 0 && a.priceChange7d > 3 && a.trendScore > 58
      )
      .sort((a, b) => b.trendScore - a.trendScore)
      .slice(0, 6);

    // Market summary stats
    const bullishCount = scored.filter((a) => a.trendScore > 55).length;
    const bearishCount = scored.filter((a) => a.trendScore < 45).length;
    const neutralCount = scored.length - bullishCount - bearishCount;
    const avgOpportunityScore =
      scored.length > 0
        ? Math.round(scored.reduce((s, a) => s + a.opportunityScore, 0) / scored.length)
        : 0;
    const dominantTrend =
      bullishCount > bearishCount
        ? "bullish"
        : bearishCount > bullishCount
        ? "bearish"
        : "neutral";

    const topGainer = [...scored].sort((a, b) => b.priceChange24h - a.priceChange24h)[0]?.name ?? "";
    const topLoser = [...scored].sort((a, b) => a.priceChange24h - b.priceChange24h)[0]?.name ?? "";

    const result = {
      topOpportunities,
      momentumLeaders,
      volumeBreakouts,
      highConvictionTrends,
      summary: {
        bullishCount,
        bearishCount,
        neutralCount,
        avgOpportunityScore,
        dominantTrend,
        totalScanned: scored.length,
        topGainer,
        topLoser,
      },
      scannedAt: new Date().toISOString(),
    };

    // Store in server-side cache
    scanCache = { data: result, expiresAt: Date.now() + SCAN_TTL_MS };
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Market scan error");
    res.status(500).json({ error: "Failed to run market scan" });
  }
});

router.get("/intelligence/:assetId", async (req, res) => {
  const { assetId } = req.params;

  try {
    const data = await cgFetch(
      `/coins/${assetId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`
    );

    const md = data.market_data || {};
    const change24h: number = md.price_change_percentage_24h ?? 0;
    const change7d: number = md.price_change_percentage_7d ?? 0;
    const change30d: number = md.price_change_percentage_30d ?? 0;
    const volume: number = md.total_volume?.usd ?? 0;
    const marketCap: number = md.market_cap?.usd ?? 0;
    const currentPrice: number = md.current_price?.usd ?? 0;
    const ath: number = md.ath?.usd ?? currentPrice;

    const momentumScore = clamp(50 + change24h * 2 + change7d * 0.5 + change30d * 0.2, 0, 100);
    const volRatio = marketCap > 0 ? clamp((volume / marketCap) * 200, 0, 40) : 0;
    const trendScore = Math.round(clamp(momentumScore * 0.7 + volRatio * 0.3, 0, 100));

    const volatility = Math.abs(change24h) + Math.abs(change7d) * 0.3;
    const liquidity = marketCap > 10_000_000_000 ? 0 : marketCap > 1_000_000_000 ? 20 : 40;
    const athDistance = ath > 0 ? clamp(((ath - currentPrice) / ath) * 50, 0, 40) : 20;
    const riskScore = Math.round(clamp(volatility * 1.5 + liquidity + athDistance * 0.3, 0, 100));

    const trendDirection = change24h > 2 ? "bullish" : change24h < -2 ? "bearish" : "neutral";
    const trendStrength = trendScore > 70 ? "strong" : trendScore > 40 ? "moderate" : "weak";
    const riskLevel = riskScore > 65 ? "high" : riskScore > 35 ? "medium" : "low";

    const signals = [];

    if (Math.abs(change24h) > 5) {
      signals.push({
        type: "price_movement",
        message: `Price ${change24h > 0 ? "surged" : "dropped"} ${Math.abs(change24h).toFixed(1)}% in 24h`,
        severity: Math.abs(change24h) > 10 ? "high" : "medium",
      });
    }

    if (volRatio > 15) {
      signals.push({
        type: "volume",
        message: "Unusual volume activity detected — potential accumulation",
        severity: "medium",
      });
    }

    if (change7d > 10) {
      signals.push({
        type: "trend",
        message: `7-day momentum strong: +${change7d.toFixed(1)}%`,
        severity: "low",
      });
    } else if (change7d < -10) {
      signals.push({
        type: "trend",
        message: `Downward pressure sustained: ${change7d.toFixed(1)}% over 7 days`,
        severity: "high",
      });
    }

    if (ath > 0 && currentPrice > ath * 0.95) {
      signals.push({
        type: "ath",
        message: "Asset approaching all-time high — resistance zone active",
        severity: "medium",
      });
    }

    if (marketCap > 100_000_000_000) {
      signals.push({
        type: "market_cap",
        message: "High market cap reduces manipulation risk",
        severity: "low",
      });
    }

    if (signals.length === 0) {
      signals.push({
        type: "neutral",
        message: "Market activity within normal parameters",
        severity: "low",
      });
    }

    const sentimentText = trendScore > 65 ? "bullish" : trendScore > 35 ? "neutral" : "bearish";
    const executiveSummary = `${data.name} is showing ${trendStrength} ${trendDirection} momentum with a Trend Score of ${trendScore}/100. Risk level is ${riskLevel} (${riskScore}/100). ${signals[0]?.message ?? ""}`;

    res.json({
      assetId,
      trendScore,
      riskScore,
      trendDirection,
      trendStrength,
      riskLevel,
      signals,
      executiveSummary,
      sentiment: sentimentText,
    });
  } catch (err) {
    req.log.error({ err }, "Intelligence error");
    res.status(500).json({ error: "Failed to generate intelligence report" });
  }
});

export default router;
