import { ReactNode } from "react";
import { Navbar } from "./Navbar";

interface LayoutProps {
  children: ReactNode;
  hideNav?: boolean;
}

export function Layout({ children, hideNav = false }: LayoutProps) {
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans selection:bg-primary/30">
      {!hideNav && <Navbar />}
      <main className={`flex-1 flex flex-col ${!hideNav ? 'pt-16' : ''}`}>
        {children}
      </main>
    </div>
  );
}