import { useState } from "react";
import { Layout } from "@/components/layout/Layout";
import {
  useGetMarketScan,
  useGetWatchlist,
  useRemoveFromWatchlist,
  getGetWatchlistQueryKey,
} from "@workspace/api-client-react";
import type { ScoredAsset } from "@workspace/api-client-react";
import { useAuthStore } from "@/hooks/use-auth";
import { Link } from "wouter";
import {
  Activity,
  Star,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Zap,
  BarChart2,
  Target,
  Shield,
  X,
  ChevronRight,
  Radio,
  Lock,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";

// ─── Score bar ────────────────────────────────────────────────────────────────
function ScoreBar({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest w-16 shrink-0">
        {label}
      </span>
      <div className="flex-1 h-1 bg-white/5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="font-mono text-[10px] text-muted-foreground w-6 text-right shrink-0">
        {value}
      </span>
    </div>
  );
}

// ─── Intelligence card ────────────────────────────────────────────────────────
function IntelligenceCard({ asset }: { asset: ScoredAsset }) {
  const isPositive = asset.priceChange24h >= 0;
  const scoreColor =
    asset.opportunityScore >= 70
      ? "text-primary border-primary/40 shadow-[0_0_12px_rgba(0,255,204,0.15)]"
      : asset.opportunityScore >= 50
      ? "text-accent border-accent/40"
      : "text-muted-foreground border-white/10";

  return (
    <Link
      href={`/asset/${asset.id}`}
      className="block bg-card border border-white/5 rounded-lg p-4 hover:border-primary/30 hover:bg-primary/5 transition-all group"
    >
      {/* Header row */}
      <div className="flex items-center gap-3 mb-4">
        {asset.image ? (
          <img
            src={asset.image}
            alt={asset.name}
            className="w-9 h-9 rounded-full border border-white/10 shrink-0"
          />
        ) : (
          <div className="w-9 h-9 rounded-full bg-black/50 border border-white/10 flex items-center justify-center font-mono text-xs shrink-0">
            {asset.symbol.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="font-bold text-sm truncate group-hover:text-primary transition-colors">
            {asset.name}
          </div>
          <div className="font-mono text-[10px] text-muted-foreground uppercase">
            {asset.symbol}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-mono text-xs font-bold">
            {asset.currentPrice >= 1
              ? `$${asset.currentPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
              : `$${asset.currentPrice.toPrecision(4)}`}
          </div>
          <div
            className={`font-mono text-[10px] flex items-center justify-end gap-0.5 ${
              isPositive ? "text-primary" : "text-destructive"
            }`}
          >
            {isPositive ? (
              <TrendingUp className="w-2.5 h-2.5" />
            ) : (
              <TrendingDown className="w-2.5 h-2.5" />
            )}
            {isPositive ? "+" : ""}
            {asset.priceChange24h.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Score bars */}
      <div className="space-y-1.5 mb-4">
        <ScoreBar label="Trend" value={asset.trendScore} color="bg-primary" />
        <ScoreBar
          label="Momentum"
          value={asset.momentumScore}
          color="bg-accent"
        />
        <ScoreBar
          label="Volume"
          value={asset.volumeScore}
          color="bg-blue-400"
        />
        <ScoreBar
          label="Risk"
          value={asset.riskScore}
          color={
            asset.riskScore > 60
              ? "bg-destructive"
              : asset.riskScore > 35
              ? "bg-amber-400"
              : "bg-emerald-400"
          }
        />
      </div>

      {/* Opportunity score */}
      <div
        className={`flex items-center justify-between border rounded px-3 py-1.5 ${scoreColor}`}
      >
        <span className="font-mono text-[9px] uppercase tracking-widest opacity-70">
          Opportunity
        </span>
        <span className="font-mono text-lg font-black">
          {asset.opportunityScore}
        </span>
      </div>
    </Link>
  );
}

// ─── Compact list row ─────────────────────────────────────────────────────────
function CompactAssetRow({
  asset,
  rank,
}: {
  asset: ScoredAsset;
  rank: number;
}) {
  const isPositive = asset.priceChange24h >= 0;

  return (
    <Link
      href={`/asset/${asset.id}`}
      className="flex items-center gap-3 p-3 hover:bg-primary/5 transition-colors group border-b border-white/5 last:border-0"
    >
      <span className="font-mono text-[10px] text-muted-foreground w-4 shrink-0">
        {rank}
      </span>
      {asset.image ? (
        <img
          src={asset.image}
          alt={asset.name}
          className="w-7 h-7 rounded-full border border-white/10 shrink-0"
        />
      ) : (
        <div className="w-7 h-7 rounded-full bg-black/50 border border-white/10 flex items-center justify-center font-mono text-[9px] shrink-0">
          {asset.symbol.slice(0, 2).toUpperCase()}
        </div>
      )}

      <div className="flex-1 min-w-0">
        <div className="font-bold text-xs truncate group-hover:text-primary transition-colors">
          {asset.name}
        </div>
        <div className="font-mono text-[9px] text-muted-foreground uppercase">
          {asset.symbol}
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right hidden sm:block">
          <div className="font-mono text-[10px] text-muted-foreground">
            T:{asset.trendScore} M:{asset.momentumScore} V:{asset.volumeScore}
          </div>
        </div>
        <div
          className={`font-mono text-xs font-bold ${
            isPositive ? "text-primary" : "text-destructive"
          }`}
        >
          {isPositive ? "+" : ""}
          {asset.priceChange24h.toFixed(1)}%
        </div>
        <div className="font-mono text-xs font-black text-accent w-6 text-right">
          {asset.opportunityScore}
        </div>
        <ChevronRight className="w-3 h-3 text-muted-foreground group-hover:text-primary" />
      </div>
    </Link>
  );
}

// ─── Section header ────────────────────────────────────────────────────────────
function SectionHeader({
  icon: Icon,
  title,
  subtitle,
  color = "text-primary",
}: {
  icon: any;
  title: string;
  subtitle: string;
  color?: string;
}) {
  return (
    <div className="flex items-start gap-3 mb-5">
      <div className={`mt-0.5 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <h2 className={`font-mono text-sm font-bold uppercase tracking-widest ${color}`}>
          {title}
        </h2>
        <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
          {subtitle}
        </p>
      </div>
    </div>
  );
}

// ─── Watchlist panel ──────────────────────────────────────────────────────────
function WatchlistPanel() {
  const { isAuthenticated } = useAuthStore();
  const queryClient = useQueryClient();

  const { data: watchlist, isLoading } = useGetWatchlist({
    query: { enabled: isAuthenticated },
  });

  const remove = useRemoveFromWatchlist({
    mutation: {
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: getGetWatchlistQueryKey() }),
    },
  });

  if (!isAuthenticated) return null;

  return (
    <div className="bg-card border border-primary/20 rounded-lg overflow-hidden">
      <div className="p-4 border-b border-white/5 bg-primary/5 flex items-center gap-2">
        <Star className="w-4 h-4 text-primary fill-primary" />
        <span className="font-mono text-xs tracking-widest text-primary uppercase">
          Active Targets
        </span>
        {watchlist && (
          <span className="ml-auto font-mono text-[10px] text-muted-foreground">
            {watchlist.length} tracked
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="p-4 space-y-2">
          <Skeleton className="h-10 bg-primary/10" />
          <Skeleton className="h-10 bg-primary/10" />
        </div>
      ) : watchlist && watchlist.length > 0 ? (
        <div className="divide-y divide-white/5">
          {watchlist.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2 px-3 py-2.5 hover:bg-primary/5 transition-colors group"
            >
              <Link
                href={`/asset/${item.assetId}`}
                className="flex items-center gap-2 flex-1 min-w-0"
              >
                {item.assetImage ? (
                  <img
                    src={item.assetImage}
                    alt={item.assetName}
                    className="w-6 h-6 rounded-full border border-white/10 shrink-0"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-black/40 border border-white/10 flex items-center justify-center font-mono text-[8px] shrink-0">
                    {item.assetSymbol?.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-bold text-xs truncate group-hover:text-primary transition-colors">
                    {item.assetName}
                  </div>
                  <div className="font-mono text-[9px] text-muted-foreground uppercase">
                    {item.assetSymbol}
                  </div>
                </div>
              </Link>
              <button
                onClick={() => remove.mutate({ assetId: item.assetId })}
                disabled={remove.isPending}
                className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100 shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-6 text-center">
          <Star className="w-6 h-6 text-muted-foreground mx-auto mb-2 opacity-30" />
          <div className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
            No targets tracked
          </div>
          <div className="font-mono text-[10px] text-muted-foreground mt-1">
            Add assets from any asset page
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const { isAuthenticated } = useAuthStore();
  const [scanKey, setScanKey] = useState(0);

  const {
    data: scan,
    isLoading,
    isFetching,
    dataUpdatedAt,
  } = useGetMarketScan({
    query: { staleTime: 5 * 60 * 1000 },
  });

  const dominantColor =
    scan?.summary.dominantTrend === "bullish"
      ? "text-primary"
      : scan?.summary.dominantTrend === "bearish"
      ? "text-destructive"
      : "text-muted-foreground";

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        {/* ── Page header ── */}
        <div className="flex items-start justify-between mb-8 gap-4 flex-wrap">
          <div>
            <h1 className="text-3xl font-black uppercase tracking-wider flex items-center gap-3">
              <Radio className="w-7 h-7 text-primary" />
              Market Intelligence Center
            </h1>
            <p className="font-mono text-xs text-muted-foreground tracking-widest uppercase mt-1">
              Proprietary scoring across {scan?.summary.totalScanned ?? "200"} assets · Real-time CoinGecko data
            </p>
          </div>
          <div className="flex items-center gap-4">
            {dataUpdatedAt > 0 && (
              <span className="font-mono text-[10px] text-muted-foreground">
                Scanned {format(new Date(dataUpdatedAt), "HH:mm:ss")}
              </span>
            )}
            <button
              onClick={() => setScanKey((k) => k + 1)}
              disabled={isFetching}
              className="flex items-center gap-2 px-3 py-1.5 border border-primary/30 rounded font-mono text-xs text-primary hover:bg-primary/10 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${isFetching ? "animate-spin" : ""}`}
              />
              Rescan
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          {/* ── Left: 3 columns of intelligence ── */}
          <div className="xl:col-span-3 space-y-10">

            {/* ── Market Intelligence Summary ── */}
            <div className="bg-card border border-primary/20 rounded-lg overflow-hidden">
              <div className="p-4 border-b border-white/5 flex items-center gap-2 bg-black/40">
                <Activity className="w-4 h-4 text-primary" />
                <span className="font-mono text-xs tracking-widest text-primary uppercase">
                  Market Intelligence Summary
                </span>
                <span className="ml-auto font-mono text-[9px] text-muted-foreground uppercase tracking-widest">
                  Daily Overview
                </span>
              </div>
              {isLoading || !scan ? (
                <div className="p-6 grid grid-cols-2 md:grid-cols-4 gap-4">
                  {Array(4).fill(0).map((_, i) => (
                    <Skeleton key={i} className="h-16 bg-primary/10" />
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-y md:divide-y-0 divide-white/5">
                    <div className="p-5 text-center">
                      <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-2">
                        Market Bias
                      </div>
                      <div className={`font-mono text-xl font-black uppercase ${dominantColor}`}>
                        {scan.summary.dominantTrend}
                      </div>
                    </div>
                    <div className="p-5 text-center">
                      <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-2">
                        Bullish / Neutral / Bearish
                      </div>
                      <div className="font-mono text-sm font-bold">
                        <span className="text-primary">{scan.summary.bullishCount}</span>
                        <span className="text-muted-foreground mx-1">/</span>
                        <span className="text-muted-foreground">{scan.summary.neutralCount}</span>
                        <span className="text-muted-foreground mx-1">/</span>
                        <span className="text-destructive">{scan.summary.bearishCount}</span>
                      </div>
                    </div>
                    <div className="p-5 text-center">
                      <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-2">
                        Avg Opportunity Score
                      </div>
                      <div className={`font-mono text-xl font-black ${
                        scan.summary.avgOpportunityScore > 55
                          ? "text-primary"
                          : scan.summary.avgOpportunityScore > 45
                          ? "text-accent"
                          : "text-muted-foreground"
                      }`}>
                        {scan.summary.avgOpportunityScore}
                      </div>
                    </div>
                    <div className="p-5 text-center">
                      <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-2">
                        Top Gainer · Top Loser
                      </div>
                      <div className="font-mono text-xs">
                        <div className="text-primary truncate">{scan.summary.topGainer}</div>
                        <div className="text-destructive truncate">{scan.summary.topLoser}</div>
                      </div>
                    </div>
                  </div>

                  {/* Mini market bias bar */}
                  <div className="px-5 pb-5 pt-2">
                    <div className="flex items-center gap-1 mb-1">
                      <span className="font-mono text-[9px] text-muted-foreground uppercase">Sentiment</span>
                    </div>
                    <div className="flex h-2 rounded-full overflow-hidden gap-px bg-black/50">
                      <div
                        className="bg-primary rounded-l-full"
                        style={{
                          width: `${(scan.summary.bullishCount / scan.summary.totalScanned) * 100}%`,
                        }}
                      />
                      <div
                        className="bg-white/20"
                        style={{
                          width: `${(scan.summary.neutralCount / scan.summary.totalScanned) * 100}%`,
                        }}
                      />
                      <div
                        className="bg-destructive rounded-r-full"
                        style={{
                          width: `${(scan.summary.bearishCount / scan.summary.totalScanned) * 100}%`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between mt-1 font-mono text-[8px] text-muted-foreground">
                      <span>BULLISH {Math.round((scan.summary.bullishCount / scan.summary.totalScanned) * 100)}%</span>
                      <span>BEARISH {Math.round((scan.summary.bearishCount / scan.summary.totalScanned) * 100)}%</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* ── Section 1: Top Emerging Opportunities ── */}
            <section>
              <SectionHeader
                icon={Target}
                title="Early Opportunities"
                subtitle="Highest Opportunity Score — still early in the cycle, before the move, not after"
                color="text-primary"
              />
              {isLoading || !scan ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {Array(8).fill(0).map((_, i) => (
                    <Skeleton key={i} className="h-48 bg-primary/10" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {scan.earlyOpportunities.map((asset) => (
                    <IntelligenceCard key={asset.id} asset={asset} />
                  ))}
                </div>
              )}
            </section>

            {/* ── Section 2: Accumulation Candidates ── */}
            <section>
              <SectionHeader
                icon={BarChart2}
                title="Accumulation Candidates"
                subtitle="Rising volume while price stays quiet — accumulation footprint before a move"
                color="text-blue-400"
              />
              {isLoading || !scan ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {Array(6).fill(0).map((_, i) => (
                    <Skeleton key={i} className="h-14 bg-blue-400/10" />
                  ))}
                </div>
              ) : scan.accumulationCandidates.length > 0 ? (
                <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                  {scan.accumulationCandidates.map((asset, i) => (
                    <CompactAssetRow key={asset.id} asset={asset} rank={i + 1} />
                  ))}
                </div>
              ) : (
                <div className="bg-card border border-white/5 rounded-lg p-8 text-center font-mono text-xs text-muted-foreground uppercase tracking-widest">
                  No accumulation footprints detected — market is quiet
                </div>
              )}
            </section>

            {/* ── Section 3: Narrative Builders ── */}
            <section>
              <SectionHeader
                icon={Zap}
                title="Narrative Builders"
                subtitle="Steady multi-day strength well below all-time highs — a story building early"
                color="text-accent"
              />
              {isLoading || !scan ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {Array(6).fill(0).map((_, i) => (
                    <Skeleton key={i} className="h-14 bg-accent/10" />
                  ))}
                </div>
              ) : scan.narrativeBuilders.length > 0 ? (
                <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                  {scan.narrativeBuilders.map((asset, i) => (
                    <CompactAssetRow key={asset.id} asset={asset} rank={i + 1} />
                  ))}
                </div>
              ) : (
                <div className="bg-card border border-white/5 rounded-lg p-8 text-center font-mono text-xs text-muted-foreground uppercase tracking-widest">
                  No narrative builders detected — no quiet uptrends forming
                </div>
              )}
            </section>

            {/* ── Section 4: High Conviction Setups ── */}
            <section>
              <SectionHeader
                icon={TrendingUp}
                title="High Conviction Setups"
                subtitle="Multiple signals aligning with Late Entry Risk still contained"
                color="text-emerald-400"
              />
              {isLoading || !scan ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {Array(6).fill(0).map((_, i) => (
                    <Skeleton key={i} className="h-14 bg-emerald-400/10" />
                  ))}
                </div>
              ) : scan.highConvictionSetups.length > 0 ? (
                <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                  {scan.highConvictionSetups.map((asset, i) => (
                    <CompactAssetRow key={asset.id} asset={asset} rank={i + 1} />
                  ))}
                </div>
              ) : (
                <div className="bg-card border border-white/5 rounded-lg p-8 text-center font-mono text-xs text-muted-foreground uppercase tracking-widest">
                  No high conviction setups — signals are not aligning right now
                </div>
              )}
            </section>
          </div>

          {/* ── Right: Watchlist + legend ── */}
          <div className="space-y-6">
            <WatchlistPanel />

            {/* Score Legend */}
            <div className="bg-card border border-white/5 rounded-lg p-4">
              <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-4">
                Scoring Legend
              </div>
              <div className="space-y-3">
                {[
                  { label: "Trend Score", desc: "24h + 7d price momentum", color: "bg-primary" },
                  { label: "Momentum Score", desc: "Acceleration vs 7d daily avg", color: "bg-accent" },
                  { label: "Volume Score", desc: "Volume/Market cap turnover", color: "bg-blue-400" },
                  { label: "Risk Score", desc: "Volatility + market cap risk", color: "bg-amber-400" },
                ].map(({ label, desc, color }) => (
                  <div key={label} className="flex items-start gap-2">
                    <div className={`w-2 h-2 rounded-full ${color} mt-1 shrink-0`} />
                    <div>
                      <div className="font-mono text-[10px] font-bold">{label}</div>
                      <div className="font-mono text-[9px] text-muted-foreground">{desc}</div>
                    </div>
                  </div>
                ))}
                <div className="border-t border-white/5 pt-3 mt-2">
                  <div className="flex items-start gap-2">
                    <Shield className="w-3 h-3 text-primary mt-0.5 shrink-0" />
                    <div>
                      <div className="font-mono text-[10px] font-bold text-primary">Opportunity Score</div>
                      <div className="font-mono text-[9px] text-muted-foreground">
                        35% Trend + 30% Momentum + 20% Volume + 15% Safety
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
