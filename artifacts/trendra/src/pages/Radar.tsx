import { useState } from "react";
import { Layout } from "@/components/layout/Layout";
import { useGetMarketScan } from "@workspace/api-client-react";
import type { ScoredAsset } from "@workspace/api-client-react";
import { Link } from "wouter";
import {
  Radar,
  Target,
  Zap,
  BarChart2,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  ChevronRight,
  ArrowUpRight,
  Shield,
  Activity,
  Crosshair,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMarketScanQueryKey } from "@workspace/api-client-react";
import { format } from "date-fns";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(price: number) {
  if (price === 0) return "$0";
  if (price >= 1) return `$${price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  return `$${price.toPrecision(4)}`;
}

function fmtVol(vol: number) {
  if (vol >= 1_000_000_000) return `$${(vol / 1_000_000_000).toFixed(1)}B`;
  if (vol >= 1_000_000) return `$${(vol / 1_000_000).toFixed(1)}M`;
  return `$${vol.toLocaleString()}`;
}

function fmtMcap(mc: number) {
  if (mc >= 1_000_000_000) return `$${(mc / 1_000_000_000).toFixed(2)}B`;
  if (mc >= 1_000_000) return `$${(mc / 1_000_000).toFixed(0)}M`;
  return `$${mc.toLocaleString()}`;
}

type Section = "early" | "accumulation" | "narrative" | "conviction";

// % below all-time high (room to run). athChangePercentage is <= 0.
function roomToAth(athChangePercentage: number) {
  return Math.abs(Math.min(athChangePercentage ?? 0, 0));
}

// ─── Score ring ───────────────────────────────────────────────────────────────
function ScoreRing({ score, size = 52 }: { score: number; size?: number }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const fill = (score / 100) * circ;
  const color =
    score >= 70 ? "#00ffcc" : score >= 50 ? "#f59e0b" : score >= 30 ? "#60a5fa" : "#ef4444";

  return (
    <svg width={size} height={size} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={4} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={`${fill} ${circ - fill}`}
        style={{ filter: `drop-shadow(0 0 4px ${color}80)` }}
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="middle"
        textAnchor="middle"
        fontSize={size < 44 ? 10 : 13}
        fontWeight="900"
        fontFamily="monospace"
        fill={color}
        style={{ transform: `rotate(90deg)`, transformOrigin: "center" }}
      >
        {score}
      </text>
    </svg>
  );
}

// ─── Mini score bar ────────────────────────────────────────────────────────────
function MiniBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="font-mono text-[8px] text-muted-foreground uppercase w-14 shrink-0 tracking-wider">
        {label}
      </span>
      <div className="flex-1 h-[3px] bg-white/5 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="font-mono text-[9px] text-muted-foreground w-5 text-right">{value}</span>
    </div>
  );
}

// ─── Signal badge ─────────────────────────────────────────────────────────────
function SignalBadge({ label, variant }: { label: string; variant: "bullish" | "breakout" | "volume" | "trend" | "risk" }) {
  const styles = {
    bullish: "border-primary/40 text-primary bg-primary/10",
    breakout: "border-accent/40 text-accent bg-accent/10",
    volume: "border-blue-400/40 text-blue-400 bg-blue-400/10",
    trend: "border-emerald-400/40 text-emerald-400 bg-emerald-400/10",
    risk: "border-destructive/40 text-destructive bg-destructive/10",
  };
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-[8px] uppercase tracking-widest border rounded px-1.5 py-0.5 ${styles[variant]}`}>
      {label}
    </span>
  );
}

// ─── Late Entry Risk badge ────────────────────────────────────────────────────
const LATE_RISK_STYLES: Record<string, string> = {
  LOW: "border-emerald-400/40 text-emerald-400 bg-emerald-400/10",
  MEDIUM: "border-amber-400/40 text-amber-400 bg-amber-400/10",
  HIGH: "border-orange-500/40 text-orange-400 bg-orange-500/10",
  EXTREME: "border-destructive/50 text-destructive bg-destructive/10",
};

function LateRiskBadge({ level, score }: { level: string; score: number }) {
  const style = LATE_RISK_STYLES[level] ?? LATE_RISK_STYLES.MEDIUM;
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-[8px] uppercase tracking-widest border rounded px-1.5 py-0.5 ${style}`}>
      Late {level} · {score}
    </span>
  );
}

// ─── Opportunity Card (full-detail) ───────────────────────────────────────────
function OpportunityCard({ asset, rank }: { asset: ScoredAsset; rank: number }) {
  const isPositive = asset.priceChange24h >= 0;
  const turnover = asset.marketCap > 0 ? (asset.volume24h / asset.marketCap) * 100 : 0;

  const room = roomToAth(asset.athChangePercentage);
  const isLate = asset.lateEntryRiskLevel === "HIGH" || asset.lateEntryRiskLevel === "EXTREME";

  const signals: { label: string; variant: "bullish" | "breakout" | "volume" | "trend" | "risk" }[] = [];
  if (asset.earlyDiscoveryScore >= 65) signals.push({ label: "Still Early", variant: "bullish" });
  if (asset.convictionScore >= 65) signals.push({ label: "High Conviction", variant: "trend" });
  if (asset.volumeScore > 55 && asset.priceChange24h < 5) signals.push({ label: "Accumulating", variant: "volume" });
  if (room > 60) signals.push({ label: "Room to ATH", variant: "breakout" });
  if (isLate) signals.push({ label: "Already Moved", variant: "risk" });

  return (
    <Link
      href={`/asset/${asset.id}`}
      className="group block bg-card border border-white/5 rounded-lg p-4 hover:border-primary/40 hover:bg-primary/[0.03] transition-all relative overflow-hidden"
    >
      {/* Rank glow strip */}
      <div className="absolute left-0 top-0 h-full w-[2px] bg-gradient-to-b from-transparent via-primary/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

      {/* Top row */}
      <div className="flex items-start gap-3 mb-4">
        <div className="relative shrink-0">
          <span className="absolute -top-1 -left-1 font-mono text-[8px] text-muted-foreground/60 font-bold z-10">
            #{rank}
          </span>
          {asset.image ? (
            <img src={asset.image} alt={asset.name} className="w-10 h-10 rounded-full border border-white/10 mt-1" />
          ) : (
            <div className="w-10 h-10 rounded-full bg-black/60 border border-white/10 flex items-center justify-center font-mono text-xs mt-1">
              {asset.symbol.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-bold text-sm truncate group-hover:text-primary transition-colors leading-tight">
                {asset.name}
              </div>
              <div className="font-mono text-[10px] text-muted-foreground uppercase">
                {asset.symbol}
              </div>
            </div>
            <ScoreRing score={asset.opportunityScore} size={48} />
          </div>
        </div>
      </div>

      {/* Price row */}
      <div className="flex items-center justify-between mb-3 pb-3 border-b border-white/5">
        <span className="font-mono text-sm font-bold">{fmt(asset.currentPrice)}</span>
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-0.5 font-mono text-xs font-bold ${isPositive ? "text-primary" : "text-destructive"}`}>
            {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {isPositive ? "+" : ""}{asset.priceChange24h.toFixed(2)}%
          </div>
          <div className={`font-mono text-[10px] ${asset.priceChange7d >= 0 ? "text-muted-foreground" : "text-destructive/70"}`}>
            7d {asset.priceChange7d >= 0 ? "+" : ""}{asset.priceChange7d.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Score bars — early-opportunity signals */}
      <div className="space-y-1.5 mb-3">
        <MiniBar label="Early Disc" value={asset.earlyDiscoveryScore} color="bg-primary" />
        <MiniBar label="Conviction" value={asset.convictionScore} color="bg-emerald-400" />
        <MiniBar label="Volume" value={asset.volumeScore} color="bg-blue-400" />
        <MiniBar
          label="Late Risk"
          value={asset.lateEntryRisk}
          color={asset.lateEntryRisk > 60 ? "bg-destructive" : asset.lateEntryRisk > 35 ? "bg-amber-400" : "bg-emerald-400"}
        />
      </div>

      {/* Market stats */}
      <div className="flex gap-3 text-[9px] font-mono text-muted-foreground mb-3">
        <span>MCap {fmtMcap(asset.marketCap)}</span>
        <span className="text-white/10">·</span>
        <span>T/O {turnover.toFixed(1)}%</span>
        <span className="text-white/10">·</span>
        <span>{room.toFixed(0)}% below ATH</span>
      </div>

      {/* Signal badges + late entry risk */}
      <div className="flex flex-wrap gap-1">
        <LateRiskBadge level={asset.lateEntryRiskLevel} score={asset.lateEntryRisk} />
        {signals.slice(0, 2).map((s) => (
          <SignalBadge key={s.label} label={s.label} variant={s.variant} />
        ))}
      </div>

      <ChevronRight className="absolute bottom-4 right-4 w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:text-primary transition-all" />
    </Link>
  );
}

// ─── Expanded list row ─────────────────────────────────────────────────────────
function ExpandedRow({
  asset,
  rank,
  highlightScore,
  highlightLabel,
  highlightColor,
}: {
  asset: ScoredAsset;
  rank: number;
  highlightScore: number;
  highlightLabel: string;
  highlightColor: string;
}) {
  const isPositive = asset.priceChange24h >= 0;
  const turnover = asset.marketCap > 0 ? (asset.volume24h / asset.marketCap) * 100 : 0;

  return (
    <Link
      href={`/asset/${asset.id}`}
      className="group flex items-center gap-4 px-5 py-4 hover:bg-primary/[0.04] transition-colors border-b border-white/[0.04] last:border-0"
    >
      {/* Rank */}
      <span className="font-mono text-[10px] text-muted-foreground w-4 shrink-0 text-center">{rank}</span>

      {/* Icon */}
      {asset.image ? (
        <img src={asset.image} alt={asset.name} className="w-8 h-8 rounded-full border border-white/10 shrink-0" />
      ) : (
        <div className="w-8 h-8 rounded-full bg-black/60 border border-white/10 flex items-center justify-center font-mono text-[9px] shrink-0">
          {asset.symbol.slice(0, 2).toUpperCase()}
        </div>
      )}

      {/* Name */}
      <div className="w-32 shrink-0">
        <div className="font-bold text-xs truncate group-hover:text-primary transition-colors">{asset.name}</div>
        <div className="font-mono text-[9px] text-muted-foreground uppercase">{asset.symbol}</div>
      </div>

      {/* Price */}
      <div className="w-24 shrink-0 text-right hidden sm:block">
        <div className="font-mono text-xs">{fmt(asset.currentPrice)}</div>
        <div className={`font-mono text-[9px] flex items-center justify-end gap-0.5 ${isPositive ? "text-primary" : "text-destructive"}`}>
          {isPositive ? "+" : ""}{asset.priceChange24h.toFixed(2)}%
        </div>
      </div>

      {/* Score bars — compact */}
      <div className="flex-1 hidden md:block space-y-1 min-w-0 max-w-48">
        <MiniBar label="Early Disc" value={asset.earlyDiscoveryScore} color="bg-primary" />
        <MiniBar
          label="Late Risk"
          value={asset.lateEntryRisk}
          color={asset.lateEntryRisk > 60 ? "bg-destructive" : asset.lateEntryRisk > 35 ? "bg-amber-400" : "bg-emerald-400"}
        />
      </div>

      {/* Extra context */}
      <div className="w-24 shrink-0 hidden lg:block text-right">
        <div className="font-mono text-[9px] text-muted-foreground">Below ATH</div>
        <div className="font-mono text-[10px]">{roomToAth(asset.athChangePercentage).toFixed(0)}%</div>
      </div>

      {/* Highlight score */}
      <div className="shrink-0 text-right w-20">
        <div className="font-mono text-[8px] text-muted-foreground uppercase tracking-wider">{highlightLabel}</div>
        <div className={`font-mono text-base font-black ${highlightColor}`}>{highlightScore}</div>
      </div>

      {/* Opportunity score */}
      <ScoreRing score={asset.opportunityScore} size={40} />

      <ArrowUpRight className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:text-primary transition-all shrink-0" />
    </Link>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────
function EmptySection({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
      <Crosshair className="w-8 h-8 text-muted-foreground/20" />
      <div className="font-mono text-xs text-muted-foreground uppercase tracking-widest">{label}</div>
    </div>
  );
}

// ─── Skeleton grid ────────────────────────────────────────────────────────────
function GridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {Array(count).fill(0).map((_, i) => (
        <Skeleton key={i} className="h-52 bg-white/[0.03] rounded-lg" />
      ))}
    </div>
  );
}

function ListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-px">
      {Array(count).fill(0).map((_, i) => (
        <Skeleton key={i} className="h-16 bg-white/[0.03] rounded" />
      ))}
    </div>
  );
}

// ─── Tab button ───────────────────────────────────────────────────────────────
function Tab({
  active,
  icon: Icon,
  label,
  count,
  color,
  onClick,
}: {
  active: boolean;
  icon: any;
  label: string;
  count?: number;
  color: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 font-mono text-xs uppercase tracking-widest transition-all border-b-2 whitespace-nowrap ${
        active
          ? `${color} border-current`
          : "text-muted-foreground border-transparent hover:text-foreground"
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      {label}
      {count !== undefined && (
        <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full ${active ? "bg-current/10" : "bg-white/5"}`}>
          {count}
        </span>
      )}
    </button>
  );
}

// ─── Main Radar page ──────────────────────────────────────────────────────────
export default function RadarPage() {
  const [section, setSection] = useState<Section>("early");
  const queryClient = useQueryClient();

  const {
    data: scan,
    isLoading,
    isFetching,
    dataUpdatedAt,
  } = useGetMarketScan({
    query: { staleTime: 5 * 60 * 1000 },
  });

  function handleRescan() {
    queryClient.invalidateQueries({ queryKey: getGetMarketScanQueryKey() });
  }

  const dominantTrend = scan?.summary.dominantTrend ?? "neutral";
  const trendColor =
    dominantTrend === "bullish" ? "text-primary" : dominantTrend === "bearish" ? "text-destructive" : "text-muted-foreground";

  return (
    <Layout>
      {/* ── Sticky header ── */}
      <div className="border-b border-white/5 bg-background/95 backdrop-blur-sm sticky top-0 z-20">
        {/* Title row */}
        <div className="container mx-auto px-4 max-w-7xl py-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Radar className="w-6 h-6 text-primary" />
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-primary animate-ping opacity-60" />
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-primary" />
            </div>
            <div>
              <h1 className="font-black text-lg uppercase tracking-wider leading-none">
                Trendra Radar
              </h1>
              <p className="font-mono text-[10px] text-muted-foreground tracking-widest uppercase mt-0.5">
                Early Opportunity Detection · {scan?.summary.totalScanned ?? "200"} assets scored
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Market pulse */}
            {scan && (
              <div className="hidden sm:flex items-center gap-4 font-mono text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Bias</span>
                  <span className={`font-bold uppercase ${trendColor}`}>{dominantTrend}</span>
                </div>
                <div className="w-px h-3 bg-white/10" />
                <div className="flex items-center gap-1.5">
                  <span className="text-primary">{scan.summary.bullishCount}</span>
                  <span className="text-white/20">/</span>
                  <span className="text-muted-foreground">{scan.summary.neutralCount}</span>
                  <span className="text-white/20">/</span>
                  <span className="text-destructive">{scan.summary.bearishCount}</span>
                </div>
                <div className="w-px h-3 bg-white/10" />
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Avg Opp</span>
                  <span className="font-bold text-accent">{scan.summary.avgOpportunityScore}</span>
                </div>
              </div>
            )}

            {dataUpdatedAt > 0 && (
              <span className="font-mono text-[10px] text-muted-foreground hidden md:block">
                {format(new Date(dataUpdatedAt), "HH:mm:ss")}
              </span>
            )}

            <button
              onClick={handleRescan}
              disabled={isFetching}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-primary/30 rounded font-mono text-xs text-primary hover:bg-primary/10 transition-colors disabled:opacity-40"
            >
              <RefreshCw className={`w-3 h-3 ${isFetching ? "animate-spin" : ""}`} />
              Rescan
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="container mx-auto px-4 max-w-7xl flex gap-0 overflow-x-auto">
          <Tab
            active={section === "early"}
            icon={Target}
            label="Early Opportunities"
            count={scan?.earlyOpportunities.length}
            color="text-primary"
            onClick={() => setSection("early")}
          />
          <Tab
            active={section === "accumulation"}
            icon={BarChart2}
            label="Accumulation Candidates"
            count={scan?.accumulationCandidates.length}
            color="text-blue-400"
            onClick={() => setSection("accumulation")}
          />
          <Tab
            active={section === "narrative"}
            icon={Zap}
            label="Narrative Builders"
            count={scan?.narrativeBuilders.length}
            color="text-amber-400"
            onClick={() => setSection("narrative")}
          />
          <Tab
            active={section === "conviction"}
            icon={TrendingUp}
            label="High Conviction Setups"
            count={scan?.highConvictionSetups.length}
            color="text-emerald-400"
            onClick={() => setSection("conviction")}
          />
        </div>
      </div>

      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">

          {/* ── Main content ── */}
          <div className="xl:col-span-3">

            {/* ── Early Opportunities ── */}
            {section === "early" && (
              <section>
                <div className="flex items-start gap-3 mb-6">
                  <Target className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                  <div>
                    <h2 className="font-mono text-sm font-bold uppercase tracking-widest text-primary">
                      Early Opportunities
                    </h2>
                    <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      Highest Opportunity Score — assets still early in their cycle, with room left before the move. Late-entry plays are penalized, not rewarded.
                    </p>
                  </div>
                </div>

                {isLoading || !scan ? (
                  <GridSkeleton count={8} />
                ) : scan.earlyOpportunities.length === 0 ? (
                  <EmptySection label="No early opportunities detected — check back after the next scan" />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
                    {scan.earlyOpportunities.map((asset, i) => (
                      <OpportunityCard key={asset.id} asset={asset} rank={i + 1} />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ── Accumulation Candidates ── */}
            {section === "accumulation" && (
              <section>
                <div className="flex items-start gap-3 mb-6">
                  <BarChart2 className="w-5 h-5 text-blue-400 mt-0.5 shrink-0" />
                  <div>
                    <h2 className="font-mono text-sm font-bold uppercase tracking-widest text-blue-400">
                      Accumulation Candidates
                    </h2>
                    <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      Rising volume while price stays quiet — structural footprint of accumulation before a move, not after one
                    </p>
                  </div>
                </div>

                {isLoading || !scan ? (
                  <ListSkeleton count={6} />
                ) : scan.accumulationCandidates.length === 0 ? (
                  <EmptySection label="No accumulation footprints detected — market is quiet" />
                ) : (
                  <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                    {scan.accumulationCandidates.map((asset, i) => (
                      <ExpandedRow
                        key={asset.id}
                        asset={asset}
                        rank={i + 1}
                        highlightScore={asset.earlyDiscoveryScore}
                        highlightLabel="Early Disc"
                        highlightColor="text-blue-400"
                      />
                    ))}
                  </div>
                )}

                {scan && scan.accumulationCandidates.length > 0 && (
                  <div className="mt-4 p-4 bg-blue-400/5 border border-blue-400/10 rounded-lg">
                    <p className="font-mono text-[10px] text-muted-foreground">
                      <span className="text-blue-400 font-bold">Accumulation</span> looks for elevated turnover (Vol / MCap) while 24h price stays subdued —
                      a structural proxy for quiet positioning. This is derived from price &amp; volume, not real on-chain or social flow data.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* ── Narrative Builders ── */}
            {section === "narrative" && (
              <section>
                <div className="flex items-start gap-3 mb-6">
                  <Zap className="w-5 h-5 text-amber-400 mt-0.5 shrink-0" />
                  <div>
                    <h2 className="font-mono text-sm font-bold uppercase tracking-widest text-amber-400">
                      Narrative Builders
                    </h2>
                    <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      Steady multi-day strength well below all-time highs — a story building before it becomes consensus
                    </p>
                  </div>
                </div>

                {isLoading || !scan ? (
                  <ListSkeleton count={6} />
                ) : scan.narrativeBuilders.length === 0 ? (
                  <EmptySection label="No narrative builders detected — no quiet uptrends forming" />
                ) : (
                  <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                    {scan.narrativeBuilders.map((asset, i) => (
                      <ExpandedRow
                        key={asset.id}
                        asset={asset}
                        rank={i + 1}
                        highlightScore={asset.earlyDiscoveryScore}
                        highlightLabel="Early Disc"
                        highlightColor="text-amber-400"
                      />
                    ))}
                  </div>
                )}

                {scan && scan.narrativeBuilders.length > 0 && (
                  <div className="mt-4 p-4 bg-amber-400/5 border border-amber-400/10 rounded-lg">
                    <p className="font-mono text-[10px] text-muted-foreground">
                      <span className="text-amber-400 font-bold">Narrative Builders</span> combine sustained 7d/30d strength with meaningful distance below ATH.
                      Note: this is a price-structure proxy — Trendra has no live social or news feed, so "narrative" here means an emerging price story, not measured hype.
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* ── High Conviction Setups ── */}
            {section === "conviction" && (
              <section>
                <div className="flex items-start gap-3 mb-6">
                  <TrendingUp className="w-5 h-5 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <h2 className="font-mono text-sm font-bold uppercase tracking-widest text-emerald-400">
                      High Conviction Setups
                    </h2>
                    <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      Multiple signals aligning at once — strong Early Discovery and Conviction with Late Entry Risk still contained
                    </p>
                  </div>
                </div>

                {isLoading || !scan ? (
                  <ListSkeleton count={6} />
                ) : scan.highConvictionSetups.length === 0 ? (
                  <EmptySection label="No high conviction setups — signals are not aligning right now" />
                ) : (
                  <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                    {scan.highConvictionSetups.map((asset, i) => (
                      <ExpandedRow
                        key={asset.id}
                        asset={asset}
                        rank={i + 1}
                        highlightScore={asset.convictionScore}
                        highlightLabel="Conviction"
                        highlightColor="text-emerald-400"
                      />
                    ))}
                  </div>
                )}

                {scan && scan.highConvictionSetups.length > 0 && (
                  <div className="mt-4 p-4 bg-emerald-400/5 border border-emerald-400/10 rounded-lg">
                    <p className="font-mono text-[10px] text-muted-foreground">
                      <span className="text-emerald-400 font-bold">Conviction</span> measures how many independent signals agree — Early Discovery, accumulation, and trend structure —
                      while Late Entry Risk stays contained. More agreement, less chase = a higher-conviction setup.
                    </p>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* ── Sidebar ── */}
          <div className="xl:col-span-1 space-y-6">

            {/* Market Pulse */}
            <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-primary" />
                <span className="font-mono text-[10px] text-primary uppercase tracking-widest">Market Pulse</span>
              </div>
              {isLoading || !scan ? (
                <div className="p-4 space-y-3">
                  <Skeleton className="h-4 bg-white/5" />
                  <Skeleton className="h-4 bg-white/5" />
                  <Skeleton className="h-8 bg-white/5" />
                </div>
              ) : (
                <div className="p-4 space-y-4">
                  {/* Bias */}
                  <div>
                    <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-1">Dominant Bias</div>
                    <div className={`font-mono text-lg font-black uppercase ${trendColor}`}>{dominantTrend}</div>
                  </div>

                  {/* Sentiment bar */}
                  <div>
                    <div className="flex h-2 rounded-full overflow-hidden gap-px bg-black/50 mb-1">
                      <div className="bg-primary" style={{ width: `${(scan.summary.bullishCount / scan.summary.totalScanned) * 100}%` }} />
                      <div className="bg-white/15" style={{ width: `${(scan.summary.neutralCount / scan.summary.totalScanned) * 100}%` }} />
                      <div className="bg-destructive" style={{ width: `${(scan.summary.bearishCount / scan.summary.totalScanned) * 100}%` }} />
                    </div>
                    <div className="flex justify-between font-mono text-[8px] text-muted-foreground">
                      <span className="text-primary">{scan.summary.bullishCount} Bull</span>
                      <span>{scan.summary.neutralCount} Neutral</span>
                      <span className="text-destructive">{scan.summary.bearishCount} Bear</span>
                    </div>
                  </div>

                  {/* Avg opportunity */}
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest">Avg Opportunity</span>
                    <span className={`font-mono text-base font-black ${
                      scan.summary.avgOpportunityScore > 55 ? "text-primary" : scan.summary.avgOpportunityScore > 45 ? "text-accent" : "text-muted-foreground"
                    }`}>{scan.summary.avgOpportunityScore}</span>
                  </div>

                  {/* Avg early discovery */}
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest">Avg Early Discovery</span>
                    <span className={`font-mono text-base font-black ${
                      scan.summary.avgEarlyDiscoveryScore > 55 ? "text-blue-400" : scan.summary.avgEarlyDiscoveryScore > 45 ? "text-accent" : "text-muted-foreground"
                    }`}>{scan.summary.avgEarlyDiscoveryScore}</span>
                  </div>

                  {/* Top mover */}
                  <div className="pt-2 border-t border-white/5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[9px] text-muted-foreground uppercase">Top Gainer</span>
                      <span className="font-mono text-[10px] text-primary font-bold truncate max-w-24 text-right">{scan.summary.topGainer}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[9px] text-muted-foreground uppercase">Top Loser</span>
                      <span className="font-mono text-[10px] text-destructive font-bold truncate max-w-24 text-right">{scan.summary.topLoser}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Scoring System */}
            <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
                <Shield className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">Scoring Engine</span>
              </div>
              <div className="p-4 space-y-4">
                {[
                  {
                    name: "Opportunity Score",
                    desc: "Early Discovery + Conviction, penalized by Late Entry Risk — rewards being early, not chasing",
                    color: "text-primary",
                    dot: "bg-primary",
                  },
                  {
                    name: "Early Discovery",
                    desc: "Room below ATH + quiet-but-rising volume — how early in the cycle the asset still is",
                    color: "text-blue-400",
                    dot: "bg-blue-400",
                  },
                  {
                    name: "Conviction",
                    desc: "How many independent signals agree (discovery, accumulation, trend structure)",
                    color: "text-emerald-400",
                    dot: "bg-emerald-400",
                  },
                  {
                    name: "Late Entry Risk",
                    desc: "How much the move already happened — LOW / MEDIUM / HIGH / EXTREME. Higher = more chase",
                    color: "text-destructive/80",
                    dot: "bg-destructive/80",
                  },
                  {
                    name: "Volume Score",
                    desc: "Turnover rate (Vol / MCap) — elevated activity vs baseline",
                    color: "text-amber-400",
                    dot: "bg-amber-400",
                  },
                ].map((s) => (
                  <div key={s.name} className="flex gap-2.5">
                    <div className={`w-1.5 h-1.5 rounded-full ${s.dot} mt-1.5 shrink-0`} />
                    <div>
                      <div className={`font-mono text-[10px] font-bold ${s.color}`}>{s.name}</div>
                      <div className="font-mono text-[9px] text-muted-foreground mt-0.5 leading-tight">{s.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Score range guide */}
            <div className="bg-card border border-white/5 rounded-lg p-4">
              <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-3">Opportunity Score Range</div>
              <div className="space-y-2">
                {[
                  { range: "70–100", label: "Strong signal", color: "text-primary", bar: "bg-primary" },
                  { range: "50–69", label: "Moderate signal", color: "text-accent", bar: "bg-accent" },
                  { range: "30–49", label: "Weak signal", color: "text-muted-foreground", bar: "bg-white/20" },
                  { range: "0–29", label: "No signal", color: "text-muted-foreground/50", bar: "bg-white/10" },
                ].map((r) => (
                  <div key={r.range} className="flex items-center gap-2">
                    <div className={`w-1 h-3 rounded-full ${r.bar} shrink-0`} />
                    <span className={`font-mono text-[9px] font-bold w-12 ${r.color}`}>{r.range}</span>
                    <span className="font-mono text-[9px] text-muted-foreground">{r.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Scan info */}
            <div className="bg-black/40 border border-white/[0.04] rounded-lg p-4 font-mono text-[9px] text-muted-foreground space-y-1.5">
              <div className="flex justify-between">
                <span>Assets Scanned</span>
                <span className="text-foreground">{scan?.summary.totalScanned ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span>Cache TTL</span>
                <span>5 minutes</span>
              </div>
              <div className="flex justify-between">
                <span>Data Source</span>
                <span className="text-primary">CoinGecko</span>
              </div>
              <div className="flex justify-between">
                <span>Last Scan</span>
                <span>{dataUpdatedAt > 0 ? format(new Date(dataUpdatedAt), "HH:mm:ss") : "—"}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
