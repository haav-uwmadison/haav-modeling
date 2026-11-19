import Link from "next/link";
import VERSIONS from "@/lib/versions.json";
import HeaderSaved from "./header-saved";
import "./globals.css";

export const metadata = {
  title: "Haav Simulation",
  description: "Haav propulsion models: pack, ESC, motor, prop and the v4 hull; prop shaft sizing and geometry.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <header>
          <h1><Link href="/" className="brand">Haav Simulation<span className="dot" /></Link> <span className="ver site" title="site version, from the repo VERSION file">v{VERSIONS.site}</span></h1>
          <nav><Link href="/motor">Motor</Link><Link href="/shaft">Shaft</Link><Link href="/hull">Hull</Link></nav>
          <HeaderSaved />
        </header>
        {children}
      </body>
    </html>
  );
}
