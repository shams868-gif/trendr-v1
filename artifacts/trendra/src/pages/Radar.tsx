import { Layout } from "@/components/layout/Layout";
import { useGetTrendingAssets, useGetTopMarkets } from "@workspace/api-client-react";
import { Radar, Activity, TrendingUp, TrendingDown, ArrowRight } from "lucide-react";
import { Link } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";

export default function RadarPage() {
  const { data: trending, isLoading: trendingLoading } = useGetTrendingAssets();
  const { data: markets, isLoading: marketsLoading } = useGetTopMarkets({ page: 1 });

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-8 gap-4 border-b border-primary/20 pb-6">
          <div>
            <h1 className="text-3xl font-black uppercase tracking-wider mb-2 flex items-center gap-3">
              <Radar className="w-8 h-8 text-primary animate-pulse" />
              Market Radar
            </h1>
            <p className="font-mono text-sm text-muted-foreground tracking-widest uppercase">
              Global Intelligence Scanner
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs bg-primary/10 border border-primary/20 text-primary px-3 py-1.5 rounded">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            SCANNING NETWORK...
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Terminal View */}
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-card border border-primary/30 rounded-lg overflow-hidden relative shadow-[0_0_30px_rgba(var(--primary),0.05)]">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-accent to-primary" />
              
              <div className="p-6 border-b border-primary/10 bg-black/40">
                <h2 className="font-mono text-sm tracking-widest text-primary uppercase flex items-center gap-2">
                  <Activity className="w-4 h-4" /> Priority Targets [Top Markets]
                </h2>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/5 font-mono text-xs tracking-widest text-muted-foreground uppercase bg-black/60">
                      <th className="p-4 font-normal">Asset</th>
                      <th className="p-4 font-normal text-right">Price</th>
                      <th className="p-4 font-normal text-right">24h Δ</th>
                      <th className="p-4 font-normal text-right hidden sm:table-cell">Volume</th>
                      <th className="p-4 font-normal text-right hidden md:table-cell">Market Cap</th>
                      <th className="p-4 font-normal text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono text-sm">
                    {marketsLoading ? (
                      Array(10).fill(0).map((_, i) => (
                        <tr key={i}>
                          <td className="p-4"><Skeleton className="h-8 w-32 bg-primary/10" /></td>
                          <td className="p-4"><Skeleton className="h-6 w-20 ml-auto bg-primary/10" /></td>
                          <td className="p-4"><Skeleton className="h-6 w-16 ml-auto bg-primary/10" /></td>
                          <td className="p-4 hidden sm:table-cell"><Skeleton className="h-6 w-24 ml-auto bg-primary/10" /></td>
                          <td className="p-4 hidden md:table-cell"><Skeleton className="h-6 w-24 ml-auto bg-primary/10" /></td>
                          <td className="p-4"><Skeleton className="h-8 w-8 mx-auto bg-primary/10" /></td>
                        </tr>
                      ))
                    ) : markets?.map((market, idx) => (
                      <tr key={market.id} className="hover:bg-primary/5 transition-colors group">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <span className="text-muted-foreground text-xs w-4">{idx + 1}</span>
                            {market.image && <img src={market.image} alt={market.name} className="w-6 h-6 rounded-full" />}
                            <div className="flex flex-col">
                              <span className="font-bold text-foreground font-sans uppercase group-hover:text-primary transition-colors">{market.name}</span>
                              <span className="text-xs text-muted-foreground">{market.symbol.toUpperCase()}</span>
                            </div>
                          </div>
                        </td>
                        <td className="p-4 text-right font-bold">
                          ${market.currentPrice < 1 ? market.currentPrice.toPrecision(4) : market.currentPrice.toLocaleString()}
                        </td>
                        <td className="p-4 text-right">
                          <div className={`flex items-center justify-end gap-1 ${market.priceChange24h >= 0 ? 'text-primary' : 'text-destructive'}`}>
                            {market.priceChange24h >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {Math.abs(market.priceChange24h).toFixed(2)}%
                          </div>
                        </td>
                        <td className="p-4 text-right hidden sm:table-cell text-muted-foreground">
                          ${(market.volume24h / 1e6).toFixed(1)}M
                        </td>
                        <td className="p-4 text-right hidden md:table-cell text-muted-foreground">
                          ${(market.marketCap / 1e9).toFixed(2)}B
                        </td>
                        <td className="p-4 text-center">
                          <Link href={`/asset/${market.id}`} className="inline-flex p-2 rounded hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors">
                            <ArrowRight className="w-4 h-4" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right Sidebar - Hot Signals */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-card border border-accent/30 rounded-lg overflow-hidden shadow-[0_0_30px_rgba(var(--accent),0.05)]">
              <div className="p-5 border-b border-accent/10 bg-accent/5">
                <h2 className="font-mono text-sm tracking-widest text-accent uppercase flex items-center gap-2">
                  <TrendingUp className="w-4 h-4" /> Hot Signals [Trending]
                </h2>
              </div>
              <div className="p-4 flex flex-col gap-3 bg-black/20">
                {trendingLoading ? (
                  Array(5).fill(0).map((_, i) => <Skeleton key={i} className="h-16 w-full bg-accent/10" />)
                ) : trending?.map((asset, idx) => (
                  <Link key={asset.id} href={`/asset/${asset.id}`} className="flex items-center gap-3 p-3 bg-card border border-white/5 hover:border-accent/50 rounded transition-colors group">
                    <div className="font-mono text-xs text-accent/50 font-bold w-4">{idx + 1}</div>
                    {asset.thumb && <img src={asset.thumb} alt={asset.name} className="w-8 h-8 rounded-full" />}
                    <div className="flex-1 min-w-0">
                      <div className="font-bold font-sans uppercase truncate group-hover:text-accent transition-colors text-sm">{asset.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">{asset.symbol.toUpperCase()}</div>
                    </div>
                    {asset.priceChange24h !== undefined && asset.priceChange24h !== null && (
                      <div className={`font-mono text-xs font-bold px-2 py-1 rounded bg-black/50 ${asset.priceChange24h >= 0 ? 'text-primary' : 'text-destructive'}`}>
                        {asset.priceChange24h > 0 ? '+' : ''}{asset.priceChange24h.toFixed(2)}%
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            </div>

            {/* System Status Panel */}
            <div className="bg-black border border-white/10 rounded-lg p-5 font-mono text-xs text-muted-foreground">
              <div className="uppercase tracking-widest mb-4 border-b border-white/10 pb-2 text-foreground">System Status</div>
              <div className="space-y-2">
                <div className="flex justify-between"><span>Network Link:</span> <span className="text-primary">SECURE</span></div>
                <div className="flex justify-between"><span>Data Latency:</span> <span>14ms</span></div>
                <div className="flex justify-between"><span>Nodes Active:</span> <span>8,402</span></div>
                <div className="flex justify-between"><span>Scan Protocol:</span> <span className="text-accent animate-pulse">RUNNING</span></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}