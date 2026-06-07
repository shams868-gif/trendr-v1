import { useEffect, useState, useRef } from "react";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout/Layout";
import { Link } from "wouter";
import {
  Cpu,
  Sparkles,
  Target,
  Shield,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  ChevronRight,
  RotateCcw,
  Activity,
  Zap,
  BarChart2,
  ArrowRight,
  Search,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

// ─── Types matching backend response ─────────────────────────────────────────
interface Signal {
  label: string;
  description: string;
  weight: "high" | "medium" | "low";
}

interface Risk {
  label: string;
  description: string;
}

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
  opportunityScore: number;
  earlyDiscoveryScore: number;
  lateEntryRisk: number;
  lateEntryRiskLevel: string;
  convictionScore: number;
  trendScore: number;
  momentumScore: number;
  volumeScore: number;
  riskScore: number;
}

interface IntelReport {
  question: string;
  mode: string;
  conclusion: string;
  reasoning: string;
  assets: ScoredAsset[];
  signals: Signal[];
  risks: Risk[];
  whyEarly: string | null;
  invalidation: string | null;
  confidenceScore: number;
  opportunityScore: number | null;
  earlyDiscoveryScore: number | null;
  convictionScore: number | null;
  lateEntryRisk: number | null;
  lateEntryRiskLevel: string | null;
  trendScore: number | null;
  riskScore: number | null;
  marketContext: string | null;
  dataContext: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmt(price: number) {
  if (price === 0) return "$0";
  if (price >= 1) return `$${price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  return `$${price.toPrecision(4)}`;
}

function modeBadge(mode: string) {
  if (mode === "comparison") return { label: "Comparison Analysis", color: "text-accent border-accent/40 bg-accent/10" };
  if (mode === "single_asset") return { label: "Asset Analysis", color: "text-primary border-primary/40 bg-primary/10" };
  return { label: "Discovery Scan", color: "text-emerald-400 border-emerald-400/40 bg-emerald-400/10" };
}

function weightColor(weight: string) {
  if (weight === "high") return "text-primary border-primary/40 bg-primary/10";
  if (weight === "medium") return "text-accent border-accent/40 bg-accent/10";
  return "text-muted-foreground border-white/10 bg-white/5";
}

const LATE_RISK_STYLES: Record<string, string> = {
  LOW: "border-emerald-400/40 text-emerald-400 bg-emerald-400/10",
  MEDIUM: "border-amber-400/40 text-amber-400 bg-amber-400/10",
  HIGH: "border-orange-500/40 text-orange-400 bg-orange-500/10",
  EXTREME: "border-destructive/50 text-destructive bg-destructive/10",
};

function LateRiskBadge({ level, score }: { level: string; score?: number | null }) {
  const style = LATE_RISK_STYLES[level] ?? LATE_RISK_STYLES.MEDIUM;
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-[8px] uppercase tracking-widest border rounded px-1.5 py-0.5 ${style}`}>
      Late {level}{score != null ? ` · ${score}` : ""}
    </span>
  );
}

// ─── Score ring ───────────────────────────────────────────────────────────────
function ScoreRing({ score, label, size = 80 }: { score: number; label: string; size?: number }) {
  const r = (size - 10) / 2;
  const circ = 2 * Math.PI * r;
  const fill = (score / 100) * circ;
  const color = score >= 70 ? "#00ffcc" : score >= 50 ? "#f59e0b" : score >= 30 ? "#60a5fa" : "#ef4444";
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={5} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={5}
          strokeLinecap="round" strokeDasharray={`${fill} ${circ - fill}`}
          style={{ filter: `drop-shadow(0 0 6px ${color}80)` }} />
        <text x="50%" y="50%" dominantBaseline="middle" textAnchor="middle"
          fontSize={size < 60 ? 12 : 16} fontWeight="900" fontFamily="monospace" fill={color}
          style={{ transform: "rotate(90deg)", transformOrigin: "center" }}>{score}</text>
      </svg>
      <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest">{label}</span>
    </div>
  );
}

// ─── Mini score bar ────────────────────────────────────────────────────────────
function MiniBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-[8px] text-muted-foreground uppercase w-14 shrink-0 tracking-wider">{label}</span>
      <div className="flex-1 h-[3px] bg-white/5 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="font-mono text-[9px] text-muted-foreground w-5 text-right">{value}</span>
    </div>
  );
}

// ─── Asset card ───────────────────────────────────────────────────────────────
function AssetCard({ asset }: { asset: ScoredAsset }) {
  const isPos = asset.priceChange24h >= 0;
  return (
    <Link
      href={`/asset/${asset.id}`}
      className="group block bg-card border border-white/5 rounded-lg p-4 hover:border-primary/30 hover:bg-primary/[0.03] transition-all"
    >
      <div className="flex items-center gap-3 mb-3">
        {asset.image ? (
          <img src={asset.image} alt={asset.name} className="w-8 h-8 rounded-full border border-white/10 shrink-0" />
        ) : (
          <div className="w-8 h-8 rounded-full bg-black/60 border border-white/10 flex items-center justify-center font-mono text-[9px] shrink-0">
            {asset.symbol.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="font-bold text-xs truncate group-hover:text-primary transition-colors">{asset.name}</div>
          <div className="font-mono text-[9px] text-muted-foreground uppercase">{asset.symbol}</div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-mono text-xs">{fmt(asset.currentPrice)}</div>
          <div className={`font-mono text-[10px] flex items-center justify-end gap-0.5 ${isPos ? "text-primary" : "text-destructive"}`}>
            {isPos ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
            {isPos ? "+" : ""}{asset.priceChange24h.toFixed(2)}%
          </div>
        </div>
      </div>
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
      <div className="flex items-center justify-between border border-white/5 rounded px-2 py-1 mb-2">
        <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest">Opportunity</span>
        <span className={`font-mono text-sm font-black ${asset.opportunityScore >= 70 ? "text-primary" : asset.opportunityScore >= 50 ? "text-accent" : "text-muted-foreground"}`}>
          {asset.opportunityScore}
        </span>
      </div>
      <div className="flex">
        <LateRiskBadge level={asset.lateEntryRiskLevel} score={asset.lateEntryRisk} />
      </div>
      <ChevronRight className="absolute bottom-3 right-3 w-3 h-3 text-primary opacity-0 group-hover:opacity-100 transition-opacity" />
    </Link>
  );
}

// ─── Terminal loading ─────────────────────────────────────────────────────────
function TerminalLoader({ question }: { question: string }) {
  const [lines, setLines] = useState<string[]>([]);
  const logLines = [
    `> INITIALIZING TRENDRA INTELLIGENCE ENGINE`,
    `> LOADING MARKET SCAN DATA [200 ASSETS]`,
    `> COMPUTING OPPORTUNITY SCORES`,
    `> BUILDING INTELLIGENCE CONTEXT`,
    `> QUERY: "${question.slice(0, 60)}${question.length > 60 ? '...' : ''}"`,
    `> ROUTING TO GEMINI ANALYST`,
    `> ANALYZING SIGNALS`,
    `> PROCESSING RISK FACTORS`,
    `> GENERATING INTELLIGENCE REPORT`,
  ];
  useEffect(() => {
    let i = 0;
    const t = setInterval(() => {
      if (i < logLines.length) {
        setLines((prev) => [...prev, logLines[i]]);
        i++;
      } else {
        clearInterval(t);
      }
    }, 380);
    return () => clearInterval(t);
  }, [question]);

  return (
    <div className="bg-black/60 border border-primary/20 rounded-lg p-6 font-mono text-sm space-y-1.5 min-h-[300px]">
      <div className="flex items-center gap-2 mb-4 pb-3 border-b border-white/5">
        <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
        <span className="text-primary text-xs uppercase tracking-widest">Trendra Intelligence Engine · Active</span>
      </div>
      {lines.map((line, i) => (
        <div key={i} className={`text-[11px] tracking-wide ${i === lines.length - 1 ? "text-primary" : "text-muted-foreground/60"}`}>
          {line}
          {i === lines.length - 1 && <span className="animate-pulse ml-1 text-primary">█</span>}
        </div>
      ))}
    </div>
  );
}

// ─── New query input ──────────────────────────────────────────────────────────
function NewQueryBar() {
  const [q, setQ] = useState("");
  const [, setLocation] = useLocation();
  const submit = () => {
    if (q.trim().length < 3) return;
    setLocation(`/intel?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <div className="flex items-center gap-2 bg-black/40 border border-primary/20 rounded-lg p-2">
      <Sparkles className="w-4 h-4 text-accent shrink-0 ml-1" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && submit()}
        placeholder="Ask another intelligence question..."
        className="flex-1 bg-transparent font-mono text-sm text-foreground placeholder:text-muted-foreground/50 outline-none"
      />
      <button
        onClick={submit}
        disabled={q.trim().length < 3}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-accent/20 border border-accent/40 rounded font-mono text-[10px] text-accent uppercase tracking-widest hover:bg-accent/30 transition-colors disabled:opacity-30"
      >
        <Cpu className="w-3 h-3" />
        Analyze
        <ArrowRight className="w-3 h-3" />
      </button>
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────
export default function IntelReportPage() {
  const [, setLocation] = useLocation();
  const [report, setReport] = useState<IntelReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prevQ = useRef<string>("");

  // Parse question from URL
  const params = new URLSearchParams(window.location.search);
  const question = params.get("q") ?? "";

  useEffect(() => {
    if (!question || question === prevQ.current) return;
    prevQ.current = question;

    setReport(null);
    setError(null);
    setLoading(true);

    fetch("/api/intelligence/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error((body as any).error ?? `Server error ${res.status}`);
        }
        return res.json() as Promise<IntelReport>;
      })
      .then(setReport)
      .catch((e) => setError(e.message ?? "Analysis failed"))
      .finally(() => setLoading(false));
  }, [question]);

  if (!question) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-20 max-w-2xl text-center">
          <Cpu className="w-12 h-12 text-primary mx-auto mb-4 opacity-50" />
          <h1 className="font-mono text-lg text-muted-foreground uppercase tracking-widest mb-6">
            No question provided
          </h1>
          <Link href="/" className="font-mono text-xs text-primary border border-primary/30 rounded px-4 py-2 hover:bg-primary/10 transition-colors">
            Return to Command Center
          </Link>
        </div>
      </Layout>
    );
  }

  const badge = report ? modeBadge(report.mode) : null;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-6xl">

        {/* ── Header ── */}
        <div className="mb-8 flex items-start gap-4 flex-wrap justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Cpu className="w-6 h-6 text-primary" />
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent animate-ping opacity-60" />
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent" />
            </div>
            <div>
              <h1 className="font-black text-lg uppercase tracking-wider leading-none">
                Intelligence Report
              </h1>
              <p className="font-mono text-[10px] text-muted-foreground tracking-widest uppercase mt-0.5">
                Trendra Engine · Gemini Analyst · Real-time CoinGecko Data
              </p>
            </div>
          </div>
          <button
            onClick={() => setLocation("/radar")}
            className="flex items-center gap-2 font-mono text-xs text-muted-foreground border border-white/10 rounded px-3 py-1.5 hover:border-primary/30 hover:text-primary transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Back to Radar
          </button>
        </div>

        {/* ── Question box ── */}
        <div className="bg-card border border-white/5 rounded-lg p-5 mb-6">
          <div className="flex items-start gap-3">
            <Search className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
            <div className="flex-1">
              <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-1">Intelligence Query</div>
              <div className="font-bold text-base text-foreground leading-snug">{question}</div>
            </div>
            {badge && (
              <span className={`font-mono text-[9px] uppercase tracking-widest border rounded px-2 py-1 shrink-0 ${badge.color}`}>
                {badge.label}
              </span>
            )}
          </div>
        </div>

        {/* ── Loading state ── */}
        {loading && <TerminalLoader question={question} />}

        {/* ── Error state ── */}
        {error && !loading && (
          <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-6 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
            <div className="font-mono text-sm text-destructive">{error}</div>
            <button
              onClick={() => { prevQ.current = ""; setLoading(true); setError(null); }}
              className="font-mono text-xs border border-destructive/30 text-destructive rounded px-4 py-2 hover:bg-destructive/10 transition-colors"
            >
              Retry Analysis
            </button>
          </div>
        )}

        {/* ── Report ── */}
        {report && !loading && (
          <div className="space-y-6">
            {/* ── Score row ── */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {report.opportunityScore !== null && (
                <div className="bg-card border border-primary/20 rounded-lg p-5 flex flex-col items-center justify-center gap-2">
                  <ScoreRing score={report.opportunityScore} label="Opportunity" size={80} />
                </div>
              )}
              {report.earlyDiscoveryScore !== null && (
                <div className="bg-card border border-white/5 rounded-lg p-5 flex flex-col items-center justify-center gap-2">
                  <ScoreRing score={report.earlyDiscoveryScore} label="Early Disc" size={80} />
                </div>
              )}
              {report.convictionScore !== null && (
                <div className="bg-card border border-white/5 rounded-lg p-5 flex flex-col items-center justify-center gap-2">
                  <ScoreRing score={report.convictionScore} label="Conviction" size={80} />
                </div>
              )}
              {report.lateEntryRisk !== null && (
                <div className="bg-card border border-white/5 rounded-lg p-5 flex flex-col items-center justify-center gap-2">
                  <ScoreRing score={report.lateEntryRisk} label="Late Entry Risk" size={80} />
                  {report.lateEntryRiskLevel && (
                    <LateRiskBadge level={report.lateEntryRiskLevel} />
                  )}
                </div>
              )}
              {(report.opportunityScore === null && report.earlyDiscoveryScore === null && report.convictionScore === null && report.lateEntryRisk === null) && (
                <div className="col-span-2 sm:col-span-4 bg-card border border-white/5 rounded-lg p-5 flex items-center justify-center gap-4">
                  <ScoreRing score={report.confidenceScore} label="Confidence" size={80} />
                  <div>
                    <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-1">Analysis Confidence</div>
                    <div className="font-mono text-xs text-muted-foreground">Based on available Trendra data</div>
                  </div>
                </div>
              )}
            </div>

            {/* ── Conclusion + Confidence ── */}
            <div className="bg-card border border-primary/20 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2 bg-primary/5">
                <Activity className="w-3.5 h-3.5 text-primary" />
                <span className="font-mono text-[10px] text-primary uppercase tracking-widest">AI Conclusion</span>
                <span className="ml-auto font-mono text-[9px] text-muted-foreground">
                  Confidence: {report.confidenceScore}/100
                </span>
              </div>
              <div className="p-5">
                <p className="text-base leading-relaxed text-foreground font-medium">{report.conclusion}</p>
              </div>
            </div>

            {/* ── Reasoning ── */}
            <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2 bg-black/20">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                <span className="font-mono text-[10px] text-accent uppercase tracking-widest">Intelligence Reasoning</span>
              </div>
              <div className="p-5">
                <p className="text-sm leading-relaxed text-muted-foreground">{report.reasoning}</p>
              </div>
            </div>

            {/* ── Why still early ── */}
            {report.whyEarly && (
              <div className="bg-card border border-primary/20 rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2 bg-primary/5">
                  <Target className="w-3.5 h-3.5 text-primary" />
                  <span className="font-mono text-[10px] text-primary uppercase tracking-widest">Why It's Still Early</span>
                </div>
                <div className="p-5">
                  <p className="text-sm leading-relaxed text-foreground">{report.whyEarly}</p>
                </div>
              </div>
            )}

            {/* ── Invalidation conditions ── */}
            {report.invalidation && (
              <div className="bg-card border border-destructive/20 rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-white/5 flex items-center gap-2 bg-destructive/5">
                  <AlertTriangle className="w-3.5 h-3.5 text-destructive" />
                  <span className="font-mono text-[10px] text-destructive uppercase tracking-widest">Invalidation — When This Thesis Breaks</span>
                </div>
                <div className="p-5">
                  <p className="text-sm leading-relaxed text-muted-foreground">{report.invalidation}</p>
                </div>
              </div>
            )}

            {/* ── Signals + Risks ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Signals */}
              <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2 bg-black/20">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-mono text-[10px] text-amber-400 uppercase tracking-widest">Supporting Signals</span>
                </div>
                <div className="divide-y divide-white/5">
                  {report.signals.length > 0 ? report.signals.map((s, i) => (
                    <div key={i} className="px-4 py-3 flex items-start gap-3">
                      <span className={`font-mono text-[8px] uppercase tracking-widest border rounded px-1.5 py-0.5 shrink-0 mt-0.5 ${weightColor(s.weight)}`}>
                        {s.weight}
                      </span>
                      <div>
                        <div className="font-mono text-[10px] font-bold text-foreground mb-0.5">{s.label}</div>
                        <div className="font-mono text-[9px] text-muted-foreground">{s.description}</div>
                      </div>
                    </div>
                  )) : (
                    <div className="p-4 font-mono text-[10px] text-muted-foreground text-center">No signals identified</div>
                  )}
                </div>
              </div>

              {/* Risks */}
              <div className="bg-card border border-white/5 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2 bg-black/20">
                  <Shield className="w-3.5 h-3.5 text-destructive" />
                  <span className="font-mono text-[10px] text-destructive uppercase tracking-widest">Key Risks</span>
                </div>
                <div className="divide-y divide-white/5">
                  {report.risks.length > 0 ? report.risks.map((r, i) => (
                    <div key={i} className="px-4 py-3 flex items-start gap-3">
                      <AlertTriangle className="w-3 h-3 text-destructive shrink-0 mt-0.5" />
                      <div>
                        <div className="font-mono text-[10px] font-bold text-foreground mb-0.5">{r.label}</div>
                        <div className="font-mono text-[9px] text-muted-foreground">{r.description}</div>
                      </div>
                    </div>
                  )) : (
                    <div className="p-4 font-mono text-[10px] text-muted-foreground text-center">No risks identified</div>
                  )}
                </div>
              </div>
            </div>

            {/* ── Asset cards ── */}
            {report.assets.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <Target className="w-4 h-4 text-primary" />
                  <span className="font-mono text-[10px] text-primary uppercase tracking-widest">
                    {report.mode === "comparison" ? "Assets Compared" : report.mode === "single_asset" ? "Asset Analysis" : "Top Opportunities Referenced"}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 relative">
                  {report.assets.map((asset) => (
                    <AssetCard key={asset.id} asset={asset} />
                  ))}
                </div>
              </div>
            )}

            {/* ── Market context + Data source ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {report.marketContext && (
                <div className="bg-card border border-white/5 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <BarChart2 className="w-3.5 h-3.5 text-blue-400" />
                    <span className="font-mono text-[9px] text-blue-400 uppercase tracking-widest">Market Context</span>
                  </div>
                  <p className="font-mono text-[10px] text-muted-foreground leading-relaxed">{report.marketContext}</p>
                </div>
              )}
              <div className="bg-black/40 border border-white/[0.04] rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Cpu className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest">Data Source</span>
                </div>
                <p className="font-mono text-[10px] text-muted-foreground leading-relaxed">{report.dataContext}</p>
                <div className="mt-3 pt-3 border-t border-white/5 flex items-center gap-2">
                  <TrendingUp className="w-3 h-3 text-primary" />
                  <span className="font-mono text-[9px] text-muted-foreground">
                    Analysis mode: <span className="text-foreground capitalize">{report.mode.replace("_", " ")}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* ── New query ── */}
            <div>
              <div className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-2 flex items-center gap-2">
                <Sparkles className="w-3 h-3 text-accent" />
                Ask Another Question
              </div>
              <NewQueryBar />
            </div>

            {/* ── Navigation ── */}
            <div className="flex items-center gap-3 pt-2">
              <Link
                href="/radar"
                className="flex items-center gap-2 font-mono text-xs text-primary border border-primary/30 rounded px-4 py-2 hover:bg-primary/10 transition-colors"
              >
                <Target className="w-3 h-3" />
                Open Radar
              </Link>
              <Link
                href="/dashboard"
                className="flex items-center gap-2 font-mono text-xs text-muted-foreground border border-white/10 rounded px-4 py-2 hover:border-primary/30 hover:text-primary transition-colors"
              >
                <Activity className="w-3 h-3" />
                Market Intelligence Center
              </Link>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
