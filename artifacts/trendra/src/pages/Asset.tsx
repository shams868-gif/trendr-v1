import { useParams } from "wouter";
import { Layout } from "@/components/layout/Layout";
import { useGetAsset, useGetAssetChart, useGetIntelligence, useAddToWatchlist, useRemoveFromWatchlist, useGetWatchlist, getGetWatchlistQueryKey } from "@workspace/api-client-react";
import { Activity, AlertTriangle, TrendingUp, TrendingDown, Star, Globe, Twitter, AlertCircle } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { format } from "date-fns";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/hooks/use-auth";
import { useQueryClient } from "@tanstack/react-query";

export default function Asset() {
  const params = useParams();
  const assetId = params.assetId || "";
  const { isAuthenticated, setLoginModalOpen } = useAuthStore();
  const queryClient = useQueryClient();

  const { data: asset, isLoading: assetLoading } = useGetAsset(assetId, {
    query: { enabled: !!assetId }
  });

  const { data: chartData, isLoading: chartLoading } = useGetAssetChart(assetId, 7, {
    query: { enabled: !!assetId }
  });

  const { data: intel, isLoading: intelLoading } = useGetIntelligence(assetId, {
    query: { enabled: !!assetId }
  });

  const { data: watchlist } = useGetWatchlist({
    query: { enabled: isAuthenticated }
  });

  const addToWatchlist = useAddToWatchlist({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetWatchlistQueryKey() });
      }
    }
  });

  const removeFromWatchlist = useRemoveFromWatchlist({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetWatchlistQueryKey() });
      }
    }
  });

  const isWatchlisted = watchlist?.some(item => item.assetId === assetId);
  const isPending = addToWatchlist.isPending || removeFromWatchlist.isPending;

  const handleWatchlistToggle = () => {
    if (!isAuthenticated) {
      setLoginModalOpen(true);
      return;
    }
    if (isPending) return;

    if (isWatchlisted) {
      removeFromWatchlist.mutate({ assetId });
    } else if (asset) {
      addToWatchlist.mutate({
        data: {
          assetId: asset.id,
          assetName: asset.name,
          assetSymbol: asset.symbol,
          assetImage: asset.image ?? undefined
        }
      });
    }
  };

  const formatCurrency = (val: number) => {
    if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
    if (val >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
  };

  const chartFormattedData = chartData?.prices.map(([ts, price]) => ({
    time: format(new Date(ts), "MMM dd HH:mm"),
    price
  })) || [];

  if (assetLoading) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-8 space-y-8">
          <Skeleton className="h-32 w-full bg-primary/10 border-primary/20" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <Skeleton className="h-96 lg:col-span-2 bg-primary/10 border-primary/20" />
            <Skeleton className="h-96 bg-primary/10 border-primary/20" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!asset) return (
    <Layout>
      <div className="container mx-auto px-4 py-20 text-center font-mono">
        <AlertTriangle className="w-12 h-12 text-destructive mx-auto mb-4" />
        <h2 className="text-2xl text-destructive uppercase">Target Not Found</h2>
      </div>
    </Layout>
  );

  const isPositive = asset.priceChange24h >= 0;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-7xl space-y-6">
        {/* Header Panel */}
        <div className="bg-card border border-primary/20 rounded-lg p-6 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-primary/5 to-transparent pointer-events-none" />
          
          <div className="relative flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
            <div className="flex items-center gap-4">
              {asset.image && (
                <div className="w-16 h-16 rounded bg-black/50 border border-primary/30 p-2 flex items-center justify-center">
                  <img src={asset.image} alt={asset.name} className="w-full h-full object-contain" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <h1 className="text-3xl font-black uppercase tracking-wider">{asset.name}</h1>
                  <span className="px-2 py-0.5 rounded border border-primary/30 bg-primary/10 text-primary font-mono text-xs font-bold">
                    {asset.symbol.toUpperCase()}
                  </span>
                  {asset.marketCapRank && (
                    <span className="px-2 py-0.5 rounded border border-muted-foreground/30 bg-muted/50 text-muted-foreground font-mono text-xs">
                      RANK #{asset.marketCapRank}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4 text-sm font-mono text-muted-foreground">
                  {asset.homepage && (
                    <a href={asset.homepage} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-primary transition-colors">
                      <Globe className="w-3 h-3" /> Website
                    </a>
                  )}
                  {asset.twitterHandle && (
                    <a href={`https://twitter.com/${asset.twitterHandle}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-primary transition-colors">
                      <Twitter className="w-3 h-3" /> @{asset.twitterHandle}
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2 w-full md:w-auto">
              <div className="flex items-baseline gap-3">
                <span className="text-4xl font-mono font-bold tracking-tight">
                  {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 8 }).format(asset.currentPrice)}
                </span>
                <span className={`flex items-center font-mono text-lg font-bold ${isPositive ? 'text-primary' : 'text-destructive'}`}>
                  {isPositive ? <TrendingUp className="w-5 h-5 mr-1" /> : <TrendingDown className="w-5 h-5 mr-1" />}
                  {Math.abs(asset.priceChange24h).toFixed(2)}%
                </span>
              </div>
              <Button 
                onClick={handleWatchlistToggle}
                variant={isWatchlisted ? "default" : "outline"}
                className={`font-mono text-xs tracking-widest transition-all ${
                  isWatchlisted 
                    ? "bg-accent text-accent-foreground hover:bg-accent/90 border-transparent shadow-[0_0_15px_rgba(var(--accent),0.3)]" 
                    : "border-primary/30 text-primary hover:bg-primary/10"
                }`}
              >
                <Star className={`w-4 h-4 mr-2 ${isWatchlisted ? "fill-current" : ""}`} />
                {isWatchlisted ? "TRACKING ACTIVE" : "INITIATE TRACKING"}
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Chart */}
            <div className="bg-card border border-primary/20 rounded-lg p-6 flex flex-col h-[400px]">
              <div className="flex items-center justify-between mb-6">
                <h3 className="font-mono text-sm tracking-widest text-primary uppercase flex items-center gap-2">
                  <Activity className="w-4 h-4" /> Price Action [7D]
                </h3>
              </div>
              <div className="flex-1 w-full relative">
                {chartLoading ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Activity className="w-8 h-8 text-primary animate-pulse" />
                  </div>
                ) : chartData && chartFormattedData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartFormattedData}>
                      <XAxis 
                        dataKey="time" 
                        stroke="hsl(var(--muted-foreground))" 
                        fontSize={10} 
                        tickLine={false} 
                        axisLine={false}
                        tickMargin={10}
                        minTickGap={50}
                      />
                      <YAxis 
                        domain={['auto', 'auto']} 
                        stroke="hsl(var(--muted-foreground))" 
                        fontSize={10} 
                        tickLine={false} 
                        axisLine={false}
                        tickFormatter={(val) => `$${val >= 1000 ? (val/1000).toFixed(1)+'k' : val}`}
                        width={60}
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: 'hsl(var(--card))', 
                          border: '1px solid hsl(var(--primary)/0.3)',
                          borderRadius: '0.25rem',
                          fontFamily: 'var(--app-font-mono)',
                          fontSize: '12px'
                        }}
                        itemStyle={{ color: 'hsl(var(--primary))' }}
                      />
                      <Line 
                        type="monotone" 
                        dataKey="price" 
                        stroke="hsl(var(--primary))" 
                        strokeWidth={2} 
                        dot={false}
                        activeDot={{ r: 4, fill: "hsl(var(--background))", stroke: "hsl(var(--primary))", strokeWidth: 2 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center font-mono text-sm text-muted-foreground">
                    NO TELEMETRY DATA AVAILABLE
                  </div>
                )}
              </div>
            </div>

            {/* Market Data */}
            <div className="bg-card border border-primary/20 rounded-lg p-6">
              <h3 className="font-mono text-sm tracking-widest text-primary uppercase mb-6 flex items-center gap-2">
                <Globe className="w-4 h-4" /> Market Telemetry
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                <div>
                  <div className="font-mono text-xs text-muted-foreground uppercase mb-1">Market Cap</div>
                  <div className="font-mono text-lg">{formatCurrency(asset.marketCap)}</div>
                </div>
                <div>
                  <div className="font-mono text-xs text-muted-foreground uppercase mb-1">Volume [24h]</div>
                  <div className="font-mono text-lg">{formatCurrency(asset.volume24h)}</div>
                </div>
                <div>
                  <div className="font-mono text-xs text-muted-foreground uppercase mb-1">Circulating</div>
                  <div className="font-mono text-lg">{asset.circulatingSupply ? new Intl.NumberFormat().format(asset.circulatingSupply) : 'UNKNOWN'}</div>
                </div>
                <div>
                  <div className="font-mono text-xs text-muted-foreground uppercase mb-1">All Time High</div>
                  <div className="font-mono text-lg">{asset.allTimeHigh ? formatCurrency(asset.allTimeHigh) : 'UNKNOWN'}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column - Intelligence */}
          <div className="space-y-6">
            <div className="bg-card border border-accent/30 rounded-lg overflow-hidden relative">
              <div className="absolute top-0 left-0 w-full h-1 bg-accent" />
              <div className="p-6">
                <h3 className="font-mono text-sm tracking-widest text-accent uppercase mb-6 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" /> Intelligence Report
                </h3>
                
                {intelLoading ? (
                  <div className="space-y-4">
                    <Skeleton className="h-20 bg-accent/10 border-accent/20" />
                    <Skeleton className="h-40 bg-accent/10 border-accent/20" />
                  </div>
                ) : intel ? (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-black/40 border border-white/5 rounded p-4 text-center">
                        <div className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest mb-2">Trend Score</div>
                        <div className={`text-3xl font-bold font-mono ${intel.trendScore > 60 ? 'text-primary' : intel.trendScore > 40 ? 'text-accent' : 'text-destructive'}`}>
                          {intel.trendScore}
                        </div>
                      </div>
                      <div className="bg-black/40 border border-white/5 rounded p-4 text-center">
                        <div className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest mb-2">Risk Level</div>
                        <div className={`text-xl font-bold font-mono mt-1 ${intel.riskScore > 60 ? 'text-destructive' : intel.riskScore > 40 ? 'text-accent' : 'text-primary'}`}>
                          {intel.riskLevel}
                        </div>
                      </div>
                    </div>

                    {intel.executiveSummary && (
                      <div className="bg-accent/5 border border-accent/20 rounded p-4">
                        <div className="font-mono text-[10px] text-accent uppercase tracking-widest mb-2">Executive Summary</div>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {intel.executiveSummary}
                        </p>
                      </div>
                    )}

                    {intel.signals.length > 0 && (
                      <div>
                        <div className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest mb-3">Detected Signals</div>
                        <div className="space-y-2">
                          {intel.signals.map((signal, idx) => (
                            <div key={idx} className="flex items-start gap-3 bg-black/40 border border-white/5 rounded p-3">
                              <AlertCircle className={`w-4 h-4 mt-0.5 shrink-0 ${
                                signal.severity === 'high' ? 'text-destructive' : 
                                signal.severity === 'medium' ? 'text-accent' : 'text-primary'
                              }`} />
                              <div>
                                <div className="font-mono text-xs font-bold uppercase tracking-wider mb-1 text-foreground">{signal.type}</div>
                                <div className="text-xs text-muted-foreground">{signal.message}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center font-mono text-sm text-muted-foreground py-8 border border-dashed border-white/10 rounded">
                    NO INTELLIGENCE DATA
                  </div>
                )}
              </div>
            </div>
            
            {asset.description && (
              <div className="bg-card border border-primary/20 rounded-lg p-6">
                <h3 className="font-mono text-sm tracking-widest text-primary uppercase mb-4">Asset Profile</h3>
                <div 
                  className="text-sm text-muted-foreground prose prose-invert prose-p:leading-relaxed prose-a:text-primary max-w-none line-clamp-[10]"
                  dangerouslySetInnerHTML={{ __html: asset.description }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}