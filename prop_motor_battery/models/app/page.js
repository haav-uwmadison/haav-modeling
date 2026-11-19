import Link from "next/link";

const PAGES = [
  { href: "/motor", title: "Motor", what: "Pack → ESC → motor → prop → v4 hull. Pick a pack, weight, SSS winding (or custom) and prop; read top speed, hump margin, pack draw and race energy. Rank the whole catalog.", inputs: "pack Ah and C rating, weight, Kv, max rpm, prop diameter / pitch / K_T, drive loss" },
  { href: "/hull", title: "Hull", what: "The v6 hull by the numbers: Savitsky resistance, required thrust and running trim at any weight, the porpoising limit, what moves resistance (beam, mass, CG, deadrise, thrust angle), the first CFD ramp run against the Savitsky line, hydrostatics and the loading table.", inputs: "hull revision, all-up weight, sensitivity parameter" },
  { href: "/shaft", title: "Shaft", what: "Rigid shaft vs flex cable for the drive the motor page assumes. Shear stress and fatigue safety factor at cruise, hump and the motor's current limit; whirl (critical speed) against the span between bushings; twist; the shaft angle the motor position forces.", inputs: "diameter, material, span, prop overhang, motor height, run to the strut, prop depth" },
];

export default function Home() {
  return (
    <main className="home">
      <p className="lead">Design-space models for the Haav boat. Numbers come from <code>willmarley.ipynb</code>, <code>hump.ipynb</code> and the Savitsky run of the v4 hull (<code>hull/</code>); the pages let you move the inputs.</p>
      <div className="cards">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} className="card">
            <h2>{p.title}</h2>
            <p>{p.what}</p>
            <p className="note">Inputs: {p.inputs}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
