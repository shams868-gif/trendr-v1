import { useState } from "react";
import { useLocation } from "wouter";
import { Search, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/use-debounce";
import { useSearchAssets, useAddSearchHistory } from "@workspace/api-client-react";
import { useAuthStore } from "@/hooks/use-auth";

export function HeroSearch() {
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 300);
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuthStore();

  const { data: results, isLoading } = useSearchAssets(
    { q: debouncedQuery },
    { query: { enabled: debouncedQuery.length > 1 } }
  );

  const addSearchHistory = useAddSearchHistory();

  const handleSelect = (asset: { id: string; name: string; symbol: string }) => {
    if (isAuthenticated) {
      addSearchHistory.mutate({
        data: {
          query: debouncedQuery,
          assetId: asset.id,
          assetName: asset.name,
          assetSymbol: asset.symbol
        }
      });
    }
    setLocation(`/asset/${asset.id}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && results && results.length > 0) {
      handleSelect(results[0]);
    }
  };

  return (
    <div className="relative w-full max-w-2xl mx-auto z-10">
      <div className="relative group">
        <div className="absolute inset-0 bg-primary/20 blur-xl rounded-lg group-hover:bg-primary/30 transition-colors duration-500" />
        <div className="relative flex items-center bg-background/80 border border-primary/30 rounded-lg p-2 backdrop-blur-sm shadow-[0_0_30px_rgba(var(--primary),0.1)] focus-within:border-primary/60 focus-within:shadow-[0_0_40px_rgba(var(--primary),0.2)] transition-all">
          <Search className="w-6 h-6 text-primary ml-2 mr-3" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="INPUT TARGET IDENTIFIER [SYMBOL OR NAME]..."
            className="flex-1 bg-transparent border-none text-lg font-mono text-primary-foreground placeholder:text-muted-foreground focus-visible:ring-0 px-0 h-12"
          />
          {isLoading && <Loader2 className="w-5 h-5 text-primary animate-spin mr-2" />}
        </div>
      </div>

      {debouncedQuery.length > 1 && results && (
        <div className="absolute top-full left-0 w-full mt-4 bg-background/95 border border-primary/30 rounded-lg backdrop-blur-md overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.5)] z-50">
          <div className="p-2 border-b border-white/5 font-mono text-xs text-muted-foreground tracking-widest uppercase">
            Intelligence Results [{results.length}]
          </div>
          {results.length > 0 ? (
            <ul className="max-h-[300px] overflow-y-auto">
              {results.slice(0, 8).map((asset) => (
                <li 
                  key={asset.id}
                  onClick={() => handleSelect(asset as any)}
                  className="px-4 py-3 border-b border-white/5 last:border-0 hover:bg-primary/10 cursor-pointer flex items-center gap-4 transition-colors group"
                >
                  {asset.thumb && (
                    <img src={asset.thumb} alt={asset.name} className="w-6 h-6 rounded-full" />
                  )}
                  <div className="flex-1 flex items-baseline justify-between">
                    <span className="font-bold text-foreground group-hover:text-primary transition-colors">{asset.name}</span>
                    <span className="font-mono text-xs text-muted-foreground uppercase">{asset.symbol}</span>
                  </div>
                  {asset.marketCapRank && (
                    <span className="font-mono text-xs text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                      RANK #{asset.marketCapRank}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-6 text-center font-mono text-sm text-muted-foreground uppercase tracking-widest">
              No targets found for "{debouncedQuery}"
            </div>
          )}
        </div>
      )}
    </div>
  );
}