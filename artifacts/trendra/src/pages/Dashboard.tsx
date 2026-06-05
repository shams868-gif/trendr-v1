import { Layout } from "@/components/layout/Layout";
import { useGetWatchlist, useGetTopMarkets, useGetSearchHistory, useGetTrendingAssets, useRemoveFromWatchlist, getGetWatchlistQueryKey } from "@workspace/api-client-react";
import { useAuthStore } from "@/hooks/use-auth";
import { Redirect, Link } from "wouter";
import { Activity, Star, History, TrendingUp, TrendingDown, Clock, Search, X } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";

export default function Dashboard() {
  const { isAuthenticated } = useAuthStore();
  const queryClient = useQueryClient();

  if (!isAuthenticated && typeof window !== 'undefined') {
    return <Redirect to="/" />;
  }

  const { data: watchlist, isLoading: watchlistLoading } = useGetWatchlist({
    query: { enabled: isAuthenticated }
  });

  const { data: markets, isLoading: marketsLoading } = useGetTopMarkets(
    { page: 1 }, 
    { query: { enabled: isAuthenticated } }
  );

  const { data: history, isLoading: historyLoading } = useGetSearchHistory({
    query: { enabled: isAuthenticated }
  });
  
  const { data: trending, isLoading: trendingLoading } = useGetTrendingAssets({
    query: { enabled: isAuthenticated }
  });

  const removeFromWatchlist = useRemoveFromWatchlist({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetWatchlistQueryKey() });
      }
    }
  });

  // Enrich watchlist with current market data if available
  const enrichedWatchlist = watchlist?.map(item => {
    const marketData = markets?.find(m => m.id === item.assetId);
    return { ...item, marketData };
  });

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-7xl space-y-8">
        <div>
          <h1 className="text-3xl font-black uppercase tracking-wider mb-2 flex items-center gap-3">
            <Activity className="w-8 h-8 text-primary" />
            Command Center
          </h1>
          <p className="font-mono text-sm text-muted-foreground tracking-widest uppercase">
            Personal Intelligence Overview
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Column - Watchlist & Trending */}
          <div className="lg:col-span-2 space-y-8">
            {/* Watchlist */}
            <div className="bg-card border border-primary/20 rounded-lg overflow-hidden">
              <div className="p-6 border-b border-primary/10 flex items-center justify-between bg-primary/5">
                <h2 className="font-mono text-sm tracking-widest text-primary uppercase flex items-center gap-2">
                  <Star className="w-4 h-4 fill-primary" /> Active Targets [Watchlist]
                </h2>
              </div>
              
              <div className="p-0">
                {watchlistLoading || marketsLoading ? (
                  <div className="p-6 space-y-4">
                    <Skeleton className="h-16 w-full bg-primary/10" />
                    <Skeleton className="h-16 w-full bg-primary/10" />
                  </div>
                ) : enrichedWatchlist && enrichedWatchlist.length > 0 ? (
                  <div className="divide-y divide-white/5">
                    {enrichedWatchlist.map((item) => (
                      <div key={item.id} className="flex items-center gap-2 p-4 hover:bg-primary/5 transition-colors group">
                        <Link href={`/asset/${item.assetId}`} className="flex items-center justify-between flex-1 min-w-0">
                          <div className="flex items-center gap-4 min-w-0">
                            {item.assetImage ? (
                              <img src={item.assetImage} alt={item.assetName} className="w-8 h-8 rounded-full border border-primary/20 shrink-0" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-black/50 border border-primary/20 flex items-center justify-center font-mono text-xs shrink-0">
                                {item.assetSymbol?.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-foreground group-hover:text-primary transition-colors truncate">{item.assetName}</div>
                              <div className="font-mono text-xs text-muted-foreground uppercase">{item.assetSymbol}</div>
                            </div>
                          </div>
                          
                          {item.marketData ? (
                            <div className="text-right shrink-0 ml-4">
                              <div className="font-mono font-bold">
                                ${item.marketData.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })}
                              </div>
                              <div className={`font-mono text-xs flex items-center justify-end gap-1 ${item.marketData.priceChange24h >= 0 ? 'text-primary' : 'text-destructive'}`}>
                                {item.marketData.priceChange24h >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                {Math.abs(item.marketData.priceChange24h).toFixed(2)}%
                              </div>
                            </div>
                          ) : (
                            <div className="font-mono text-xs text-muted-foreground tracking-widest shrink-0 ml-4">AWAITING DATA</div>
                          )}
                        </Link>

                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            removeFromWatchlist.mutate({ assetId: item.assetId });
                          }}
                          disabled={removeFromWatchlist.isPending}
                          className="shrink-0 p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100 disabled:opacity-50"
                          title="Remove from watchlist"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-12 text-center border-t border-white/5">
                    <Star className="w-8 h-8 text-muted-foreground mx-auto mb-3 opacity-50" />
                    <div className="font-mono text-sm text-muted-foreground tracking-widest uppercase">No targets tracked</div>
                  </div>
                )}
              </div>
            </div>

            {/* Trending */}
            <div className="bg-card border border-primary/20 rounded-lg overflow-hidden">
              <div className="p-6 border-b border-primary/10">
                <h2 className="font-mono text-sm tracking-widest text-primary uppercase flex items-center gap-2">
                  <Activity className="w-4 h-4" /> Global Trending Signals
                </h2>
              </div>
              <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                {trendingLoading ? (
                  Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-20 bg-primary/10" />)
                ) : trending ? (
                  trending.slice(0, 6).map((asset) => (
                    <Link key={asset.id} href={`/asset/${asset.id}`} className="flex items-center gap-4 p-4 border border-white/5 rounded-lg bg-black/40 hover:border-primary/50 transition-colors group">
                      <img src={asset.thumb} alt={asset.name} className="w-10 h-10 rounded-full" />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold truncate group-hover:text-primary transition-colors">{asset.name}</div>
                        <div className="font-mono text-xs text-muted-foreground uppercase">{asset.symbol}</div>
                      </div>
                      {asset.priceChange24h !== undefined && asset.priceChange24h !== null && (
                        <div className={`font-mono text-sm font-bold ${asset.priceChange24h >= 0 ? 'text-primary' : 'text-destructive'}`}>
                          {asset.priceChange24h > 0 ? '+' : ''}{asset.priceChange24h.toFixed(1)}%
                        </div>
                      )}
                    </Link>
                  ))
                ) : null}
              </div>
            </div>
          </div>

          {/* Right Column - History */}
          <div className="space-y-8">
            <div className="bg-card border border-primary/20 rounded-lg overflow-hidden h-full max-h-[800px] flex flex-col">
              <div className="p-6 border-b border-primary/10 bg-primary/5 shrink-0">
                <h2 className="font-mono text-sm tracking-widest text-primary uppercase flex items-center gap-2">
                  <History className="w-4 h-4" /> Scan History
                </h2>
              </div>
              <div className="p-0 overflow-y-auto flex-1">
                {historyLoading ? (
                  <div className="p-6 space-y-4">
                    <Skeleton className="h-12 w-full bg-primary/10" />
                    <Skeleton className="h-12 w-full bg-primary/10" />
                    <Skeleton className="h-12 w-full bg-primary/10" />
                  </div>
                ) : history && history.length > 0 ? (
                  <div className="divide-y divide-white/5">
                    {history.map((item) => (
                      <Link key={item.id} href={`/asset/${item.assetId}`} className="flex items-start gap-3 p-4 hover:bg-primary/5 transition-colors group">
                        <Search className="w-4 h-4 text-muted-foreground mt-0.5 group-hover:text-primary shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between mb-1">
                            <span className="font-bold truncate group-hover:text-primary transition-colors">{item.assetName}</span>
                            <span className="font-mono text-[10px] text-muted-foreground shrink-0 whitespace-nowrap ml-2 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {format(new Date(item.searchedAt), 'MMM dd HH:mm')}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-muted-foreground uppercase truncate">
                            Query: "{item.query}"
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="p-12 text-center border-t border-white/5">
                    <Search className="w-8 h-8 text-muted-foreground mx-auto mb-3 opacity-50" />
                    <div className="font-mono text-sm text-muted-foreground tracking-widest uppercase">No scan history</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}