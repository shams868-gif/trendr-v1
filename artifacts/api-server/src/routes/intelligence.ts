import { Router } from "express";
import { GoogleGenAI } from "@google/genai";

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

// ─── Symbol/name aliases → canonical CoinGecko id ────────────────────────────
const ASSET_ALIASES: Record<string, string> = {
  btc: "bitcoin", xbt: "bitcoin", bitcoin: "bitcoin",
  eth: "ethereum", ether: "ethereum", ethereum: "ethereum",
  sol: "solana", solana: "solana",
  bnb: "binancecoin",
  xrp: "ripple",
  ada: "cardano",
  doge: "dogecoin",
  dot: "polkadot",
  avax: "avalanche-2",
  matic: "matic-network", pol: "matic-network",
  link: "chainlink",
  ltc: "litecoin",
  trx: "tron",
  atom: "cosmos",
  uni: "uniswap",
  bch: "bitcoin-cash",
  near: "near",
  apt: "aptos",
  arb: "arbitrum",
  op: "optimism",
  sui: "sui",
  ena: "ethena",
};

// Find a single asset in the full scored list by symbol, id, or name.
// Uses exact matches first (avoids "bitcoin" matching "bitcoin-cash").
function findAssetInList(list: ScoredAsset[], term: string): ScoredAsset | null {
  const t = term.toLowerCase().trim();
  if (!t) return null;
  const canonical = ASSET_ALIASES[t] ?? t;
  // 1. exact symbol
  let m = list.find((a) => a.symbol?.toLowerCase() === t);
  if (m) return m;
  // 2. exact id (canonical resolves aliases like btc → bitcoin)
  m = list.find((a) => a.id?.toLowerCase() === canonical || a.id?.toLowerCase() === t);
  if (m) return m;
  // 3. exact name
  m = list.find((a) => a.name?.toLowerCase() === canonical || a.name?.toLowerCase() === t);
  if (m) return m;
  // 4. id prefix match — prefer shortest id (bitcoin before bitcoin-cash)
  const prefix = list
    .filter((a) => a.id?.toLowerCase().startsWith(canonical))
    .sort((a, b) => a.id.length - b.id.length);
  if (prefix.length) return prefix[0];
  return null;
}

// Server-side cache: avoid hammering CoinGecko on every page load
let scanCache: { data: unknown; expiresAt: number } | null = null;
const SCAN_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ─── Query result cache (10 min TTL, max 50 entries) ─────────────────────────
const QUERY_CACHE = new Map<string, { data: unknown; expiresAt: number }>();
const QUERY_TTL_MS = 10 * 60 * 1000;
const QUERY_CACHE_MAX = 50;

function getCachedQuery(key: string) {
  const entry = QUERY_CACHE.get(key);
  if (!entry || Date.now() >= entry.expiresAt) { QUERY_CACHE.delete(key); return null; }
  return entry.data;
}
function setCachedQuery(key: string, data: unknown) {
  if (QUERY_CACHE.size >= QUERY_CACHE_MAX) {
    const oldest = QUERY_CACHE.keys().next().value;
    if (oldest) QUERY_CACHE.delete(oldest);
  }
  QUERY_CACHE.set(key, { data, expiresAt: Date.now() + QUERY_TTL_MS });
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");
  return new GoogleGenAI({ apiKey });
}

// ─── Detect query mode ────────────────────────────────────────────────────────
type QueryMode = "comparison" | "single_asset" | "discovery";

function detectMode(question: string): { mode: QueryMode; assets: string[] } {
  const q = question.toLowerCase();
  // Comparison: "eth vs sol", "compare btc and eth"
  const vsMatch = q.match(/\b([a-z0-9]+)\s+vs\.?\s+([a-z0-9]+)\b/);
  if (vsMatch) return { mode: "comparison", assets: [vsMatch[1], vsMatch[2]] };
  const compareMatch = q.match(/compare\s+([a-z0-9]+)\s+(?:and|with)\s+([a-z0-9]+)/);
  if (compareMatch) return { mode: "comparison", assets: [compareMatch[1], compareMatch[2]] };
  // Single asset: "analyze avax", "what about sol", "tell me about btc"
  const analyzeMatch = q.match(/(?:analyze|analysis|about|for|on)\s+([a-z0-9]+)\b/);
  if (analyzeMatch) return { mode: "single_asset", assets: [analyzeMatch[1]] };
  return { mode: "discovery", assets: [] };
}

function buildIntelligenceContext(scan: any, mode: QueryMode, mentionedAssets: string[]): string {
  const fullList: ScoredAsset[] = scan.allAssets ?? [];

  let context = `=== TRENDRA MARKET INTELLIGENCE DATA ===\n`;
  context += `Scan Time: ${scan.scannedAt}\n`;
  context += `Market Bias: ${scan.summary?.dominantTrend?.toUpperCase()} (${scan.summary?.bullishCount} bullish / ${scan.summary?.neutralCount} neutral / ${scan.summary?.bearishCount} bearish out of ${scan.summary?.totalScanned} assets)\n`;
  context += `Average Opportunity Score: ${scan.summary?.avgOpportunityScore}/100\n`;
  context += `Top Gainer: ${scan.summary?.topGainer} | Top Loser: ${scan.summary?.topLoser}\n\n`;

  if (mode === "comparison" || mode === "single_asset") {
    // Resolve each mentioned asset against the FULL top-200 scan (not just curated subsets)
    const found: ScoredAsset[] = [];
    const notFound: string[] = [];
    for (const m of mentionedAssets) {
      const asset = findAssetInList(fullList, m);
      if (asset && !found.some((f) => f.id === asset.id)) found.push(asset);
      else if (!asset) notFound.push(m);
    }
    if (found.length > 0) {
      context += `=== SPECIFIC ASSET DATA (resolved from top-200 scan) ===\n`;
      found.forEach((a) => {
        context += `\n${a.name} (${a.symbol?.toUpperCase()})\n`;
        context += `  Price: $${a.currentPrice} | 24h: ${a.priceChange24h?.toFixed(2)}% | 7d: ${a.priceChange7d?.toFixed(2)}%\n`;
        context += `  Market Cap: $${(a.marketCap / 1e9)?.toFixed(2)}B | Volume 24h: $${(a.volume24h / 1e6)?.toFixed(1)}M\n`;
        context += `  Trend Score: ${a.trendScore}/100\n`;
        context += `  Momentum Score: ${a.momentumScore}/100\n`;
        context += `  Volume Score: ${a.volumeScore}/100\n`;
        context += `  Risk Score: ${a.riskScore}/100 (higher = riskier)\n`;
        context += `  Opportunity Score: ${a.opportunityScore}/100\n`;
      });
      context += `\n`;
    }
    if (notFound.length > 0) {
      context += `NOTE: The requested asset(s) [${notFound.join(", ")}] were not found in the current top-200 scan. Scores are unavailable for these.\n`;
    }
  }

  // Always include top opportunities for context
  context += `\n=== TOP EMERGING OPPORTUNITIES (ranked by Opportunity Score) ===\n`;
  scan.topOpportunities?.slice(0, 8).forEach((a: any, i: number) => {
    context += `${i + 1}. ${a.name} (${a.symbol?.toUpperCase()}) — Opp:${a.opportunityScore} Trend:${a.trendScore} Mom:${a.momentumScore} Vol:${a.volumeScore} Risk:${a.riskScore} | 24h:${a.priceChange24h?.toFixed(1)}% 7d:${a.priceChange7d?.toFixed(1)}%\n`;
  });

  context += `\n=== MOMENTUM LEADERS ===\n`;
  scan.momentumLeaders?.slice(0, 6).forEach((a: any, i: number) => {
    context += `${i + 1}. ${a.name} (${a.symbol?.toUpperCase()}) — Mom:${a.momentumScore} Trend:${a.trendScore} | 24h:${a.priceChange24h?.toFixed(1)}%\n`;
  });

  context += `\n=== VOLUME BREAKOUTS ===\n`;
  scan.volumeBreakouts?.slice(0, 6).forEach((a: any, i: number) => {
    context += `${i + 1}. ${a.name} (${a.symbol?.toUpperCase()}) — Vol:${a.volumeScore} | Turnover:${a.marketCap > 0 ? ((a.volume24h / a.marketCap) * 100).toFixed(1) : "?"}%\n`;
  });

  context += `\n=== HIGH CONVICTION TRENDS ===\n`;
  scan.highConvictionTrends?.slice(0, 6).forEach((a: any, i: number) => {
    context += `${i + 1}. ${a.name} (${a.symbol?.toUpperCase()}) — Trend:${a.trendScore} | 7d:${a.priceChange7d?.toFixed(1)}%\n`;
  });

  return context;
}

const QUERY_SYSTEM_PROMPT = `You are the Trendra Intelligence Engine — a proprietary market intelligence analyst.

RULES:
1. You ONLY analyze using the Trendra intelligence data provided to you. Never use outside knowledge to make claims about specific scores or prices.
2. Every conclusion must cite specific Trendra scores (Opportunity Score, Trend Score, Momentum Score, Volume Score, Risk Score).
3. If Trendra data for a requested asset is not available, state: "Insufficient Trendra intelligence data available for [asset]."
4. Do NOT give generic crypto advice. Every statement must be grounded in the provided data.
5. Be direct and analytical — like a hedge fund analyst, not a chatbot.

SCORE REFERENCE:
- Opportunity Score (0-100): Composite signal strength. 70+ = strong, 50-69 = moderate, <50 = weak.
- Trend Score (0-100): Price directional bias. >55 = bullish, <45 = bearish.
- Momentum Score (0-100): Acceleration vs 7d baseline. >65 = accelerating.
- Volume Score (0-100): Vol/MCap turnover. >70 = breakout activity.
- Risk Score (0-100): Higher = riskier. >65 = high risk.

OUTPUT FORMAT (respond ONLY with valid JSON, no markdown):
{
  "mode": "discovery|single_asset|comparison",
  "conclusion": "2-3 sentence direct analytical conclusion",
  "reasoning": "3-5 sentence explanation citing specific scores and signals",
  "signals": [
    {"label": "signal name", "description": "what this signal means", "weight": "high|medium|low"}
  ],
  "risks": [
    {"label": "risk name", "description": "specific risk identified"}
  ],
  "confidenceScore": 0-100,
  "opportunityScore": null or integer (primary asset's opportunity score if applicable),
  "trendScore": null or integer,
  "riskScore": null or integer,
  "marketContext": "1 sentence on the broader market context from the data",
  "dataContext": "brief note on which Trendra data sections informed this answer"
}`;

// ─── POST /intelligence/query — AI intelligence query ─────────────────────────
router.post("/intelligence/query", async (req, res) => {
  const { question } = req.body as { question?: string };
  if (!question || typeof question !== "string" || question.trim().length < 3) {
    res.status(400).json({ error: "question is required (min 3 characters)" });
    return;
  }

  // Query-level cache: same question within 10 min returns instantly
  const cacheKey = question.trim().toLowerCase();
  const cached = getCachedQuery(cacheKey);
  if (cached) {
    req.log.info({ cacheKey }, "Intelligence query cache hit");
    res.json(cached);
    return;
  }

  // Ensure we have scan data (use cache if available). Also rebuild if the cached
  // scan is missing the full asset list, which the comparison/single-asset path needs.
  let scan = scanCache?.data as any;
  const scanMissingFullList = !scan?.allAssets || scan.allAssets.length === 0;
  if (!scan || Date.now() >= (scanCache?.expiresAt ?? 0) || scanMissingFullList) {
    try {
      const page1 = await cgFetch(
        "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=7d"
      );
      await new Promise((r) => setTimeout(r, 300));
      const page2 = await cgFetch(
        "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=2&sparkline=false&price_change_percentage=7d"
      );
      const scored = [...(page1 || []), ...(page2 || [])].map(scoreAsset);
      const topOpportunities = [...scored].sort((a, b) => b.opportunityScore - a.opportunityScore).slice(0, 8);
      const momentumLeaders = [...scored].filter((a) => a.priceChange24h > 0 && a.momentumScore > 52).sort((a, b) => b.momentumScore - a.momentumScore).slice(0, 6);
      const volumeBreakouts = [...scored].filter((a) => a.volumeScore > 40).sort((a, b) => b.volumeScore - a.volumeScore).slice(0, 6);
      const highConvictionTrends = [...scored].filter((a) => a.priceChange24h > 0 && a.priceChange7d > 3 && a.trendScore > 58).sort((a, b) => b.trendScore - a.trendScore).slice(0, 6);
      const bullishCount = scored.filter((a) => a.trendScore > 55).length;
      const bearishCount = scored.filter((a) => a.trendScore < 45).length;
      scan = {
        allAssets: scored,
        topOpportunities, momentumLeaders, volumeBreakouts, highConvictionTrends,
        summary: {
          bullishCount, bearishCount, neutralCount: scored.length - bullishCount - bearishCount,
          avgOpportunityScore: Math.round(scored.reduce((s, a) => s + a.opportunityScore, 0) / scored.length),
          dominantTrend: bullishCount > bearishCount ? "bullish" : bearishCount > bullishCount ? "bearish" : "neutral",
          totalScanned: scored.length,
          topGainer: [...scored].sort((a, b) => b.priceChange24h - a.priceChange24h)[0]?.name ?? "",
          topLoser: [...scored].sort((a, b) => a.priceChange24h - b.priceChange24h)[0]?.name ?? "",
        },
        scannedAt: new Date().toISOString(),
      };
      scanCache = { data: scan, expiresAt: Date.now() + SCAN_TTL_MS };
    } catch (fetchErr) {
      req.log.error({ fetchErr }, "Failed to fetch scan data for query");
    }
  }

  if (!scan) {
    res.status(503).json({ error: "Market scan data temporarily unavailable" });
    return;
  }

  try {
    const { mode, assets: mentionedAssets } = detectMode(question);
    const intelligenceContext = buildIntelligenceContext(scan, mode, mentionedAssets);

    const userPrompt = `${intelligenceContext}\n\n=== USER QUESTION ===\n${question.trim()}`;

    const gemini = getGeminiClient();
    // Try from best to most available; lite models are less likely to hit demand limits
    const ATTEMPTS: { model: string; delay: number }[] = [
      { model: "gemini-2.5-flash", delay: 0 },
      { model: "gemini-2.5-flash-lite", delay: 800 },
      { model: "gemini-2.0-flash-lite", delay: 0 },
      { model: "gemini-flash-lite-latest", delay: 0 },
    ];
    let response: any = null;
    let lastErr: unknown;
    for (const { model, delay } of ATTEMPTS) {
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      try {
        response = await gemini.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          config: {
            systemInstruction: QUERY_SYSTEM_PROMPT,
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
          },
        });
        req.log.info({ model }, "Gemini query succeeded");
        break;
      } catch (err: any) {
        lastErr = err;
        const isRetryable = err?.status === 503 || err?.status === 429 ||
          err?.message?.includes("503") || err?.message?.includes("high demand") || err?.message?.includes("UNAVAILABLE");
        req.log.warn({ model, status: err?.status }, "Gemini attempt failed, retrying");
        if (!isRetryable) throw err;
      }
    }
    if (!response) throw lastErr;

    const rawText = response.text ?? "{}";
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = {};
    }

    // Attach the relevant scored assets for display — resolve against the full top-200 list,
    // preserving the order the user mentioned them (e.g. BTC first, ETH second)
    const fullList: ScoredAsset[] = scan.allAssets ?? [];
    let assetsForResponse: ScoredAsset[] = [];
    if (mode === "comparison" || mode === "single_asset") {
      for (const m of mentionedAssets) {
        const asset = findAssetInList(fullList, m);
        if (asset && !assetsForResponse.some((a) => a.id === asset.id)) {
          assetsForResponse.push(asset);
        }
      }
    }
    if (assetsForResponse.length === 0) {
      assetsForResponse = scan.topOpportunities?.slice(0, 4) ?? [];
    }

    const responseBody = {
      question: question.trim(),
      mode: parsed.mode ?? mode,
      conclusion: parsed.conclusion ?? "Analysis unavailable.",
      reasoning: parsed.reasoning ?? "",
      assets: assetsForResponse,
      signals: parsed.signals ?? [],
      risks: parsed.risks ?? [],
      confidenceScore: parsed.confidenceScore ?? 0,
      opportunityScore: parsed.opportunityScore ?? null,
      trendScore: parsed.trendScore ?? null,
      riskScore: parsed.riskScore ?? null,
      marketContext: parsed.marketContext ?? null,
      dataContext: parsed.dataContext ?? "Trendra market scan",
    };
    setCachedQuery(cacheKey, responseBody);
    res.json(responseBody);
  } catch (err) {
    req.log.error({ err }, "Intelligence query error");
    res.status(503).json({ error: "Intelligence engine temporarily unavailable" });
  }
});

// Market scan must be registered BEFORE /:assetId to avoid capture
router.get("/intelligence/market-scan", async (req, res) => {
  // Return cached result if still fresh
  if (scanCache && Date.now() < scanCache.expiresAt) {
    // Strip the internal full asset list from the client payload
    const { allAssets: _cachedAll, ...cachedPublic } = scanCache.data as any;
    res.json(cachedPublic);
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
      // Full top-200 list kept ONLY in the server-side cache so the query path
      // can resolve any asset (e.g. BTC/ETH). Stripped from the client response below.
      allAssets: scored,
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

    // Store full object (with allAssets) in shared server-side cache
    scanCache = { data: result, expiresAt: Date.now() + SCAN_TTL_MS };
    // Strip allAssets from the client payload to keep it lean
    const { allAssets, ...publicResult } = result;
    res.json(publicResult);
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
