import Link from "next/link";
import VERSIONS from "@/lib/versions.json";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const PAGES = [
  { href: "/motor", title: "Motor", what: "pack, motor, prop → speed" },
  { href: "/shaft", title: "Shaft", what: "torsion, whirl, angle" },
  { href: "/hull", title: "Hull", what: "drag, trim, loading" },
  { href: "/cooling", title: "Cooling", what: "heat, water, pump" },
];

export default function Home() {
  return (
    <main className="home">
      <div className="cards">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} className="block">
            <Card className="h-full border-0 bg-secondary shadow-none transition-colors hover:bg-accent">
              <CardHeader className="items-center text-center">
                <CardTitle className="text-xl">{p.title}</CardTitle>
                <CardDescription>{p.what}</CardDescription>
                <p className="ver">v{VERSIONS.models[p.href.slice(1)].version}</p>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
      <p className="note home-note">Every number on these pages is computed by the <code>haav</code> Python package, loaded into your browser. The same package runs in the notebooks beside it (<code>prop_motor_battery/notebooks/</code>), one per page, so what you read here you can re-run and change there.</p>
    </main>
  );
}
