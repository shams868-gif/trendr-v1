import { motion } from "framer-motion";

export function RadarAnimation() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
      {/* Grid Background */}
      <div 
        className="absolute inset-0 opacity-[0.03]"
        style={{ 
          backgroundImage: `linear-gradient(to right, hsl(var(--primary)) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--primary)) 1px, transparent 1px)`,
          backgroundSize: '40px 40px' 
        }} 
      />

      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] rounded-full border border-primary/10" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full border border-primary/20" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] rounded-full border border-primary/30" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[200px] h-[200px] rounded-full border border-primary/40 flex items-center justify-center">
        <div className="w-2 h-2 bg-primary rounded-full animate-pulse shadow-[0_0_10px_rgba(var(--primary),1)]" />
      </div>

      {/* Scanning Line */}
      <div className="absolute top-1/2 left-1/2 w-[400px] h-[400px] origin-top-left animate-scan">
        <div className="w-[400px] h-[1px] bg-gradient-to-r from-transparent via-primary/50 to-primary absolute top-0 left-0" />
        <div 
          className="absolute top-0 left-0 w-[400px] h-[400px] rounded-br-full"
          style={{
            background: 'conic-gradient(from 0deg at 0% 0%, transparent 0deg, hsl(var(--primary) / 0.1) 90deg, transparent 90deg)'
          }}
        />
      </div>

      {/* Random blips */}
      <motion.div 
        className="absolute w-2 h-2 bg-accent rounded-full shadow-[0_0_10px_rgba(var(--accent),1)] top-[30%] left-[40%]"
        animate={{ opacity: [0, 1, 0] }}
        transition={{ duration: 4, repeat: Infinity, times: [0, 0.1, 1], delay: 1 }}
      />
      <motion.div 
        className="absolute w-1.5 h-1.5 bg-primary rounded-full shadow-[0_0_8px_rgba(var(--primary),1)] top-[60%] left-[65%]"
        animate={{ opacity: [0, 1, 0] }}
        transition={{ duration: 4, repeat: Infinity, times: [0, 0.1, 1], delay: 2.5 }}
      />
      <motion.div 
        className="absolute w-2.5 h-2.5 bg-destructive rounded-full shadow-[0_0_12px_rgba(var(--destructive),1)] top-[45%] left-[55%]"
        animate={{ opacity: [0, 1, 0] }}
        transition={{ duration: 4, repeat: Infinity, times: [0, 0.1, 1], delay: 3.2 }}
      />
      
      {/* Overlay gradient */}
      <div className="absolute inset-0 bg-radial-gradient from-transparent to-background" />
    </div>
  );
}