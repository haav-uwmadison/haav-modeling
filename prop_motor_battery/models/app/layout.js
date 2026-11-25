import Link from "next/link";
import VERSIONS from "@/lib/versions.json";
import HeaderSaved from "./header-saved";
import PyStatus from "./py-status";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import "./globals.css";

export const metadata = {
  title: "Haav Simulation",
  description: "Haav propulsion models, computed in Python in your browser: pack, ESC, motor, prop and the hull; prop shaft sizing; cooling.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <TooltipProvider delayDuration={150}>
          <header>
            <h1><Link href="/">Haav Simulation</Link> <span className="ver" title="site version, from the repo VERSION file">v{VERSIONS.site}</span></h1>
            <nav>
              {[["/motor", "Motor"], ["/shaft", "Shaft"], ["/hull", "Hull"], ["/cooling", "Cooling"]].map(([href, t]) => <Button key={href} asChild variant="ghost" size="sm"><Link href={href}>{t}</Link></Button>)}
            </nav>
            <PyStatus />
            <HeaderSaved />
          </header>
          {children}
        </TooltipProvider>
      </body>
    </html>
  );
}
