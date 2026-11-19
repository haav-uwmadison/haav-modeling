import Link from "next/link";
import VERSIONS from "@/lib/versions.json";

const PAGES = [
  { href: "/motor", title: "Motor", what: "pack, motor, prop → speed" },
  { href: "/shaft", title: "Shaft", what: "torsion, whirl, angle" },
  { href: "/hull", title: "Hull", what: "drag, trim, loading" },
];

export default function Home() {
  return (
    <main className="home">
      <div className="cards">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} className="card">
            <h2>{p.title}</h2>
            <p>{p.what}</p>
            <p className="ver">v{VERSIONS.models[p.href.slice(1)].version}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
