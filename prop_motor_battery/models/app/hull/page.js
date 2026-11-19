"use client";

import { useEffect, useMemo, useState } from "react";
import { thrustRequiredLbf, resistanceLbf } from "@/lib/model";
import { HULL } from "@/lib/defaults";
import { fmt, Field, Pick, Frame, pathD, Label, Table, Calc, ModelVersion } from "@/app/ui";
import { Checkbox } from "@/components/ui/checkbox";
import { getPage, setPage, useLoaded } from "@/lib/store";

const N_PER_LBF = 4.4482;
const PARAMS = {
  mass_kg: { name: "mass", unit: "lb", show: (x) => (x / 0.45359237).toFixed(0) },
  lcg_in: { name: "CG forward of transom", unit: "in", show: (x) => x.toFixed(1) },
  vcg_in: { name: "CG height above keel", unit: "in", show: (x) => x.toFixed(1) },
  beam_in: { name: "chine beam", unit: "in", show: (x) => x.toFixed(1) },
  deadrise_deg: { name: "deadrise", unit: "°", show: (x) => x.toFixed(0) },
  thrust_angle_deg: { name: "thrust angle", unit: "°", show: (x) => x.toFixed(0) },
  length_in: { name: "length", unit: "in", show: (x) => x.toFixed(1) },
};
const BLUES = ["#cfe2fb", "#9ec5f5", "#5ea5ee", "#0071e3", "#0a66d6", "#0a4fb3", "#062f6e"];
const XT = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45];

const HULL_DEFAULTS = { version: "v6", lb: 160, param: "mass_kg", cfd: true };

// push label y-positions apart so none overlap (keeps order, min gap in px)
function spread(ys, gap = 13) {
  const order = ys.map((y, i) => [y, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(ys.length);
  let last = -Infinity;
  for (const [y, i] of order) { const yy = Math.max(y, last + gap); out[i] = yy; last = yy; }
  return out;
}

// resistance / required thrust / trim at a weight, interpolated between the engine's tables
function curves(table, lb) {
  const out = [];
  for (let v = 0; v <= 45; v += 0.5) out.push({ v, res: resistanceLbf(table, lb, v), need: thrustRequiredLbf(table, lb, v) });
  return out;
}
function trimAt(table, lb, v) {
  const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
  const one = (w) => { const t = table[String(w)]; const i = t.findIndex((r) => r[0] >= v); if (i <= 0) return t[0][3]; const [a, b] = [t[i - 1], t[i]]; return a[3] + (b[3] - a[3]) * (v - a[0]) / (b[0] - a[0]); };
  if (lb <= keys[0]) return one(keys[0]); if (lb >= keys[keys.length - 1]) return one(keys[keys.length - 1]);
  const hi = keys.find((k) => k >= lb), lo = keys[keys.indexOf(hi) - 1];
  return one(lo) + (one(hi) - one(lo)) * (lb - lo) / (hi - lo);
}

function DragChart({ table, lb, cfd, showCfd }) {
  const c = curves(table, lb);
  const yMax = Math.max(60, ...c.map((p) => p.need)) * 1.1;
  const yt = []; for (let y = 0; y <= yMax; y += 10) yt.push(y);
  return (
    <Frame W={980} H={320} pad={{ l: 46, r: 150, t: 12, b: 36 }} xr={[0, 45]} yr={[0, yMax]} xt={XT} yt={yt} xl="boat speed (mph)" yl="lbf">
      {({ x, y }) => (
        <>
          <rect x={x(0)} y={12} width={x(5) - x(0)} height={320 - 12 - 36} fill="#f2f2f7" opacity={0.6} />
          <text x={x(2.5)} y={320 - 36 - 6} textAnchor="middle" fontSize={10} fill="#6e6e73">no model</text>
          <path d={pathD(c.map((p) => [p.v, p.need]), x, y)} fill="none" stroke="#1d1d1f" strokeWidth={2} />
          <path d={pathD(c.map((p) => [p.v, p.res]), x, y)} fill="none" stroke="#8e8e93" strokeWidth={2} strokeDasharray="4 4" />
          <Label x={x(45)} y={y(c[c.length - 1].need)} text={`thrust required at ${lb} lb`} color="#1d1d1f" />
          <Label x={x(45)} y={y(c[c.length - 1].res)} text="resistance" color="#8e8e93" dy={14} />
          {showCfd && cfd.map((r) => <circle key={r[0]} cx={x(r[0])} cy={y(r[1] / N_PER_LBF)} r={3.5} fill="#30b0c7" opacity={0.85} />)}
          {showCfd && <Label x={x(cfd[cfd.length - 1][0])} y={y(cfd[cfd.length - 1][1] / N_PER_LBF)} text={`CFD ramp, ${HULL.hydrostatics.mass_lb.toFixed(0)} lb`} color="#30b0c7" dx={8} />}
        </>
      )}
    </Frame>
  );
}

function TrimChart({ table, lb, cfd, showCfd, study }) {
  const pts = []; for (let v = 5; v <= 45; v += 0.5) pts.push([v, trimAt(table, lb, v)]);
  const limit = study.baseline.filter((r) => r[3] != null && r[4] != null).map((r) => [r[0], r[3] + r[4]]);
  return (
    <Frame W={980} H={240} pad={{ l: 46, r: 150, t: 12, b: 36 }} xr={[0, 45]} yr={[0, 16]} xt={XT} yt={[0, 4, 8, 12, 16]} xl="boat speed (mph)" yl="degrees, bow up">
      {({ x, y }) => (
        <>
          <rect x={x(0)} y={12} width={x(5) - x(0)} height={240 - 12 - 36} fill="#f2f2f7" opacity={0.6} />
          {limit.length > 1 && <><path d={pathD(limit.map(([v, t]) => [v, Math.min(t, 16)]), x, y)} fill="none" stroke="#ff3b30" strokeWidth={1.5} strokeDasharray="5 4" /><Label x={x(limit[limit.length - 1][0])} y={y(Math.min(limit[limit.length - 1][1], 16))} text="porpoising limit (baseline)" color="#ff3b30" dx={8} /></>}
          <path d={pathD(pts, x, y)} fill="none" stroke="#0a4fb3" strokeWidth={2.5} />
          <Label x={x(45)} y={y(pts[pts.length - 1][1])} text={`running trim at ${lb} lb`} color="#0a4fb3" />
          {showCfd && cfd.map((r) => <circle key={r[0]} cx={x(r[0])} cy={y(r[2])} r={3.5} fill="#30b0c7" opacity={0.85} />)}
          {showCfd && <Label x={x(cfd[cfd.length - 1][0])} y={y(cfd[cfd.length - 1][2])} text="CFD ramp" color="#30b0c7" dx={8} />}
        </>
      )}
    </Frame>
  );
}

function SensitivityChart({ study, param }) {
  const p = study.parameters[param];
  const meta = PARAMS[param];
  const line = (rows) => rows.filter((r) => r[1] != null).map((r) => [r[0], r[1] / N_PER_LBF]);
  const all = [...p.variants.map((v) => line(v.rows)), line(study.baseline)];
  const yMax = Math.max(40, ...all.flat().map((q) => q[1])) * 1.1;
  const yt = []; for (let y = 0; y <= yMax; y += 10) yt.push(y);
  return (
    <Frame W={980} H={300} pad={{ l: 46, r: 150, t: 12, b: 36 }} xr={[0, 30]} yr={[0, yMax]} xt={[0, 5, 10, 15, 20, 25, 30]} yt={yt} xl="boat speed (mph)" yl="resistance (lbf)">
      {({ x, y }) => (
        <>
          <rect x={x(0)} y={12} width={x(5) - x(0)} height={300 - 12 - 36} fill="#f2f2f7" opacity={0.6} />
          {(() => {
            const series = [...p.variants.map((v, i) => ({ pts: line(v.rows), color: BLUES[Math.floor((i / Math.max(p.variants.length - 1, 1)) * (BLUES.length - 1))], text: `${meta.show(v.value)} ${meta.unit}`, w: 1.5 })),
              { pts: line(study.baseline), color: "#1d1d1f", text: `baseline ${meta.show(p.baseline)} ${meta.unit}`, w: 2.5 }].filter((q) => q.pts.length > 1);
            const ys = spread(series.map((q) => y(q.pts[q.pts.length - 1][1])));
            return series.map((q, i) => <g key={q.text}><path d={pathD(q.pts, x, y)} fill="none" stroke={q.color} strokeWidth={q.w} /><line x1={x(30)} x2={x(30) + 5} y1={y(q.pts[q.pts.length - 1][1])} y2={ys[i]} stroke={q.color} /><Label x={x(30)} y={ys[i]} text={q.text} color={q.color} dx={8} /></g>);
          })()}
        </>
      )}
    </Frame>
  );
}

export default function Hull() { const loaded = useLoaded(); return <HullPage key={loaded} />; }

function HullPage() {
  const saved = getPage("hull");
  const [v, setV] = useState(() => ({ ...HULL_DEFAULTS, ...(saved?.v || {}) }));
  useEffect(() => { setPage("hull", { v }); }, [v]);
  const set = (id, val) => setV((s) => ({ ...s, [id]: val }));
  const ver = HULL.versions[v.version] || HULL.versions.v6;
  const lb = Number(v.lb) || 160;
  const study = HULL.study, cfd = HULL.cfd.rows, hy = HULL.hydrostatics;
  const showCfd = v.cfd && v.version === "v6";
  const at = useMemo(() => ({ res25: resistanceLbf(ver.weights, lb, 25), need25: thrustRequiredLbf(ver.weights, lb, 25), trim25: trimAt(ver.weights, lb, 25), hump: Math.max(...[5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((s) => thrustRequiredLbf(ver.weights, lb, s))) }), [ver, lb]);
  const dims = ver.dims;
  const calc = (() => {
    const keys = Object.keys(ver.weights).map(Number).sort((a, b) => a - b);
    const hi = keys.find((k) => k >= lb) ?? keys[keys.length - 1], lo = keys[keys.indexOf(hi) - 1] ?? hi;
    const row = (w, mph) => ver.weights[String(w)].find((q) => q[0] === mph);
    const t = hi === lo ? 0 : (lb - lo) / (hi - lo);
    const a = row(lo, 25), b = row(hi, 25);
    const interp = (col, name) => `${name} = table(${lo} lb) + (table(${hi} lb) − table(${lo} lb)) × (${lb} − ${lo}) / (${hi} − ${lo})\n   = ${a[col]} + (${b[col]} − ${a[col]}) × ${t.toFixed(3)} = ${(a[col] + (b[col] - a[col]) * t).toFixed(2)}`;
    const src = `tables: ${ver.inputs} run through hull/hydrodynamics-savitsky at ${keys.join("/")} lb, 5–50 mph, CG held at the baseline`;
    const hyd = `read from ${hy.folder}/hydrostatics.csv (NavalToolbox 0.9.3), not computed here`;
    const geo = `measured from the v6 STEP by measure_geometry.py (geometry-review.json); user-confirmed`;
    return {
      "thrust at 25": `${interp(2, "thrust N")} N / 4.448 = ${fmt(at.need25, 1)} lbf\n${src}`,
      "resistance at 25 mph": `${interp(1, "resistance N")} N / 4.448 = ${fmt(at.res25, 1)} lbf\n${src}`,
      "thrust required at 25 mph": `${interp(2, "thrust N")} N / 4.448 = ${fmt(at.need25, 1)} lbf\nthrust_n is the engine's thrust along the ${dims.thrust_angle_deg}° shaft line that balances resistance and trim`,
      "running trim at 25 mph": `${interp(3, "trim °")}°`,
      "hump, peak thrust 5–15 mph": `max of the interpolated thrust column at 5, 6 … 15 mph = ${fmt(at.hump, 1)} lbf`,
      "baseline CG": `mass-weighted from the loading table; the weight slider scales mass only`,
      "length": geo, "chine beam at transom": geo, "deadrise": geo, "thrust line": `v4's thrust-line point reused; angle user-confirmed`, "overall width": geo, "height": geo, "reverse chines": geo,
      "loading": `sum of the component table = ${hy.mass_lb.toFixed(3)} lb`, "draft, midship": hyd, "static trim": hyd, "minimum freeboard": hyd, "waterline length": hyd, "transverse GM": hyd,
      "CG": `Σ(m × position) / Σm over the component table`,
    };
  })();
  return (
    <main>
      <aside>
        <fieldset>
          <legend>Hull</legend>
          <div className="row sel"><label htmlFor="version">Revision</label><Pick id="version" value={v.version} onChange={(x) => set("version", x)} options={Object.entries(HULL.versions).map(([k, h]) => ({ value: k, label: h.label }))} /></div>
          <Field id="lb" label="All-up weight" sub="lb, interpolated between the engine's tables" v={v} set={set} step={5} slider={[80, 200]} />
          <div className="row"><label htmlFor="cfd">Show CFD ramp<small>v6 only, trial 1 to 20 mph</small></label><Checkbox id="cfd" className="justify-self-end bg-white" checked={v.cfd} onCheckedChange={(c) => set("cfd", !!c)} /></div>
        </fieldset>
        <fieldset>
          <legend>Sensitivity</legend>
          <div className="row sel"><label htmlFor="param">Parameter<small>from the saved v6 study</small></label><Pick id="param" value={v.param} onChange={(x) => set("param", x)} options={Object.keys(study.parameters).map((k) => ({ value: k, label: PARAMS[k]?.name || k }))} /></div>
        </fieldset>
        <p className="note">Savitsky equivalent-V estimates from hull/hydrodynamics-savitsky: constant deadrise, no reverse-chine or rocker modelling, no displacement resistance below planing, no appendages. The engine is Patrick&apos;s; this page only runs it at other weights and plots what it saved.</p>
      </aside>
      <section className="out">
        <div className="hero">
          <Calc tip={calc["thrust at 25"]} below><div className="big">{fmt(at.need25, 0)} lbf</div></Calc>
          <div className="sub">thrust to hold 25 mph at {lb} lb · {ver.label} · {dims.length_in}&quot; × {dims.beam_in}&quot; chine beam · {dims.deadrise_deg}° deadrise · {dims.thrust_angle_deg}° shaft · <ModelVersion model="hull" below /></div>
        </div>
        <div className="cols">
          <Table rows={[["At this weight", ""], ["resistance at 25 mph", `${fmt(at.res25)} lbf (${fmt(at.res25 * N_PER_LBF, 0)} N)`], ["thrust required at 25 mph", `${fmt(at.need25)} lbf along the shaft`], ["running trim at 25 mph", `${fmt(at.trim25)}°`], ["hump, peak thrust 5–15 mph", `${fmt(at.hump)} lbf`], ["baseline CG", `${ver.baseline.lcg_in} in forward, ${ver.baseline.vcg_in} in up (held as weight changes)`]]} calcs={calc} />
          <Table rows={[["Hull geometry", ""], ["length", `${dims.length_in} in`], ["chine beam at transom", `${dims.beam_in} in`], ["deadrise", `${dims.deadrise_deg}° main panel${dims.outer_chine_chord_deg ? ` (${dims.outer_chine_chord_deg}° keel-to-outer-chine chord)` : ""}`], ["thrust line", `${dims.thrust_angle_deg}°, point 4.82 in aft and 1.29 in below the keel`], ...(dims.overall_width_in ? [["overall width", `${dims.overall_width_in} in`], ["height", `${dims.height_in} in`], ["reverse chines", `${dims.reverse_chine_in} in each side at ${dims.reverse_chine_deg}°`]] : [])]} calcs={calc} />
          <Table rows={[["Hydrostatics, v6 at rest", ""], ["loading", `${hy.mass_lb.toFixed(1)} lb, ${hy.components.length} components with weights`], ["draft, midship", `${fmt(hy.draft_mid_in, 2)} in (aft ${fmt(hy.draft_aft_in, 2)}, forward ${fmt(hy.draft_fwd_in, 2)})`], ["static trim", `${fmt(-hy.trim_deg, 2)}° bow up`], ["minimum freeboard", `${fmt(hy.freeboard_min_in, 2)} in`], ["waterline length", `${fmt(hy.waterline_in, 1)} in`], ["transverse GM", `${fmt(hy.gm_in, 2)} in`], ["CG", `${fmt(hy.cg_in[1], 1)} in forward, ${fmt(hy.cg_in[2], 1)} in up`]]} calcs={calc} />
        </div>
        <h2>Resistance and required thrust</h2>
        <DragChart table={ver.weights} lb={lb} cfd={cfd} showCfd={showCfd} />
        <p className="note">Required thrust is resistance carried along the shaft line, so it sits above resistance by the shaft angle. {showCfd ? "Orange points are the CFD ramp run (free heave and pitch) at " + hy.mass_lb.toFixed(0) + " lb, medians over half-mph bins; the boat is still accelerating at every point, so they read high of steady drag." : ""}</p>
        <h2>Running trim</h2>
        <TrimChart table={ver.weights} lb={lb} cfd={cfd} showCfd={showCfd} study={study} />
        <p className="note">Bow-up trim solved by the engine at each speed. The dashed line is the Savitsky 1964 Figure 18 porpoising boundary read for the baseline&apos;s deadrise; running trim above it risks porpoising. Only where the study assessed it.</p>
        <h2>What moves resistance: {PARAMS[v.param]?.name || v.param}</h2>
        <SensitivityChart study={study} param={v.param} />
        <p className="note">From the saved v6 sensitivity study ({study.cases} cases, 0–30 mph, {study.folder.split("/").pop()}): one input moved at a time with everything else at the baseline. Lighter lines are lower values of the parameter.</p>
        <h2>Loading used for the v6 baseline</h2>
        <table>
          <thead><tr><th>component</th><th className="n">lb</th><th className="n">forward of transom, in</th><th className="n">above keel, in</th><th className="n">off centre, in</th></tr></thead>
          <tbody>
            {hy.components.map((c) => <tr key={c.id}><td>{c.label}</td><td className="n">{c.lb}</td><td className="n">{c.y_in}</td><td className="n">{c.z_in}</td><td className="n">{c.x_in}</td></tr>)}
            <tr><th>total</th><td className="n"><b>{hy.mass_lb.toFixed(1)}</b></td><td className="n">{fmt(hy.cg_in[1], 2)}</td><td className="n">{fmt(hy.cg_in[2], 2)}</td><td className="n">{fmt(hy.cg_in[0], 2)}</td></tr>
          </tbody>
        </table>
        <p className="note">Not yet weighed, so not in the total: {hy.excluded.join(", ").toLowerCase()}. Those will land on top of {hy.mass_lb.toFixed(0)} lb, which is why the motor page defaults to 160.</p>
      </section>
    </main>
  );
}
