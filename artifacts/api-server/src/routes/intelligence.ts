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

    // Trend Score (0–100): momentum-based
    const momentumScore = clamp(50 + change24h * 2 + change7d * 0.5 + change30d * 0.2, 0, 100);
    const volRatio = marketCap > 0 ? clamp((volume / marketCap) * 200, 0, 40) : 0;
    const trendScore = Math.round(clamp(momentumScore * 0.7 + volRatio * 0.3, 0, 100));

    // Risk Score (0–100): volatility and liquidity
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

    const sentimentText =
      trendScore > 65 ? "bullish" : trendScore > 35 ? "neutral" : "bearish";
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
