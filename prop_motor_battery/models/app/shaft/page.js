"use client";

// The shaft page. Every number comes from haav/shaft.py (page) through lib/py.js; this file holds the inputs and the drawing.
import { useEffect, useState } from "react";
import { SHAFT } from "@/lib/data";
import { usePy } from "@/lib/py";
import { fmt, Field, Pick, Frame, pathD, Label, Table, Calc, ModelVersion, Button, Waiting } from "@/app/ui";
import { getPage, setPage, useLoaded } from "@/lib/store";

const { defaults: SHAFT_DEFAULTS, materials: MATERIALS, driveEff: DRIVE_EFF, diameters: DIAMETERS, whirlMargin: WHIRL_MARGIN, rcFlexRefNm: RC_FLEX_REF_NM, inch: IN } = SHAFT;

// Lengths live in mm in state and in the maths; the unit switch only changes what's shown and typed.
const makeL = (unit) => (mm, d = 0) => (unit === "mm" ? `${fmt(mm, d)} mm` : `${fmt(mm / IN, d === 0 ? 2 : 3)} in`);
const LEN_STEPS = { dMm: [0.05, 0.005], spanMm: [10, 0.5], overhangMm: [5, 0.25], hMotorMm: [5, 0.25], runMm: [10, 0.5], hPropMm: [5, 0.25], tubeOutMm: [10, 0.5] };

// a Field for a length: shows and accepts the chosen unit, stores mm
function LenField({ id, unit, v, set, slider, ...rest }) {
  const cv = unit === "mm" ? 1 : IN;
  const view = { [id]: v[id] === "" ? "" : unit === "mm" ? v[id] : +(v[id] / IN).toFixed(3) };
  const setMm = (k, val) => set(k, val === "" ? "" : val * cv);
  const step = LEN_STEPS[id][unit === "mm" ? 0 : 1];
  return <Field id={id} v={view} set={setMm} step={step} slider={slider && [slider[0] / cv, slider[1] / cv, step]} {...rest} />;
}

const COLORS = ["#9ec5f5", "#0071e3", "#0a4fb3", "#1d1d1f"];
const TUBE_IN_MM = 80;   // how far the stuffing tube reaches inside the hull, along the shaft

// ---- side view: motor, coupling, shaft through the stuffing tube and hull bottom, strut, prop. mm, same scale both axes ----

function ShaftDiagram({ v, g, gap, L, propDiaMm, motorMm }) {
  const hM = Number(v.hMotorMm), run = Number(v.runMm), hP = Number(v.hPropMm), over = Number(v.overhangMm);
  const W = 980, H = 320, pad = 24;
  const x0 = -(motorMm.len + 120), x1 = run + over + 90;
  const yTop = Math.max(hM + motorMm.dia / 2, 60) + 50, yBot = -(Math.max(hP + propDiaMm / 2, 60) + 50);
  const k = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (yTop - yBot));
  const X = (mm) => pad + (mm - x0) * k, Y = (mm) => pad + (yTop - mm) * k;
  const along = (sMm) => [sMm * g.axialFraction, hM - sMm * g.downFraction];       // point sMm along the shaft from the coupling
  const sExit = g.exitFromMotorM * 1000 / g.axialFraction, sStrut = run / g.axialFraction, sProp = sStrut + over;
  const tubeOut = Number(v.tubeOutMm);
  const [tx0, ty0] = along(Math.max(sExit - TUBE_IN_MM, 0)), [tx1, ty1] = along(sExit + tubeOut);
  const [sx, sy] = along(sStrut), [px, py] = along(sProp);
  const dim = (xa, ya, xb, yb, text, dx = 0, dy = 0) => (
    <g key={text} stroke="#6e6e73" fill="#6e6e73" fontSize={11}>
      <line x1={X(xa)} y1={Y(ya)} x2={X(xb)} y2={Y(yb)} strokeDasharray="3 3" />
      <text x={(X(xa) + X(xb)) / 2 + dx} y={(Y(ya) + Y(yb)) / 2 + dy} textAnchor="middle" stroke="none">{text}</text>
    </g>
  );
  const arcR = 70, arcEnd = along(arcR);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`}>
      <rect x={X(x0)} y={Y(yTop)} width={X(x1) - X(x0)} height={Y(0) - Y(yTop)} fill="#f5f5f7" />
      <rect x={X(x0)} y={Y(0)} width={X(x1) - X(x0)} height={Y(yBot) - Y(0)} fill="#eef5fc" />
      <line x1={X(x0)} x2={X(x1)} y1={Y(0)} y2={Y(0)} stroke="#1d1d1f" strokeWidth={3} />
      <text x={X(x0) + 8} y={Y(yTop) + 16} fontSize={11} fill="#6e6e73">inside the hull</text>
      <text x={X(x0) + 8} y={Y(yBot) - 8} fontSize={11} fill="#6e6e73">water, below the hull bottom</text>
      {/* motor and coupling */}
      <rect x={X(-motorMm.len - 12)} y={Y(hM + motorMm.dia / 2)} width={motorMm.len * k} height={motorMm.dia * k} rx={4} fill="#0071e3" transform={`rotate(${g.angleDeg} ${X(0)} ${Y(hM)})`} />
      <text x={X(-motorMm.len / 2 - 12)} y={Y(hM + motorMm.dia / 2) - 26} fontSize={11} fill="#0a4fb3" textAnchor="middle">motor, tilted {fmt(g.angleDeg)}°</text>
      <rect x={X(-12)} y={Y(hM + 9)} width={12 * k} height={18 * k} fill="#1d1d1f" transform={`rotate(${g.angleDeg} ${X(0)} ${Y(hM)})`} />
      {/* shaft, tube, strut, prop */}
      <line x1={X(0)} y1={Y(hM)} x2={X(px)} y2={Y(py)} stroke="#1d1d1f" strokeWidth={2.5} />
      <line x1={X(tx0)} y1={Y(ty0)} x2={X(tx1)} y2={Y(ty1)} stroke="#a2845e" strokeWidth={9} strokeLinecap="butt" opacity={0.85} />
      <text x={X((tx0 + tx1) / 2)} y={Y((ty0 + ty1) / 2) - 12} fontSize={11} fill="#6f5533" textAnchor="middle">stuffing tube</text>
      <line x1={X(run)} y1={Y(0)} x2={X(sx)} y2={Y(sy)} stroke="#6e6e73" strokeWidth={6} />
      <text x={X(run) - 8} y={Y(-hP / 2)} fontSize={11} fill="#6e6e73" textAnchor="end">strut</text>
      <ellipse cx={X(px)} cy={Y(py)} rx={4 * k + 2} ry={(propDiaMm / 2) * k} fill="#30b0c7" opacity={0.85} transform={`rotate(${g.angleDeg} ${X(px)} ${Y(py)})`} />
      <text x={X(px)} y={Y(py - propDiaMm / 2) + 14} fontSize={11} fill="#30b0c7" textAnchor="middle">prop {(propDiaMm / IN).toFixed(1)}&quot;</text>
      {/* bushings */}
      {[[tx0, ty0], [tx1, ty1], [sx, sy]].map(([bx, by], i) => <circle key={i} cx={X(bx)} cy={Y(by)} r={5} fill="#fff" stroke="#ff3b30" strokeWidth={2} />)}
      <text x={X((tx1 + sx) / 2)} y={Y((ty1 + sy) / 2) + 26} fontSize={11} fill="#ff3b30" textAnchor="middle" fontWeight={600}>{L(gap)} between bushings{Math.abs(gap - Number(v.spanMm)) > 10 ? ` (span input is ${L(Number(v.spanMm))})` : ""}</text>
      {/* angle arc */}
      <path d={`M ${X(arcR)} ${Y(hM)} A ${arcR * k} ${arcR * k} 0 0 1 ${X(arcEnd[0])} ${Y(arcEnd[1])}`} fill="none" stroke="#30b0c7" strokeWidth={1.5} />
      <line x1={X(0)} x2={X(arcR + 30)} y1={Y(hM)} y2={Y(hM)} stroke="#30b0c7" strokeDasharray="3 3" />
      <text x={X(arcR + 36)} y={Y(hM) + 4} fontSize={12} fill="#30b0c7" fontWeight={600}>{fmt(g.angleDeg)}°</text>
      {/* dimensions */}
      {dim(-motorMm.len - 40, 0, -motorMm.len - 40, hM, `${L(hM)} up`, -36, 4)}
      {dim(run + 40, 0, run + 40, -hP, `${L(hP)} down`, 46, 4)}
      {dim(0, yBot + 14, run, yBot + 14, `${L(run)} run`, 0, -6)}
      {dim(g.exitFromMotorM * 1000, 0, g.exitFromMotorM * 1000, yBot + 58, "", 0, 0)}
      <text x={X(g.exitFromMotorM * 1000)} y={Y(yBot + 58) - 6} fontSize={11} fill="#6e6e73" textAnchor="middle">tube exits {L(g.exitFromMotorM * 1000)} aft of the coupling</text>
    </svg>
  );
}

function Verdict({ ok, warn, children }) { return <span className={`verdict ${ok ? "" : warn ? "warn" : "bad"}`}>{children}</span>; }

function WhirlChart({ v, w, unit }) {
  const cv = unit === "mm" ? 1 : IN;
  const yMax = 30000;
  const series = w.series.map((pts) => pts.map(([s, rpm]) => [s / cv, Math.min(rpm, yMax)]));
  return (
    <Frame W={980} H={300} pad={{ l: 56, r: 150, t: 12, b: 36 }} xr={[50 / cv, 600 / cv]} yr={[0, yMax]} xt={unit === "mm" ? [100, 200, 300, 400, 500, 600] : [4, 8, 12, 16, 20, 24]} yt={[0, 5000, 10000, 15000, 20000, 25000, 30000]} xl={`span between bushings (${unit})`} yl="first critical speed (rpm)">
      {({ x, y }) => (
        <>
          {series.map((pts, i) => { const at = pts.find((p) => p[1] < [8000, 12500, 17500, 23000][i]) || pts[pts.length - 1]; return <g key={DIAMETERS[i].mm}><path d={pathD(pts, x, y)} fill="none" stroke={COLORS[i]} strokeWidth={2} /><Label x={x(at[0])} y={y(at[1])} text={DIAMETERS[i].label} color={COLORS[i]} dx={8} dy={-2} /></g>; })}
          <line x1={x(50 / cv)} x2={x(600 / cv)} y1={y(v.rpmMax)} y2={y(v.rpmMax)} stroke="#30b0c7" strokeDasharray="5 4" />
          <Label x={x(50 / cv)} y={y(v.rpmMax)} text={`max rpm ${v.rpmMax}`} color="#30b0c7" dy={-5} />
          <line x1={x(50 / cv)} x2={x(600 / cv)} y1={y(v.rpmMax / WHIRL_MARGIN)} y2={y(v.rpmMax / WHIRL_MARGIN)} stroke="#30b0c7" strokeDasharray="2 4" />
          <Label x={x(50 / cv)} y={y(v.rpmMax / WHIRL_MARGIN)} text={`critical must be above ${fmt(v.rpmMax / WHIRL_MARGIN, 0)} (rpm / ${WHIRL_MARGIN})`} color="#30b0c7" dy={-5} />
          <circle cx={x(v.spanMm / cv)} cy={y(Math.min(w.cur, yMax))} r={7} fill="none" stroke="#ff3b30" strokeWidth={2} />
          <Label x={x(v.spanMm / cv)} y={y(Math.min(w.cur, yMax))} text={`your shaft, with prop: ${fmt(w.cur, 0)}`} color="#ff3b30" dx={10} />
        </>
      )}
    </Frame>
  );
}

function TorqueChart({ v, t, unit, L }) {
  const cv = unit === "mm" ? 1 : IN;
  const yMax = 20;
  const sf2 = t.sf2.map(([d, q]) => [d / cv, Math.min(q, yMax)]), sf1 = t.sf1.map(([d, q]) => [d / cv, Math.min(q, yMax)]);
  const loads = [["steady", v.tSteady, "#0071e3"], ["hump", v.tHump, "#0a4fb3"], ["motor limit", v.tLimit, "#ff3b30"]];
  return (
    <Frame W={980} H={280} pad={{ l: 56, r: 150, t: 12, b: 36 }} xr={[4 / cv, 12 / cv]} yr={[0, yMax]} xt={unit === "mm" ? [4, 5, 6, 7, 8, 9, 10, 11, 12] : [0.2, 0.25, 0.3, 0.35, 0.4, 0.45]} yt={[0, 5, 10, 15, 20]} xl={`shaft diameter (${unit})`} yl="torque (N·m)">
      {({ x, y }) => (
        <>
          {[[sf1, "#c7c7cc", "fatigue limit (SF 1)", 1.5, "4 3", 0.55, 4], [sf2, "#1d1d1f", `${v.material}, SF 2`, 2, undefined, 1, 14]].map(([pts, c, text, w, dash, at, dy]) => {
            const top = pts.find((p) => p[1] >= yMax * at) || pts[pts.length - 1];
            return <g key={text}><path d={pathD(pts, x, y)} fill="none" stroke={c} strokeWidth={w} strokeDasharray={dash} /><Label x={x(top[0])} y={y(top[1])} text={text} color={c} dy={dy} /></g>;
          })}
          {loads.map(([name, tq, c]) => <g key={name}><line x1={x(4 / cv)} x2={x(12 / cv)} y1={y(tq)} y2={y(tq)} stroke={c} strokeDasharray="5 4" /><Label x={x(4 / cv)} y={y(tq)} text={`${name} ${fmt(tq)} N·m`} color={c} dy={-5} /></g>)}
          <line x1={x(v.dMm / cv)} x2={x(v.dMm / cv)} y1={y(0)} y2={y(yMax)} stroke="#30b0c7" strokeDasharray="2 4" /><Label x={x(v.dMm / cv)} y={y(yMax)} text={L(Number(v.dMm), 2)} color="#30b0c7" dy={12} />
        </>
      )}
    </Frame>
  );
}

export default function Shaft() { const loaded = useLoaded(); return <ShaftPage key={loaded} />; }

function ShaftPage() {
  const saved = getPage("shaft");
  const [v, setV] = useState(() => ({ ...SHAFT_DEFAULTS, ...(saved?.v || {}) }));
  const [unit, setUnit] = useState(() => saved?.unit || "mm");
  useEffect(() => { setPage("shaft", { v, unit }); }, [v, unit]);
  const L = makeL(unit);
  const set = (id, val) => setV((s) => ({ ...s, [id]: val }));
  const setType = (type) => setV((s) => ({ ...s, type, driveEff: DRIVE_EFF[type] }));
  const mat = MATERIALS[v.material] || MATERIALS[SHAFT_DEFAULTS.material];
  const n = (k) => Number(v[k]);

  const { r: page, busy, error } = usePy("shaft.page", { v, unit });
  const ok = page?.valid;
  const r = ok ? page.r : null, calc = ok ? page.calc : null;
  const rigid = v.type === "rigid";
  return (
    <main>
      <aside>
        <div className="units">Units
          <Button size="xs" className="rounded-full" variant={unit === "mm" ? "default" : "outline"} onClick={() => setUnit("mm")}>mm</Button>
          <Button size="xs" className="rounded-full" variant={unit === "in" ? "default" : "outline"} onClick={() => setUnit("in")}>in</Button>
        </div>
        <fieldset>
          <legend>Shaft</legend>
          <div className="row sel"><label htmlFor="type">Type</label><Pick id="type" value={v.type} onChange={setType} options={[{ value: "rigid", label: "rigid" }, { value: "flex", label: "flex cable" }]} /></div>
          <div className="row sel"><label htmlFor="material">Material<small>{mat.note}</small></label><Pick id="material" value={v.material} onChange={(x) => set("material", x)} options={Object.keys(MATERIALS).map((k) => ({ value: k, label: k }))} /></div>
          <LenField id="dMm" unit={unit} label="Diameter" sub={unit === "mm" ? `mm (1/4" = 6.35, 5/16" = 7.94)` : "in (1/4 = 0.25, 5/16 = 0.3125)"} v={v} set={set} slider={[4, 12]} />
          <LenField id="spanMm" unit={unit} label="Span between bushings" sub={`${unit}, longest unsupported length`} v={v} set={set} slider={[50, 600]} />
          <LenField id="overhangMm" unit={unit} label="Prop overhang" sub={`${unit}, strut bushing to prop centre`} v={v} set={set} slider={[0, 100]} />
          <Field id="propG" label="Prop mass" sub="g" v={v} set={set} step={5} />
          <Field id="driveEff" label="Drive efficiency" sub="rigid ~0.95, flex ~0.90; feeds the speed below" v={v} set={set} step={0.01} slider={[0.8, 1]} />
        </fieldset>
        <fieldset>
          <legend>Loads, motor page defaults</legend>
          <Field id="tSteady" label="Torque, steady" sub="N·m per motor at 72 A pack" v={v} set={set} step={0.1} />
          <Field id="tHump" label="Torque, hump" sub="N·m at 1.5C burst, 10 mph" v={v} set={set} step={0.1} />
          <Field id="tLimit" label="Torque, motor limit" sub="N·m at I_max, the worst the ESC allows" v={v} set={set} step={0.1} />
          <Field id="rpmCruise" label="rpm, cruise" v={v} set={set} step={100} />
          <Field id="rpmMax" label="rpm, highest you'll see" sub="light boat, small prop, full volts" v={v} set={set} step={500} slider={[0, 20000, 500]} />
          <Field id="thrustLbf" label="Thrust per prop" sub="lbf, steady" v={v} set={set} step={0.5} />
        </fieldset>
        <fieldset>
          <legend>Geometry</legend>
          <LenField id="hMotorMm" unit={unit} label="Motor shaft height" sub={`${unit} above the hull bottom at the motor`} v={v} set={set} slider={[0, 150]} />
          <LenField id="runMm" unit={unit} label="Horizontal run" sub={`${unit}, coupling to strut bushing`} v={v} set={set} slider={[200, 1200]} />
          <LenField id="hPropMm" unit={unit} label="Prop centre depth" sub={`${unit} below the hull bottom at the strut`} v={v} set={set} slider={[0, 150]} />
          <LenField id="tubeOutMm" unit={unit} label="Tube beyond the hull" sub={`${unit} the stuffing tube runs on outside, along the shaft`} v={v} set={set} slider={[0, 500]} />
        </fieldset>
        <p className="note">The model is <code>haav/shaft.py</code>, run in your browser; <code>notebooks/shaft.ipynb</code> runs the same code.</p>
      </aside>
      <section className={`out${busy ? " stale" : ""}`}>
        {!page ? <Waiting error={error} /> : !ok ? <p className="note">Fill in every input to see a result.</p> : (
          <>
            <div className="hero">
              <Calc tip={calc["shaft angle"]} below><div className="big">{fmt(r.g.angleDeg)}° shaft</div></Calc>
              <div className="sub">{L(Number(v.dMm), 2)} {rigid ? v.material : "flex cable"} · {L(r.g.lengthM * 1000)} long · tube exits {L(r.g.exitFromMotorM * 1000)} aft of the coupling · <ModelVersion model="shaft" below /></div>
            </div>
            <p>
              {rigid ? (
                <>
                  <Verdict ok={r.tor.hump.sfFatigue >= 2} warn={r.tor.hump.sfFatigue >= 1.3}>torsion: SF {fmt(r.tor.hump.sfFatigue)} at the hump, {fmt(r.tor.limit.sfFatigue)} at the motor limit</Verdict>{" "}
                  <Verdict ok={r.whirlRatio <= WHIRL_MARGIN} warn={r.whirlRatio <= 0.9}>whirl: {v.rpmMax} rpm is {fmt(r.whirlRatio * 100, 0)}% of critical</Verdict>
                </>
              ) : (
                <Verdict ok={r.flexRatio <= 1.2} warn={r.flexRatio <= 2}>steady torque is {fmt(r.flexRatio)}× what a .250&quot; RC cable normally sees; {fmt(r.flexRatioHump)}× at the hump</Verdict>
              )}
            </p>
            <h2>Side view, to scale</h2>
            <ShaftDiagram v={v} g={r.g} gap={r.gap} L={L} propDiaMm={page.propDiaMm} motorMm={page.motorMm} />
            <p className="note">Motor tilted to the shaft line, one straight shaft through the stuffing tube and the hull bottom to the strut and the prop. Red rings are bushings; the gap between the tube&apos;s outboard bushing and the strut is the span that sets whirl, so keep the span input equal to it, run the tube further out, or add a bushing.</p>
            <div className="cols">
              {rigid ? (
                <Table rows={[["Torsion", ""], ["shear at steady", `${fmt(r.tor.steady.tauMPa, 0)} MPa (SF ${fmt(r.tor.steady.sfFatigue)})`], ["shear at hump", `${fmt(r.tor.hump.tauMPa, 0)} MPa (SF ${fmt(r.tor.hump.sfFatigue)})`], ["shear at motor limit", `${fmt(r.tor.limit.tauMPa, 0)} MPa (SF ${fmt(r.tor.limit.sfFatigue)})`], ["fatigue allowable", `${fmt(r.tor.steady.allowFatigue, 0)} MPa (0.25 × UTS)`], ["yield in shear", `${fmt(r.tor.steady.allowYield, 0)} MPa`], ["twist at steady, whole shaft", `${fmt(r.twist)}°`]]} calcs={calc} />
              ) : (
                <Table rows={[["Flex cable", ""], ["RC .250\" reference load", `${RC_FLEX_REF_NM} N·m (26–30 cc gas, ~16k rpm)`], ["your steady torque", `${fmt(v.tSteady)} N·m = ${fmt(r.flexRatio)}×`], ["your hump torque", `${fmt(v.tHump)} N·m = ${fmt(r.flexRatioHump)}×`], ["cable lay", "LH on one side, RH on the other for counter-rotating twins"], ["whirl", "n/a: the tube supports the cable"], ["bend", `radius ≥ ${L(300)}, ≤ 10° total, greased`]]} calcs={calc} />
              )}
              <Table rows={[["Whirl", ""], ["critical, shaft only", `${fmt(r.crit.shaftOnlyRpm, 0)} rpm`], ["critical with the prop", `${fmt(r.crit.rpm, 0)} rpm`], ["your max rpm", `${v.rpmMax} = ${fmt(r.whirlRatio * 100, 0)}% of critical (keep under ${WHIRL_MARGIN * 100}%)`], ["longest span at this rpm", r.maxSpanMm != null ? L(r.maxSpanMm) : "any (0 rpm)"], ["span now", L(Number(v.spanMm))]]} calcs={calc} />
              <Table rows={[["Geometry", ""], ["shaft angle", `${fmt(r.g.angleDeg)}° (the v4 Savitsky run assumes 15°)`], ["shaft length", L(r.g.lengthM * 1000)], ["tube exit, aft of coupling", L(r.g.exitFromMotorM * 1000)], ["tube exit to strut", `${L(n("runMm") - r.g.exitFromMotorM * 1000)} along the bottom`], ["tube end to strut bushing", `${L(r.gap)} along the shaft (span input: ${L(Number(v.spanMm))})`], ["thrust pushing down", `${fmt(r.downLbf)} lbf of ${v.thrustLbf} per prop`], ["thrust needed vs the 15° run", `${fmt((r.thrustVs15 - 1) * 100)}% (angle only, trim not re-run)`]]} calcs={calc} />
              <Table rows={[["Drive loss", ""], ["efficiency used", `${fmt(v.driveEff, 2)} (${fmt((1 - v.driveEff) * 100, 0)}% lost)`], ["top speed, motor page defaults", `${fmt(r.mphThis)} mph`], ["with no drive loss", `${fmt(r.mphNone)} mph`], ["rigid 0.95 vs flex 0.90", `${fmt(r.mphRigid)} vs ${fmt(r.mphFlex)} mph`]]} calcs={calc} />
            </div>
            <h2>Critical speed vs span between bushings ({v.material})</h2>
            <WhirlChart v={v} w={page.whirl} unit={unit} />
            <p className="note">Simply supported uniform shaft, first mode; the prop on its overhang is added by Dunkerley&apos;s rule. A flex cable sits in its tube the whole way, so this chart only matters for rigid.</p>
            <h2>Torque a shaft can carry vs diameter</h2>
            <TorqueChart v={v} t={page.torque} unit={unit} L={L} />
            <p className="note">Infinite-life torsional fatigue at 0.25 × UTS. SF 2 is the line to design to; the motor-limit torque only happens with a stalled prop and a generous ESC setting.</p>
            <h2>Rigid vs flex, in one place</h2>
            <table>
              <thead><tr><th></th><th>Rigid 1/4&quot; shaft</th><th>.250&quot; flex cable</th></tr></thead>
              <tbody>
                <tr><th>what you buy</th><td>precision-ground rod, 10 → 6.35 mm jaw coupling, bronze bushings, lip seals, 1/4&quot;-bore props</td><td>cable (LH + RH), Teflon liner, brass tube, collet coupler, 1/4&quot;-bore props</td></tr>
                <tr><th>what you make</th><td>stuffing tube, strut, inclined motor mount</td><td>tube bend, strut</td></tr>
                <tr><th>torque</th><td>{fmt(r.capacitySf2)} N·m at SF 2 in {v.material}</td><td>unpublished; normal RC load ≈ {RC_FLEX_REF_NM} N·m</td></tr>
                <tr><th>the rule</th><td>bushings every {r.maxSpanMm != null ? L(r.maxSpanMm) : "–"} or less at {v.rpmMax} rpm; motor within ~1° of the shaft line</td><td>bend radius ≥ {L(300)}, ≤ 10° total, match cable lay to rotation</td></tr>
                <tr><th>loss</th><td>3–6% → {fmt(r.mphRigid)} mph</td><td>5–12% → {fmt(r.mphFlex)} mph</td></tr>
                <tr><th>service</th><td>grease fitting, check seals</td><td>pull, clean and re-grease every few outings</td></tr>
              </tbody>
            </table>
          </>
        )}
      </section>
    </main>
  );
}
