import { motion } from "framer-motion";
import { Layout } from "@/components/layout/Layout";
import { RadarAnimation } from "@/components/home/RadarAnimation";
import { HeroSearch } from "@/components/home/HeroSearch";
import { useGetTrendingAssets } from "@workspace/api-client-react";
import { Activity, TrendingUp, TrendingDown } from "lucide-react";
import { Link } from "wouter";

export default function Home() {
  const { data: trending } = useGetTrendingAssets();

  return (
    <Layout>
      <div className="relative min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center overflow-hidden">
        <RadarAnimation />
        
        <div className="relative z-10 w-full max-w-5xl px-4 flex flex-col items-center text-center mt-[-10vh]">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-accent/30 bg-accent/10 text-accent font-mono text-xs font-bold tracking-widest mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
              SYSTEM ONLINE // SECURE CONNECTION
            </div>
            <h1 className="text-4xl md:text-6xl lg:text-7xl font-black tracking-tighter uppercase mb-4 text-transparent bg-clip-text bg-gradient-to-b from-white to-white/50 drop-shadow-[0_0_30px_rgba(255,255,255,0.2)]">
              Discover What
              <br />
              The Market <span className="text-primary drop-shadow-[0_0_30px_rgba(var(--primary),0.5)]">Hides</span>
            </h1>
            <p className="font-mono text-muted-foreground text-sm md:text-base max-w-2xl mx-auto mb-12 uppercase tracking-widest leading-relaxed">
              Classified intelligence network for tracking volatile market assets. 
              <br className="hidden md:block" />
              Enter target identifier to begin scan sequence.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.4 }}
            className="w-full"
          >
            <HeroSearch />
          </motion.div>
        </div>

        {/* Live Feed Footer */}
        <div className="absolute bottom-0 left-0 w-full border-t border-primary/20 bg-background/80 backdrop-blur-md z-20">
          <div className="container mx-auto">
            <div className="flex items-center">
              <div className="hidden md:flex items-center gap-2 px-4 py-3 bg-primary/10 border-r border-primary/20">
                <Activity className="w-4 h-4 text-primary animate-pulse" />
                <span className="font-mono text-xs text-primary font-bold tracking-widest uppercase whitespace-nowrap">
                  LIVE FEED
                </span>
              </div>
              <div className="flex-1 overflow-hidden relative">
                <div className="absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-background to-transparent z-10" />
                <div className="absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent z-10" />
                
                {trending && (
                  <div className="flex items-center gap-8 px-4 py-3 animate-[scan_60s_linear_infinite]" style={{ animationName: 'marquee' }}>
                    <style>{`
                      @keyframes marquee {
                        0% { transform: translateX(100%); }
                        100% { transform: translateX(-100%); }
                      }
                    `}</style>
                    {trending.map((asset) => (
                      <Link key={asset.id} href={`/asset/${asset.id}`} className="flex items-center gap-3 whitespace-nowrap group">
                        <span className="font-mono text-xs text-muted-foreground group-hover:text-foreground transition-colors uppercase">
                          {asset.symbol}
                        </span>
                        {asset.priceChange24h !== undefined && asset.priceChange24h !== null && (
                          <div className={`flex items-center gap-1 font-mono text-xs ${asset.priceChange24h >= 0 ? 'text-primary' : 'text-destructive'}`}>
                            {asset.priceChange24h >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {Math.abs(asset.priceChange24h).toFixed(2)}%
                          </div>
                        )}
                      </Link>
                    ))}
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