import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useGetMe, useLogout } from "@workspace/api-client-react";
import { useAuthStore } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Radar, Activity, ShieldAlert, LogOut, User as UserIcon } from "lucide-react";
import { AuthModals } from "@/components/auth/AuthModals";

export function Navbar() {
  const [location] = useLocation();
  const { isAuthenticated, setToken, setLoginModalOpen, setSignupModalOpen } = useAuthStore();
  
  const { data: user, refetch } = useGetMe({
    query: {
      enabled: isAuthenticated,
      retry: false,
    }
  });

  const logoutMutation = useLogout({
    mutation: {
      onSuccess: () => {
        setToken(null);
        window.location.href = "/";
      }
    }
  });

  useEffect(() => {
    if (isAuthenticated) {
      refetch();
    }
  }, [isAuthenticated, refetch]);

  return (
    <>
      <nav className="fixed top-0 w-full z-50 border-b border-white/5 bg-background/80 backdrop-blur-md">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2 group">
              <div className="relative flex items-center justify-center w-8 h-8 rounded bg-primary/10 border border-primary/20 overflow-hidden">
                <div className="absolute inset-0 bg-primary/20 animate-pulse-slow" />
                <Radar className="w-5 h-5 text-primary group-hover:text-primary-foreground transition-colors relative z-10" />
              </div>
              <span className="font-mono font-bold text-xl tracking-wider text-primary">TRENDRA</span>
            </Link>
            
            <div className="hidden md:flex items-center gap-6">
              <Link href="/radar" className={`text-sm font-mono tracking-wide transition-colors hover:text-primary ${location === '/radar' ? 'text-primary' : 'text-muted-foreground'}`}>
                RADAR
              </Link>
              {isAuthenticated && (
                <Link href="/dashboard" className={`text-sm font-mono tracking-wide transition-colors hover:text-primary ${location === '/dashboard' ? 'text-primary' : 'text-muted-foreground'}`}>
                  COMMAND
                </Link>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4">
            {isAuthenticated && user ? (
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 text-sm text-muted-foreground font-mono">
                  <UserIcon className="w-4 h-4" />
                  <span className="hidden sm:inline-block">{user.email}</span>
                </div>
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => logoutMutation.mutate()}
                  className="border-primary/20 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 font-mono text-xs"
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  DISCONNECT
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <Button 
                  variant="ghost" 
                  onClick={() => setLoginModalOpen(true)}
                  className="font-mono text-xs border-primary/20 text-primary hover:bg-primary/10"
                >
                  INITIALIZE
                </Button>
                <Button 
                  onClick={() => setSignupModalOpen(true)}
                  className="font-mono text-xs bg-primary text-primary-foreground hover:bg-primary/90 shadow-[0_0_15px_rgba(var(--primary),0.3)]"
                >
                  AUTHORIZE
                </Button>
              </div>
            )}
          </div>
        </div>
      </nav>
      <AuthModals />
    </>
  );
}