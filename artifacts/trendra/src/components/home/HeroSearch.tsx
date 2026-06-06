import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { Search, Loader2, Sparkles, ArrowRight, Cpu } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/use-debounce";
import { useSearchAssets, useAddSearchHistory } from "@workspace/api-client-react";
import { useAuthStore } from "@/hooks/use-auth";

// ─── AI mode detection ────────────────────────────────────────────────────────
const AI_TRIGGERS = [
  "what", "which", "analyze", "analysis", "compare", "find", "show",
  "give", "tell", "how", "where", "why", "best", "worst", "top",
  "explain", "identify", "list", "summarize",
];

function isAIQuery(q: string): boolean {
  const trimmed = q.trim();
  if (trimmed.length < 4) return false;
  const lower = trimmed.toLowerCase();
  const firstWord = lower.split(/\s+/)[0];
  if (AI_TRIGGERS.includes(firstWord)) return true;
  if (lower.includes(" vs ") || lower.includes(" vs.")) return true;
  if (lower.includes("?")) return true;
  if (lower.split(/\s+/).length >= 3) return true;
  return false;
}

const AI_PLACEHOLDERS = [
  "What are the best opportunities today?",
  "Analyze AVAX",
  "Compare ETH vs SOL",
  "Which assets have unusual volume?",
  "Find low-risk opportunities under $1B",
  "What narratives are gaining momentum?",
  "Which assets show breakout potential?",
  "What is the strongest trend right now?",
];

export function HeroSearch() {
  const [query, setQuery] = useState("");
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const debouncedQuery = useDebounce(query, 300);
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuthStore();
  const inputRef = useRef<HTMLInputElement>(null);

  const aiMode = isAIQuery(query);

  // Cycle AI placeholders
  useEffect(() => {
    if (query.length > 0) return;
    const t = setInterval(() => setPlaceholderIdx((i) => (i + 1) % AI_PLACEHOLDERS.length), 3000);
    return () => clearInterval(t);
  }, [query]);

  const { data: results, isLoading } = useSearchAssets(
    { q: debouncedQuery },
    { query: { enabled: debouncedQuery.length > 1 && !aiMode } }
  );

  const addSearchHistory = useAddSearchHistory();

  const handleSelectAsset = (asset: { id: string; name: string; symbol: string }) => {
    if (isAuthenticated) {
      addSearchHistory.mutate({
        data: { query: debouncedQuery, assetId: asset.id, assetName: asset.name, assetSymbol: asset.symbol },
      });
    }
    setQuery("");
    setLocation(`/asset/${asset.id}`);
  };

  const handleSubmitAI = () => {
    if (!query.trim()) return;
    setQuery("");
    setLocation(`/intel?q=${encodeURIComponent(query.trim())}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      if (aiMode) {
        handleSubmitAI();
      } else if (results && results.length > 0) {
        handleSelectAsset(results[0] as any);
      }
    }
    if (e.key === "Escape") {
      setQuery("");
      inputRef.current?.blur();
    }
  };

  const showDropdown = debouncedQuery.length > 1 && !aiMode && results !== undefined;

  return (
    <div className="relative w-full max-w-2xl mx-auto z-10">
      <div className="relative group">
        {/* Glow */}
        <div
          className={`absolute inset-0 blur-xl rounded-lg transition-colors duration-500 ${
            aiMode ? "bg-accent/25 group-hover:bg-accent/35" : "bg-primary/20 group-hover:bg-primary/30"
          }`}
        />

        {/* Input wrapper */}
        <div
          className={`relative flex items-center bg-background/80 rounded-lg p-2 backdrop-blur-sm shadow-[0_0_30px_rgba(var(--primary),0.1)] transition-all border ${
            aiMode
              ? "border-accent/50 shadow-[0_0_40px_rgba(var(--accent),0.15)] focus-within:border-accent/70"
              : "border-primary/30 focus-within:border-primary/60 focus-within:shadow-[0_0_40px_rgba(var(--primary),0.2)]"
          }`}
        >
          {/* Mode icon */}
          <div className="ml-2 mr-3 shrink-0">
            {aiMode ? (
              <Sparkles className="w-5 h-5 text-accent animate-pulse" />
            ) : (
              <Search className="w-5 h-5 text-primary" />
            )}
          </div>

          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              aiMode
                ? "Ask the intelligence engine..."
                : AI_PLACEHOLDERS[placeholderIdx]
            }
            className={`flex-1 bg-transparent border-none text-base font-mono placeholder:text-muted-foreground/50 focus-visible:ring-0 px-0 h-12 ${
              aiMode ? "text-accent" : "text-primary-foreground"
            }`}
          />

          {isLoading && !aiMode && <Loader2 className="w-4 h-4 text-primary animate-spin mr-2" />}

          {/* Mode badge + action */}
          <div className="flex items-center gap-2 mr-1 shrink-0">
            {aiMode ? (
              <button
                onClick={handleSubmitAI}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-accent/20 border border-accent/40 rounded font-mono text-[10px] text-accent uppercase tracking-widest hover:bg-accent/30 transition-colors"
              >
                <Cpu className="w-3 h-3" />
                Analyze
                <ArrowRight className="w-3 h-3" />
              </button>
            ) : (
              <span className="font-mono text-[9px] text-muted-foreground/50 uppercase tracking-widest border border-white/10 px-2 py-1 rounded hidden sm:block">
                Asset Search
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Mode hint */}
      {query.length > 0 && (
        <div className="flex items-center gap-2 mt-2 px-1">
          <div className={`w-1.5 h-1.5 rounded-full ${aiMode ? "bg-accent" : "bg-primary"}`} />
          <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
            {aiMode
              ? "AI Intelligence Mode — press Enter or click Analyze"
              : "Asset Search Mode — press Enter to navigate"}
          </span>
        </div>
      )}

      {/* Asset search dropdown */}
      {showDropdown && (
        <div className="absolute top-full left-0 w-full mt-4 bg-background/95 border border-primary/30 rounded-lg backdrop-blur-md overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.5)] z-50">
          <div className="p-2 border-b border-white/5 font-mono text-[10px] text-muted-foreground tracking-widest uppercase">
            Intelligence Results [{results?.length ?? 0}]
          </div>
          {results && results.length > 0 ? (
            <ul className="max-h-[300px] overflow-y-auto">
              {results.slice(0, 8).map((asset) => (
                <li
                  key={asset.id}
                  onClick={() => handleSelectAsset(asset as any)}
                  className="px-4 py-3 border-b border-white/5 last:border-0 hover:bg-primary/10 cursor-pointer flex items-center gap-4 transition-colors group"
                >
                  {asset.thumb && (
                    <img src={asset.thumb} alt={asset.name} className="w-6 h-6 rounded-full" />
                  )}
                  <div className="flex-1 flex items-baseline justify-between">
                    <span className="font-bold text-foreground group-hover:text-primary transition-colors">
                      {asset.name}
                    </span>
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
            <div className="p-4 text-center font-mono text-xs text-muted-foreground uppercase tracking-widest">
              No targets found · Try an AI query instead
            </div>
          )}

          {/* AI query suggestion at bottom of dropdown */}
          <div
            onClick={() => {
              const aiQ = `Analyze ${query}`;
              setQuery("");
              setLocation(`/intel?q=${encodeURIComponent(aiQ)}`);
            }}
            className="flex items-center gap-2 px-4 py-2.5 border-t border-white/5 bg-accent/5 hover:bg-accent/10 cursor-pointer transition-colors group"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            <span className="font-mono text-[10px] text-accent uppercase tracking-widest">
              Ask AI: "Analyze {query}"
            </span>
            <ArrowRight className="w-3 h-3 text-accent ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>
      )}
    </div>
  );
}
