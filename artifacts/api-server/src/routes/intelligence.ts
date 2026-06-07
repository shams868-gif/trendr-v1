import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import { cgFetch, CoinGeckoError } from "../lib/coingecko";
import { getScanCache, setScanCache, findScanAsset } from "../lib/scanCache";

const router = Router();

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

type LateEntryRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "EXTREME";

interface ScoredAsset {
  id: string;
  name: string;
  symbol: string;
  image: string | null;
  currentPrice: number;
  priceChange1h: number;
  priceChange24h: number;
  priceChange7d: number;
  priceChange30d: number;
  athChangePercentage: number;
  marketCap: number;
  volume24h: number;
  // Headline early-opportunity scores
  opportunityScore: number;
  earlyDiscoveryScore: number;
  lateEntryRisk: number;
  lateEntryRiskLevel: LateEntryRiskLevel;
  convictionScore: number;
  // Structural sub-signals (inputs, still surfaced for transparency)
  trendScore: number;
  momentumScore: number;
  volumeScore: number;
  riskScore: number;
}

const pos = (x: number) => Math.max(0, x);

// Stablecoins (and other dollar-pegged assets) are the opposite of an "early
// opportunity": their whole design is to NOT move. They otherwise score high on
// the calm-price/volume heuristics, so we exclude them from the scan universe.
// We use a known-symbol set plus a structural fallback (price pinned near $1
// with negligible weekly/monthly drift) to catch pegged assets not in the list.
const STABLE_SYMBOLS = new Set([
  "usdt", "usdc", "dai", "fdusd", "tusd", "usdd", "usde", "pyusd", "busd",
  "gusd", "lusd", "usdp", "frax", "usds", "usd0", "usdb", "eurc", "eurt",
  "crvusd", "susd", "usdx", "buidl", "usdy", "usdf", "rlusd", "usdg",
]);
function isStablecoin(c: any): boolean {
  const symbol = String(c.symbol ?? "").toLowerCase();
  if (STABLE_SYMBOLS.has(symbol)) return true;
  const price: number = c.current_price ?? 0;
  const c7d = Math.abs(c.price_change_percentage_7d_in_currency ?? 0);
  const c30d = Math.abs(c.price_change_percentage_30d_in_currency ?? 0);
  // Pinned within 2% of $1 with <1.5% weekly and <2.5% monthly drift = a peg.
  return Math.abs(price - 1) <= 0.02 && c7d < 1.5 && c30d < 2.5;
}

// Reserved narrative / social / on-chain inputs. The single CoinGecko markets
// call does NOT expose real narrative, social, or on-chain data, so these stay
// null and are skipped by composeScore (zero weight contribution). When a real
// source is wired in, raise the weights below — today's score math is unchanged
// while these are null/zero-weighted.
interface NarrativeSignals {
  narrativeStrength: number | null;
  socialGrowth: number | null;
  sectorMomentum: number | null;
  ecosystemActivity: number | null;
}

function getNarrativeSignals(_c: any): NarrativeSignals {
  return {
    narrativeStrength: null,
    socialGrowth: null,
    sectorMomentum: null,
    ecosystemActivity: null,
  };
}

// Weighted average that skips null/NaN inputs and zero-weight inputs, then
// normalizes by the total ACTIVE weight. Adding a reserved (null) input with
// weight 0 has no effect on the result.
type ScoreInput = { value: number | null; weight: number };
function composeScore(inputs: ScoreInput[]): number {
  let sum = 0;
  let wsum = 0;
  for (const { value, weight } of inputs) {
    if (value === null || Number.isNaN(value) || weight <= 0) continue;
    sum += clamp(value, 0, 100) * weight;
    wsum += weight;
  }
  if (wsum === 0) return 0;
  return Math.round(clamp(sum / wsum, 0, 100));
}

function lateEntryRiskLevelFor(score: number): LateEntryRiskLevel {
  if (score >= 75) return "EXTREME";
  if (score >= 50) return "HIGH";
  if (score >= 25) return "MEDIUM";
  return "LOW";
}

function scoreAsset(c: any): ScoredAsset {
  const change1h: number = c.price_change_percentage_1h_in_currency ?? 0;
  const change24h: number =
    c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h ?? 0;
  const change7d: number = c.price_change_percentage_7d_in_currency ?? 0;
  const change30d: number = c.price_change_percentage_30d_in_currency ?? 0;
  const volume: number = c.total_volume ?? 0;
  const marketCap: number = c.market_cap ?? 1;
  // CoinGecko reports ath_change_percentage as <= 0 (% below all-time high).
  const athChangePct: number = c.ath_change_percentage ?? 0;
  const turnoverRate = marketCap > 0 ? volume / marketCap : 0;

  // ── Structural sub-signals (legacy, kept as inputs + transparency) ──
  const trendScore = Math.round(clamp(50 + change24h * 1.8 + change7d * 0.7, 0, 100));
  const avg7dDaily = change7d / 7;
  const acceleration = change24h - avg7dDaily;
  const momentumScore = Math.round(clamp(50 + acceleration * 6, 0, 100));
  const volumeScore = Math.round(clamp((turnoverRate / 0.15) * 100, 0, 100));
  const absVol = Math.abs(change24h) * 2.5 + Math.abs(change7d) * 0.4;
  const capRisk =
    marketCap > 100_000_000_000 ? 5 :
    marketCap > 20_000_000_000 ? 15 :
    marketCap > 5_000_000_000 ? 28 :
    marketCap > 1_000_000_000 ? 42 :
    marketCap > 200_000_000 ? 58 : 75;
  const riskScore = Math.round(clamp(absVol * 0.55 + capRisk * 0.45, 0, 100));

  // ── Derived structural measures for EARLY detection ──
  // How extended/pumped the price already is — only positive runs count.
  const extension = clamp(pos(change24h) * 2.5 + pos(change7d) * 1.2 + pos(change30d) * 0.5, 0, 100);
  // Calm price = price has NOT already run (good for getting in early).
  const calmPrice = clamp(100 - extension, 0, 100);
  // Proximity to ATH (near 0% below ATH = near the top = late).
  const proximityToAth = clamp(100 + athChangePct, 0, 100);
  // Healthy upside room sits in a BAND below the all-time high, not at the
  // extremes. Pinned near the ATH = late (little headroom). But a coin sitting
  // -90%+ below its ATH already pumped AND crashed — it is a dead/distressed
  // chart, not an "early" one. So reward a sweet spot (~peak% below ATH) and
  // taper sharply toward both extremes. athChangePct is <= 0.
  const belowAth = clamp(-athChangePct, 0, 100); // 0 = at ATH, 100 = down 100%
  const ROOM_PEAK = 55;
  const room =
    belowAth <= ROOM_PEAK
      ? clamp((belowAth / ROOM_PEAK) * 100, 0, 100)
      : clamp(100 - ((belowAth - ROOM_PEAK) / (100 - ROOM_PEAK)) * 130, 0, 100);
  // Quiet upward drift: mid-term positive but not parabolic on the day.
  const buildingStrength = clamp(50 + change7d * 1.2 + change30d * 0.4 - pos(change24h) * 1.8, 0, 100);
  // Blow-off acceleration: 24h massively outrunning the weekly baseline.
  const overextension = clamp(pos(change24h - avg7dDaily) * 5, 0, 100);
  // Volatility / chop.
  const volatility = clamp(Math.abs(change24h) * 2.5 + Math.abs(change7d) * 0.6, 0, 100);
  const stability = clamp(100 - volatility, 0, 100);
  // Multi-horizon directional agreement (consistency of structure).
  const horizons = [change1h, change24h, change7d, change30d];
  const positives = horizons.filter((h) => h > 0).length;
  const negatives = horizons.filter((h) => h < 0).length;
  const alignment = clamp((Math.max(positives, negatives) / horizons.length) * 100, 0, 100);
  // Liquidity proxy from market-cap tier.
  const liquidity = clamp(100 - capRisk, 0, 100);

  const narrative = getNarrativeSignals(c);

  // ── Early Discovery Score ──
  // High when activity/volume is present, price is still calm (not pumped),
  // there is room below ATH, and there's quiet upward drift. Reserved narrative
  // and social inputs fold in later without changing today's math.
  const earlyDiscoveryScore = composeScore([
    { value: volumeScore, weight: 0.30 },
    { value: calmPrice, weight: 0.32 },
    { value: room, weight: 0.23 },
    { value: buildingStrength, weight: 0.15 },
    { value: narrative.narrativeStrength, weight: 0 },
    { value: narrative.socialGrowth, weight: 0 },
    { value: narrative.ecosystemActivity, weight: 0 },
  ]);

  // ── Late Entry Risk ──
  // High when price has already pumped, sits near ATH, is blowing off, or choppy.
  const lateEntryRisk = composeScore([
    { value: extension, weight: 0.40 },
    { value: proximityToAth, weight: 0.30 },
    { value: overextension, weight: 0.18 },
    { value: volatility, weight: 0.12 },
  ]);

  // ── Conviction Score ──
  // High when horizons agree, volume structure is healthy, conditions are
  // stable, and the asset is liquid.
  const convictionScore = composeScore([
    { value: alignment, weight: 0.34 },
    { value: volumeScore, weight: 0.22 },
    { value: stability, weight: 0.20 },
    { value: liquidity, weight: 0.24 },
    { value: narrative.sectorMomentum, weight: 0 },
    { value: narrative.ecosystemActivity, weight: 0 },
  ]);

  // ── Opportunity Score (redesigned) ──
  // Rewards EARLY setups with conviction; penalizes late entries and pumps.
  const opportunityScore = composeScore([
    { value: earlyDiscoveryScore, weight: 0.34 },
    { value: convictionScore, weight: 0.26 },
    { value: volumeScore, weight: 0.12 },
    { value: 100 - lateEntryRisk, weight: 0.18 },
    { value: 100 - riskScore, weight: 0.10 },
    { value: narrative.narrativeStrength, weight: 0 },
    { value: narrative.sectorMomentum, weight: 0 },
  ]);

  return {
    id: c.id,
    name: c.name,
    symbol: c.symbol,
    image: c.image || null,
    currentPrice: c.current_price ?? 0,
    priceChange1h: change1h,
    priceChange24h: change24h,
    priceChange7d: change7d,
    priceChange30d: change30d,
    athChangePercentage: athChangePct,
    marketCap,
    volume24h: volume,
    opportunityScore,
    earlyDiscoveryScore,
    lateEntryRisk,
    lateEntryRiskLevel: lateEntryRiskLevelFor(lateEntryRisk),
    convictionScore,
    trendScore,
    momentumScore,
    volumeScore,
    riskScore,
  };
}

// ─── Build the full scan object from a scored list ───────────────────────────
// Single source of truth shared by the market-scan endpoint and the query path
// so the section shape can never drift between the two producers.
function buildScan(scored: ScoredAsset[]) {
  // Section 1: Early Opportunities — strongest setups that have NOT yet pumped.
  // Guard against "calm because it's falling": exclude assets in a clear recent
  // downtrend so a bleeding chart can't masquerade as an early entry.
  const earlyOpportunities = [...scored]
    .filter(
      (a) =>
        a.lateEntryRisk < 60 &&
        a.earlyDiscoveryScore >= 45 &&
        a.priceChange7d > -10 &&
        a.priceChange30d > -25
    )
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .slice(0, 8);

  // Section 2: Accumulation Candidates — turnover building while price stays calm.
  // "Calm" must mean low movement in BOTH directions (abs), not just capped
  // upside, and the asset must not be in a deep monthly decline (falling knife).
  const accumulationCandidates = [...scored]
    .filter(
      (a) =>
        a.volumeScore > 45 &&
        Math.abs(a.priceChange7d) < 8 &&
        Math.abs(a.priceChange24h) < 6 &&
        a.priceChange30d > -20
    )
    .sort((a, b) => b.earlyDiscoveryScore - a.earlyDiscoveryScore)
    .slice(0, 8);

  // Section 3: Narrative Builders — steady multi-horizon strength below breakout.
  const narrativeBuilders = [...scored]
    .filter((a) => a.priceChange30d > 0 && a.priceChange7d > 0 && a.lateEntryRisk < 55 && a.convictionScore > 50)
    .sort((a, b) => b.convictionScore - a.convictionScore)
    .slice(0, 8);

  // Section 4: High Conviction Setups — strongest aligned, stable, liquid setups
  // where Late Entry Risk is still contained (matches the UI promise — these
  // are early setups with conviction, not already-extended high-conviction runs).
  const highConvictionSetups = [...scored]
    .filter((a) => a.convictionScore > 55 && a.lateEntryRisk < 50)
    .sort((a, b) => b.convictionScore - a.convictionScore)
    .slice(0, 8);

  const bullishCount = scored.filter((a) => a.trendScore > 55).length;
  const bearishCount = scored.filter((a) => a.trendScore < 45).length;
  const neutralCount = scored.length - bullishCount - bearishCount;
  const avgOpportunityScore =
    scored.length > 0 ? Math.round(scored.reduce((s, a) => s + a.opportunityScore, 0) / scored.length) : 0;
  const avgEarlyDiscoveryScore =
    scored.length > 0 ? Math.round(scored.reduce((s, a) => s + a.earlyDiscoveryScore, 0) / scored.length) : 0;
  const dominantTrend =
    bullishCount > bearishCount ? "bullish" : bearishCount > bullishCount ? "bearish" : "neutral";
  const topGainer = [...scored].sort((a, b) => b.priceChange24h - a.priceChange24h)[0]?.name ?? "";
  const topLoser = [...scored].sort((a, b) => a.priceChange24h - b.priceChange24h)[0]?.name ?? "";

  return {
    // Full top-200 list kept ONLY in the server-side cache so the query path can
    // resolve any asset (e.g. BTC/ETH). Stripped from every client response.
    allAssets: scored,
    earlyOpportunities,
    accumulationCandidates,
    narrativeBuilders,
    highConvictionSetups,
    summary: {
      bullishCount,
      bearishCount,
      neutralCount,
      avgOpportunityScore,
      avgEarlyDiscoveryScore,
      dominantTrend,
      totalScanned: scored.length,
      topGainer,
      topLoser,
    },
    scannedAt: new Date().toISOString(),
  };
}

// Fetch the top 200 assets from CoinGecko and produce a full scan object.
async function runMarketScan() {
  const pct = "1h,24h,7d,30d";
  const page1 = await cgFetch(
    `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=${pct}`,
    { ttlMs: SCAN_TTL_MS }
  );
  // Stagger the two requests slightly to stay under rate limits.
  await new Promise((r) => setTimeout(r, 300));
  const page2 = await cgFetch(
    `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=2&sparkline=false&price_change_percentage=${pct}`,
    { ttlMs: SCAN_TTL_MS }
  );
  const scored = [...(page1 || []), ...(page2 || [])]
    .filter((c) => !isStablecoin(c))
    .map(scoreAsset);
  return buildScan(scored);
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

// Server-side scan cache lives in the shared scanCache module so the asset
// routes can fall back to it when CoinGecko rate-limits a per-asset call.
const SCAN_TTL_MS = 5 * 60 * 1000; // 5 minutes

// Ensure the shared scan cache is populated and fresh, running a scan if needed.
// Used both by this module and (via export) by the asset-detail fallback so any
// asset visible in Radar can always be resolved.
export async function ensureScan(): Promise<unknown | null> {
  const current = getScanCache();
  const missingFullList = !(current?.data as any)?.allAssets?.length;
  if (!current || Date.now() >= current.expiresAt || missingFullList) {
    const data = await runMarketScan();
    setScanCache({ data, expiresAt: Date.now() + SCAN_TTL_MS });
    return data;
  }
  return current.data;
}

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

function assetLine(a: ScoredAsset): string {
  const room = Math.abs(Math.min(a.athChangePercentage ?? 0, 0)).toFixed(0);
  return `${a.name} (${a.symbol?.toUpperCase()}) — Opp:${a.opportunityScore} EarlyDiscovery:${a.earlyDiscoveryScore} Conviction:${a.convictionScore} LateEntryRisk:${a.lateEntryRisk}(${a.lateEntryRiskLevel}) | ${room}% below ATH | 1h:${a.priceChange1h?.toFixed(1)}% 24h:${a.priceChange24h?.toFixed(1)}% 7d:${a.priceChange7d?.toFixed(1)}% 30d:${a.priceChange30d?.toFixed(1)}%`;
}

function buildIntelligenceContext(scan: any, mode: QueryMode, mentionedAssets: string[]): string {
  const fullList: ScoredAsset[] = scan.allAssets ?? [];

  let context = `=== TRENDRA EARLY OPPORTUNITY DETECTION ENGINE ===\n`;
  context += `Mission: surface opportunities BEFORE the move. The engine rewards setups still building (volume/turnover rising while price is calm, room below ATH, multi-horizon alignment) and PENALIZES assets that already pumped (those carry HIGH/EXTREME Late Entry Risk). Never call an already-extended, near-ATH asset a fresh opportunity.\n\n`;
  context += `Scan Time: ${scan.scannedAt}\n`;
  context += `Market Bias: ${scan.summary?.dominantTrend?.toUpperCase()} (${scan.summary?.bullishCount} bullish / ${scan.summary?.neutralCount} neutral / ${scan.summary?.bearishCount} bearish out of ${scan.summary?.totalScanned} assets)\n`;
  context += `Average Opportunity Score: ${scan.summary?.avgOpportunityScore}/100 | Average Early Discovery: ${scan.summary?.avgEarlyDiscoveryScore}/100\n`;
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
        const room = Math.abs(Math.min(a.athChangePercentage ?? 0, 0)).toFixed(0);
        context += `\n${a.name} (${a.symbol?.toUpperCase()})\n`;
        context += `  Price: $${a.currentPrice} | 1h: ${a.priceChange1h?.toFixed(2)}% | 24h: ${a.priceChange24h?.toFixed(2)}% | 7d: ${a.priceChange7d?.toFixed(2)}% | 30d: ${a.priceChange30d?.toFixed(2)}%\n`;
        context += `  Distance below ATH: ${room}% (room to run before retesting prior highs)\n`;
        context += `  Market Cap: $${(a.marketCap / 1e9)?.toFixed(2)}B | Volume 24h: $${(a.volume24h / 1e6)?.toFixed(1)}M\n`;
        context += `  Opportunity Score: ${a.opportunityScore}/100 (overall early-opportunity attractiveness)\n`;
        context += `  Early Discovery Score: ${a.earlyDiscoveryScore}/100 (is it still early / pre-pump?)\n`;
        context += `  Conviction Score: ${a.convictionScore}/100 (how aligned & stable is the setup?)\n`;
        context += `  Late Entry Risk: ${a.lateEntryRisk}/100 — ${a.lateEntryRiskLevel} (higher = more likely you are LATE)\n`;
        context += `  Sub-signals — Trend:${a.trendScore} Momentum:${a.momentumScore} Volume:${a.volumeScore} Risk:${a.riskScore}\n`;
      });
      context += `\n`;
    }
    if (notFound.length > 0) {
      context += `NOTE: The requested asset(s) [${notFound.join(", ")}] were not found in the current top-200 scan. Scores are unavailable for these.\n`;
    }
  }

  context += `\n=== EARLY OPPORTUNITIES (best setups NOT yet pumped, ranked by Opportunity Score) ===\n`;
  scan.earlyOpportunities?.slice(0, 8).forEach((a: ScoredAsset, i: number) => {
    context += `${i + 1}. ${assetLine(a)}\n`;
  });

  context += `\n=== ACCUMULATION CANDIDATES (volume building while price stays calm) ===\n`;
  scan.accumulationCandidates?.slice(0, 6).forEach((a: ScoredAsset, i: number) => {
    context += `${i + 1}. ${assetLine(a)}\n`;
  });

  context += `\n=== NARRATIVE BUILDERS (steady multi-horizon strength below breakout) ===\n`;
  scan.narrativeBuilders?.slice(0, 6).forEach((a: ScoredAsset, i: number) => {
    context += `${i + 1}. ${assetLine(a)}\n`;
  });

  context += `\n=== HIGH CONVICTION SETUPS (most aligned, stable, liquid) ===\n`;
  scan.highConvictionSetups?.slice(0, 6).forEach((a: ScoredAsset, i: number) => {
    context += `${i + 1}. ${assetLine(a)}\n`;
  });

  return context;
}

const QUERY_SYSTEM_PROMPT = `You are the Trendra Early Opportunity Detection Engine — a proprietary analyst that finds opportunities BEFORE the move, not after.

CORE PHILOSOPHY:
- Reward setups that are still EARLY: volume/turnover building while price is calm, room below all-time high, steady multi-horizon alignment, accumulation behavior.
- PENALIZE chasing: an asset that has already pumped, sits near its ATH, or shows a blow-off carries HIGH or EXTREME Late Entry Risk. Never present such an asset as a fresh opportunity — say it looks LATE.
- A high 24h gain is NOT automatically good. If price already ran, that is a reason for caution, not excitement.

RULES:
1. ONLY analyze using the Trendra intelligence data provided. Never use outside knowledge for specific scores or prices.
2. Every claim must cite specific Trendra scores (Opportunity, Early Discovery, Conviction, Late Entry Risk).
3. If data for a requested asset is not available, state: "Insufficient Trendra intelligence data available for [asset]."
4. No generic crypto advice. Be direct and analytical — like a hedge fund analyst, not a chatbot.

SCORE REFERENCE:
- Opportunity Score (0-100): Overall early-opportunity attractiveness. 70+ = strong, 50-69 = moderate, <50 = weak.
- Early Discovery Score (0-100): How EARLY the setup is (pre-pump). 65+ = clearly early, <40 = likely already moved.
- Conviction Score (0-100): How aligned, stable, and liquid the setup is. 65+ = high conviction.
- Late Entry Risk (0-100, with level LOW/MEDIUM/HIGH/EXTREME): Higher = more likely you are LATE. HIGH/EXTREME means the move probably already happened.

For each opportunity you highlight, explain: (a) why it was selected, (b) why it is still EARLY (or warn if it is not), (c) the supporting signals, (d) the key risks, and (e) what would INVALIDATE the thesis.

OUTPUT FORMAT (respond ONLY with valid JSON, no markdown):
{
  "mode": "discovery|single_asset|comparison",
  "conclusion": "2-3 sentence direct conclusion — why selected (or why to avoid as late)",
  "reasoning": "3-5 sentence explanation citing specific scores and signals",
  "whyEarly": "1-2 sentences on why this is still early — or an explicit warning that it is already late",
  "invalidation": "1-2 sentences: the specific conditions that would invalidate this thesis",
  "signals": [
    {"label": "signal name", "description": "supporting signal grounded in the data", "weight": "high|medium|low"}
  ],
  "risks": [
    {"label": "risk name", "description": "specific risk identified"}
  ],
  "confidenceScore": 0-100,
  "opportunityScore": null or integer (primary asset's opportunity score if applicable),
  "earlyDiscoveryScore": null or integer,
  "convictionScore": null or integer,
  "lateEntryRisk": null or integer,
  "lateEntryRiskLevel": null or "LOW|MEDIUM|HIGH|EXTREME",
  "riskScore": null or integer,
  "trendScore": null or integer,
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
  let scan = getScanCache()?.data as any;
  try {
    scan = await ensureScan();
  } catch (fetchErr) {
    req.log.error({ fetchErr }, "Failed to fetch scan data for query");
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
      assetsForResponse = scan.earlyOpportunities?.slice(0, 4) ?? [];
    }

    const responseBody = {
      question: question.trim(),
      mode: parsed.mode ?? mode,
      conclusion: parsed.conclusion ?? "Analysis unavailable.",
      reasoning: parsed.reasoning ?? "",
      whyEarly: parsed.whyEarly ?? null,
      invalidation: parsed.invalidation ?? null,
      assets: assetsForResponse,
      signals: parsed.signals ?? [],
      risks: parsed.risks ?? [],
      confidenceScore: parsed.confidenceScore ?? 0,
      opportunityScore: parsed.opportunityScore ?? null,
      earlyDiscoveryScore: parsed.earlyDiscoveryScore ?? null,
      convictionScore: parsed.convictionScore ?? null,
      lateEntryRisk: parsed.lateEntryRisk ?? null,
      lateEntryRiskLevel: parsed.lateEntryRiskLevel ?? null,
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
  // Internal opt-in: include the full scored universe (ids only). Used by the
  // radar-asset verification script to enumerate every Radar-eligible asset.
  const includeIds = req.query.includeIds === "1";

  const withIds = (scan: any) => {
    const { allAssets, ...publicResult } = scan;
    if (includeIds) {
      publicResult.allAssetIds = (allAssets ?? []).map((a: any) => a.id);
    }
    return publicResult;
  };

  // Return cached result if still fresh
  const cachedScan = getScanCache();
  if (cachedScan && Date.now() < cachedScan.expiresAt) {
    res.json(withIds(cachedScan.data));
    return;
  }

  try {
    const result = (await ensureScan()) as any;
    res.json(withIds(result));
  } catch (err) {
    req.log.error({ err }, "Market scan error");
    res.status(500).json({ error: "Failed to run market scan" });
  }
});

router.get("/intelligence/:assetId", async (req, res) => {
  const { assetId } = req.params;

  // Normalize the inputs the intelligence report needs from either a live
  // CoinGecko response or, on rate-limit/failure, the cached scan asset.
  interface IntelInput {
    name: string;
    change24h: number;
    change7d: number;
    change30d: number;
    volume: number;
    marketCap: number;
    currentPrice: number;
    ath: number;
  }

  let input: IntelInput | null = null;

  try {
    const data = await cgFetch(
      `/coins/${assetId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`
    );
    const md = data.market_data || {};
    const currentPrice: number = md.current_price?.usd ?? 0;
    input = {
      name: data.name,
      change24h: md.price_change_percentage_24h ?? 0,
      change7d: md.price_change_percentage_7d ?? 0,
      change30d: md.price_change_percentage_30d ?? 0,
      volume: md.total_volume?.usd ?? 0,
      marketCap: md.market_cap?.usd ?? 0,
      currentPrice,
      ath: md.ath?.usd ?? currentPrice,
    };
  } catch (err) {
    const status = err instanceof CoinGeckoError ? err.status : 0;
    // On a transient failure (429/5xx), fall back to the cached scan asset so an
    // asset visible in Radar still gets an intelligence report.
    if (status !== 404) {
      const a = findScanAsset(assetId);
      if (a) {
        const cp: number = a.currentPrice ?? 0;
        const athPct: number = a.athChangePercentage ?? 0;
        input = {
          name: a.name,
          change24h: a.priceChange24h ?? 0,
          change7d: a.priceChange7d ?? 0,
          change30d: a.priceChange30d ?? 0,
          volume: a.volume24h ?? 0,
          marketCap: a.marketCap ?? 0,
          currentPrice: cp,
          ath: athPct < 0 ? cp / (1 + athPct / 100) : cp,
        };
        req.log.warn({ assetId }, "Intelligence served from scan-cache fallback");
      }
    }
    if (!input) {
      req.log.error({ err }, "Intelligence error");
      const code = status === 404 ? 404 : 503;
      res.status(code).json({ error: "Failed to generate intelligence report" });
      return;
    }
  }

  {
    const { name, change24h, change7d, change30d, volume, marketCap, currentPrice, ath } = input;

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
    const executiveSummary = `${name} is showing ${trendStrength} ${trendDirection} momentum with a Trend Score of ${trendScore}/100. Risk level is ${riskLevel} (${riskScore}/100). ${signals[0]?.message ?? ""}`;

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
  }
});

export default router;
