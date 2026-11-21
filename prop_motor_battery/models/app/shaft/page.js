"use client";

import { useEffect, useMemo, useState } from "react";
import { evaluate, maxThrust } from "@/lib/model";
import { DATA, DEFAULTS, DEFAULT_MOTOR, MOTOR_DATA, toDesign } from "@/lib/defaults";
import { MATERIALS, RC_FLEX_REF_NM, WHIRL_MARGIN, torsion, torqueCapacityNm, twistDeg, criticalRpm, maxSpanM, shaftLine, thrustFactorVs } from "@/lib/shaft";
import { fmt, Field, Pick, Frame, pathD, Label, Table, Calc, ModelVersion, Button } from "@/app/ui";
import { getPage, setPage, useLoaded } from "@/lib/store";

// ---- the loads come from the motor page's default design: 2 x SSS 56154-V2 12Y, 3.5 x 6.3, 72 A steady, 160 lb ----

const MOTOR_DESIGN = toDesign(DEFAULTS, DATA.motors[DEFAULT_MOTOR]);
const MOTOR_RESULT = evaluate(MOTOR_DESIGN, MOTOR_DATA);
const LOADS = (() => {
  const { motor: m, prop, nMotors, pack, drive } = MOTOR_DESIGN;
  const propD = { ...prop, eta: prop.eta * drive.eff };
  const hump = maxThrust(m, propD, nMotors, 10, pack.burst * pack.Ah, pack);
  const Kt = 60 / (2 * Math.PI * m.Kv);
  return {
    tSteady: +MOTOR_RESULT.op.torque.toFixed(2), tHump: +hump.torque.toFixed(2), tLimit: +(Kt * (m.Imax - m.I0)).toFixed(2),
    rpmCruise: Math.round(MOTOR_RESULT.op.rpm / 100) * 100, thrustLbf: +(MOTOR_RESULT.op.thrustLbf / nMotors).toFixed(1),
  };
})();

const DRIVE_EFF = { rigid: 0.95, flex: 0.9 };
const IN = 25.4;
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

const GEO_DEFAULTS = { hMotorMm: 40, runMm: 700, hPropMm: 60, tubeOutMm: 200 };
// the span between the tube's outboard bushing and the strut bushing, along the shaft
function bushingGapMm(v, g) { return Number(v.runMm) / g.axialFraction - (g.exitFromMotorM * 1000 / g.axialFraction + Number(v.tubeOutMm)); }
const DEFAULT_GAP = bushingGapMm(GEO_DEFAULTS, shaftLine(GEO_DEFAULTS.hMotorMm / 1000, GEO_DEFAULTS.runMm / 1000, GEO_DEFAULTS.hPropMm / 1000));
const SHAFT_DEFAULTS = {
  type: "rigid", material: "17-4PH H900", dMm: 6.35, spanMm: Math.round(DEFAULT_GAP / 10) * 10, overhangMm: 25, propG: 40,
  ...GEO_DEFAULTS, rpmMax: 9000, driveEff: DRIVE_EFF.rigid, ...LOADS,
};
const DIAMETERS = [{ mm: 5, label: "5 mm" }, { mm: 6.35, label: '1/4" (6.35)' }, { mm: 8, label: "8 mm" }, { mm: 10, label: "10 mm" }];
const COLORS = ["#9ec5f5", "#0071e3", "#0a4fb3", "#1d1d1f"];

// ---- side view: motor, coupling, shaft through the stuffing tube and hull bottom, strut, prop. mm, same scale both axes ----

const MOTOR_MM = { len: 115, dia: 56 };          // SSS 56154
const TUBE_IN_MM = 80;                            // how far the stuffing tube reaches inside the hull, along the shaft
const PROP_DIA_MM = MOTOR_DESIGN.prop.D * 25.4;

function ShaftDiagram({ v, g, L }) {
  const hM = Number(v.hMotorMm), run = Number(v.runMm), hP = Number(v.hPropMm), over = Number(v.overhangMm);
  const W = 980, H = 320, pad = 24;
  const x0 = -(MOTOR_MM.len + 120), x1 = run + over + 90;
  const yTop = Math.max(hM + MOTOR_MM.dia / 2, 60) + 50, yBot = -(Math.max(hP + PROP_DIA_MM / 2, 60) + 50);
  const k = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (yTop - yBot));
  const X = (mm) => pad + (mm - x0) * k, Y = (mm) => pad + (yTop - mm) * k;
  const along = (sMm) => [sMm * g.axialFraction, hM - sMm * g.downFraction];       // point sMm along the shaft from the coupling
  const sExit = g.exitFromMotorM * 1000 / g.axialFraction, sStrut = run / g.axialFraction, sProp = sStrut + over;
  const tubeOut = Number(v.tubeOutMm);
  const [tx0, ty0] = along(Math.max(sExit - TUBE_IN_MM, 0)), [tx1, ty1] = along(sExit + tubeOut);
  const [sx, sy] = along(sStrut), [px, py] = along(sProp);
  const gap = bushingGapMm(v, g);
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
      <rect x={X(-MOTOR_MM.len - 12)} y={Y(hM + MOTOR_MM.dia / 2)} width={MOTOR_MM.len * k} height={MOTOR_MM.dia * k} rx={4} fill="#0071e3" transform={`rotate(${g.angleDeg} ${X(0)} ${Y(hM)})`} />
      <text x={X(-MOTOR_MM.len / 2 - 12)} y={Y(hM + MOTOR_MM.dia / 2) - 26} fontSize={11} fill="#0a4fb3" textAnchor="middle">motor, tilted {fmt(g.angleDeg)}°</text>
      <rect x={X(-12)} y={Y(hM + 9)} width={12 * k} height={18 * k} fill="#1d1d1f" transform={`rotate(${g.angleDeg} ${X(0)} ${Y(hM)})`} />
      {/* shaft, tube, strut, prop */}
      <line x1={X(0)} y1={Y(hM)} x2={X(px)} y2={Y(py)} stroke="#1d1d1f" strokeWidth={2.5} />
      <line x1={X(tx0)} y1={Y(ty0)} x2={X(tx1)} y2={Y(ty1)} stroke="#a2845e" strokeWidth={9} strokeLinecap="butt" opacity={0.85} />
      <text x={X((tx0 + tx1) / 2)} y={Y((ty0 + ty1) / 2) - 12} fontSize={11} fill="#6f5533" textAnchor="middle">stuffing tube</text>
      <line x1={X(run)} y1={Y(0)} x2={X(sx)} y2={Y(sy)} stroke="#6e6e73" strokeWidth={6} />
      <text x={X(run) - 8} y={Y(-hP / 2)} fontSize={11} fill="#6e6e73" textAnchor="end">strut</text>
      <ellipse cx={X(px)} cy={Y(py)} rx={4 * k + 2} ry={(PROP_DIA_MM / 2) * k} fill="#30b0c7" opacity={0.85} transform={`rotate(${g.angleDeg} ${X(px)} ${Y(py)})`} />
      <text x={X(px)} y={Y(py - PROP_DIA_MM / 2) + 14} fontSize={11} fill="#30b0c7" textAnchor="middle">prop {MOTOR_DESIGN.prop.D}&quot;</text>
      {/* bushings */}
      {[[tx0, ty0], [tx1, ty1], [sx, sy]].map(([bx, by], i) => <circle key={i} cx={X(bx)} cy={Y(by)} r={5} fill="#fff" stroke="#ff3b30" strokeWidth={2} />)}
      <text x={X((tx1 + sx) / 2)} y={Y((ty1 + sy) / 2) + 26} fontSize={11} fill="#ff3b30" textAnchor="middle" fontWeight={600}>{L(gap)} between bushings{Math.abs(gap - Number(v.spanMm)) > 10 ? ` (span input is ${L(Number(v.spanMm))})` : ""}</text>
      {/* angle arc */}
      <path d={`M ${X(arcR)} ${Y(hM)} A ${arcR * k} ${arcR * k} 0 0 1 ${X(arcEnd[0])} ${Y(arcEnd[1])}`} fill="none" stroke="#30b0c7" strokeWidth={1.5} />
      <line x1={X(0)} x2={X(arcR + 30)} y1={Y(hM)} y2={Y(hM)} stroke="#30b0c7" strokeDasharray="3 3" />
      <text x={X(arcR + 36)} y={Y(hM) + 4} fontSize={12} fill="#30b0c7" fontWeight={600}>{fmt(g.angleDeg)}°</text>
      {/* dimensions */}
      {dim(-MOTOR_MM.len - 40, 0, -MOTOR_MM.len - 40, hM, `${L(hM)} up`, -36, 4)}
      {dim(run + 40, 0, run + 40, -hP, `${L(hP)} down`, 46, 4)}
      {dim(0, yBot + 14, run, yBot + 14, `${L(run)} run`, 0, -6)}
      {dim(g.exitFromMotorM * 1000, 0, g.exitFromMotorM * 1000, yBot + 58, "", 0, 0)}
      <text x={X(g.exitFromMotorM * 1000)} y={Y(yBot + 58) - 6} fontSize={11} fill="#6e6e73" textAnchor="middle">tube exits {L(g.exitFromMotorM * 1000)} aft of the coupling</text>
    </svg>
  );
}

// ---- the arithmetic behind each number, shown on hover ----

function shaftCalcs(v, r, mat, L) {
  const f = (x, k = 2) => Number(x).toFixed(k);
  const d = Number(v.dMm) / 1000, span = Number(v.spanMm) / 1000;
  const J = Math.PI * d ** 4 / 32, I = Math.PI * d ** 4 / 64, mPerM = mat.rho * Math.PI * d * d / 4;
  const E = mat.E * 1e9;
  const shear = (T) => `τ = 16 T / (π d³) = 16 × ${f(T)} / (π × ${f(d * 1000, 2)}e-3³) = ${f(16 * T / (Math.PI * d ** 3) / 1e6, 0)} MPa\nSF = ${f(0.25 * mat.uts, 0)} / ${f(16 * T / (Math.PI * d ** 3) / 1e6, 0)}`;
  const wShaft = (Math.PI / span) ** 2 * Math.sqrt(E * I / mPerM);
  const hM = Number(v.hMotorMm), run = Number(v.runMm), hP = Number(v.hPropMm);
  return {
    "shaft angle": `angle = atan((motor height + prop depth) / run)\n      = atan((${hM} + ${hP}) / ${run}) mm = ${f(r.g.angleDeg, 2)}°`,
    "shear at steady": shear(Number(v.tSteady)),
    "shear at hump": shear(Number(v.tHump)),
    "shear at motor limit": shear(Number(v.tLimit)),
    "fatigue allowable": `0.25 × UTS = 0.25 × ${mat.uts} MPa = ${f(0.25 * mat.uts, 0)} MPa\n(endurance ≈ 0.5 UTS, × 0.577 for shear, × ~0.85 surface and size)`,
    "yield in shear": `0.577 × yield = 0.577 × ${mat.yield} = ${f(0.577 * mat.yield, 0)} MPa`,
    "twist at steady, whole shaft": `θ = T L / (G J),  J = π d⁴ / 32 = ${J.toExponential(3)} m⁴\n  = ${v.tSteady} × ${f(r.g.lengthM, 3)} / (${mat.G}e9 × ${J.toExponential(3)}) = ${f(r.twist, 3)} rad = ${f(r.twist)}°`,
    "critical, shaft only": `ω = (π / L)² √(E I / m)   simply supported, first mode\n  I = π d⁴/64 = ${I.toExponential(3)} m⁴, m = ρ π d²/4 = ${f(mPerM, 3)} kg/m\n  = (π / ${f(span, 3)})² × √(${mat.E}e9 × ${I.toExponential(3)} / ${f(mPerM, 3)}) = ${f(wShaft, 0)} rad/s\nrpm = ω × 60 / 2π = ${f(r.crit.shaftOnlyRpm, 0)}`,
    "critical with the prop": `prop as a tip mass on the overhang: ω_p = √(3 E I / (m a³)), m = ${v.propG} g, a = ${v.overhangMm} mm\nDunkerley: 1/ω² = 1/ω_shaft² + 1/ω_prop² → ${f(r.crit.rpm, 0)} rpm`,
    "your max rpm": `${v.rpmMax} / ${f(r.crit.rpm, 0)} = ${f(r.whirlRatio * 100, 0)}% of critical; design rule: stay under ${WHIRL_MARGIN * 100}%`,
    "longest span at this rpm": `solve ω = (π/L)² √(EI/m) for L with ω = ${v.rpmMax} rpm / ${WHIRL_MARGIN}\nL = π √(√(EI/m) / ω) = ${Number.isFinite(r.maxSpanMm) ? L(r.maxSpanMm) : "–"}`,
    "span now": `the span input; the gap the geometry gives is ${L(r.gap)}`,
    "shaft length": `√(run² + drop²) = √(${run}² + ${hM + hP}²) = ${L(r.g.lengthM * 1000)}`,
    "tube exit, aft of coupling": `run × motor height / (motor height + prop depth) = ${run} × ${hM} / ${hM + hP} = ${L(r.g.exitFromMotorM * 1000)}`,
    "tube exit to strut": `run − exit = ${run} − ${f(r.g.exitFromMotorM * 1000, 0)} mm`,
    "tube end to strut bushing": `run / cos(angle) − (exit / cos(angle) + tube beyond hull)\n= ${run} / cos ${f(r.g.angleDeg, 1)}° − (${f(r.g.exitFromMotorM * 1000, 0)} / cos ${f(r.g.angleDeg, 1)}° + ${v.tubeOutMm}) = ${L(r.gap)}`,
    "thrust pushing down": `T × sin(angle) = ${v.thrustLbf} × sin ${f(r.g.angleDeg, 1)}° = ${f(r.downLbf)} lbf`,
    "thrust needed vs the 15° run": `cos 15° / cos ${f(r.g.angleDeg, 1)}° = ${f(r.thrustVs15, 4)} → ${f((r.thrustVs15 - 1) * 100)}%  (thrust along the shaft for the same horizontal push; trim coupling not re-run)`,
    "efficiency used": `drive efficiency input = ${v.driveEff}; multiplies the prop's design efficiency in the motor model`,
    "top speed, motor page defaults": `motor model run with the motor page defaults and prop η × ${v.driveEff}`,
    "with no drive loss": `same run with drive efficiency 1`,
    "rigid 0.95 vs flex 0.90": `same run at 0.95 and at 0.90`,
    "your steady torque": `${v.tSteady} / ${RC_FLEX_REF_NM} = ${f(r.flexRatio)}×`,
    "your hump torque": `${v.tHump} / ${RC_FLEX_REF_NM} = ${f(r.flexRatioHump)}×`,
  };
}

function Verdict({ ok, warn, children }) { return <span className={`verdict ${ok ? "" : warn ? "warn" : "bad"}`}>{children}</span>; }

function WhirlChart({ v, mat, unit, L }) {
  const cv = unit === "mm" ? 1 : IN;
  const spans = []; for (let s = 50; s <= 600; s += 10) spans.push(s);
  const yMax = 30000;
  const series = DIAMETERS.map((d) => spans.map((s) => [s / cv, Math.min(criticalRpm(d.mm / 1000, s / 1000, mat).rpm, yMax)]));
  const cur = criticalRpm(v.dMm / 1000, v.spanMm / 1000, mat, v.propG / 1000, v.overhangMm / 1000).rpm;
  return (
    <Frame W={980} H={300} pad={{ l: 56, r: 150, t: 12, b: 36 }} xr={[50 / cv, 600 / cv]} yr={[0, yMax]} xt={unit === "mm" ? [100, 200, 300, 400, 500, 600] : [4, 8, 12, 16, 20, 24]} yt={[0, 5000, 10000, 15000, 20000, 25000, 30000]} xl={`span between bushings (${unit})`} yl="first critical speed (rpm)">
      {({ x, y }) => (
        <>
          {series.map((pts, i) => { const at = pts.find((p) => p[1] < [8000, 12500, 17500, 23000][i]) || pts[pts.length - 1]; return <g key={DIAMETERS[i].mm}><path d={pathD(pts, x, y)} fill="none" stroke={COLORS[i]} strokeWidth={2} /><Label x={x(at[0])} y={y(at[1])} text={DIAMETERS[i].label} color={COLORS[i]} dx={8} dy={-2} /></g>; })}
          <line x1={x(50 / cv)} x2={x(600 / cv)} y1={y(v.rpmMax)} y2={y(v.rpmMax)} stroke="#30b0c7" strokeDasharray="5 4" />
          <Label x={x(50 / cv)} y={y(v.rpmMax)} text={`max rpm ${v.rpmMax}`} color="#30b0c7" dy={-5} />
          <line x1={x(50 / cv)} x2={x(600 / cv)} y1={y(v.rpmMax / WHIRL_MARGIN)} y2={y(v.rpmMax / WHIRL_MARGIN)} stroke="#30b0c7" strokeDasharray="2 4" />
          <Label x={x(50 / cv)} y={y(v.rpmMax / WHIRL_MARGIN)} text={`critical must be above ${fmt(v.rpmMax / WHIRL_MARGIN, 0)} (rpm / ${WHIRL_MARGIN})`} color="#30b0c7" dy={-5} />
          <circle cx={x(v.spanMm / cv)} cy={y(Math.min(cur, yMax))} r={7} fill="none" stroke="#ff3b30" strokeWidth={2} />
          <Label x={x(v.spanMm / cv)} y={y(Math.min(cur, yMax))} text={`your shaft, with prop: ${fmt(cur, 0)}`} color="#ff3b30" dx={10} />
        </>
      )}
    </Frame>
  );
}

function TorqueChart({ v, mat, unit, L }) {
  const cv = unit === "mm" ? 1 : IN;
  const ds = []; for (let d = 4; d <= 12; d += 0.25) ds.push(d);
  const yMax = 20;
  const sf2 = ds.map((d) => [d / cv, Math.min(torqueCapacityNm(d / 1000, mat, 2), yMax)]);
  const sf1 = ds.map((d) => [d / cv, Math.min(torqueCapacityNm(d / 1000, mat, 1), yMax)]);
  const loads = [["steady", v.tSteady, "#0071e3"], ["hump", v.tHump, "#0a4fb3"], ["motor limit", v.tLimit, "#ff3b30"]];
  return (
    <Frame W={980} H={280} pad={{ l: 56, r: 150, t: 12, b: 36 }} xr={[4 / cv, 12 / cv]} yr={[0, yMax]} xt={unit === "mm" ? [4, 5, 6, 7, 8, 9, 10, 11, 12] : [0.2, 0.25, 0.3, 0.35, 0.4, 0.45]} yt={[0, 5, 10, 15, 20]} xl={`shaft diameter (${unit})`} yl="torque (N·m)">
      {({ x, y }) => (
        <>
          {[[sf1, "#c7c7cc", "fatigue limit (SF 1)", 1.5, "4 3", 0.55, 4], [sf2, "#1d1d1f", `${v.material}, SF 2`, 2, undefined, 1, 14]].map(([pts, c, text, w, dash, at, dy]) => {
            const top = pts.find((p) => p[1] >= yMax * at) || pts[pts.length - 1];
            return <g key={text}><path d={pathD(pts, x, y)} fill="none" stroke={c} strokeWidth={w} strokeDasharray={dash} /><Label x={x(top[0])} y={y(top[1])} text={text} color={c} dy={dy} /></g>;
          })}
          {loads.map(([name, t, c]) => <g key={name}><line x1={x(4 / cv)} x2={x(12 / cv)} y1={y(t)} y2={y(t)} stroke={c} strokeDasharray="5 4" /><Label x={x(4 / cv)} y={y(t)} text={`${name} ${fmt(t)} N·m`} color={c} dy={-5} /></g>)}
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
  const mat = MATERIALS[v.material];
  const n = (k) => Number(v[k]);
  const valid = ["dMm", "spanMm", "runMm", "tSteady", "tHump", "tLimit"].every((k) => n(k) > 0) && n("rpmMax") >= 0;

  const r = useMemo(() => {
    if (!valid) return null;
    const d = n("dMm") / 1000;
    const g = shaftLine(n("hMotorMm") / 1000, n("runMm") / 1000, n("hPropMm") / 1000);
    const tor = { steady: torsion(n("tSteady"), d, mat), hump: torsion(n("tHump"), d, mat), limit: torsion(n("tLimit"), d, mat) };
    const crit = criticalRpm(d, n("spanMm") / 1000, mat, n("propG") / 1000, n("overhangMm") / 1000);
    const speed = (eff) => evaluate({ ...MOTOR_DESIGN, drive: { ...MOTOR_DESIGN.drive, eff } }, MOTOR_DATA).top.mph;
    return {
      g, gap: bushingGapMm(v, g), tor, crit, twist: twistDeg(n("tSteady"), d, g.lengthM, mat), maxSpanMm: n("rpmMax") > 0 ? maxSpanM(d, n("rpmMax"), mat) * 1000 : Infinity,
      whirlRatio: n("rpmMax") / crit.rpm, flexRatio: n("tSteady") / RC_FLEX_REF_NM, flexRatioHump: n("tHump") / RC_FLEX_REF_NM,
      mphThis: speed(n("driveEff")), mphNone: speed(1), mphRigid: speed(DRIVE_EFF.rigid), mphFlex: speed(DRIVE_EFF.flex),
      downLbf: n("thrustLbf") * g.downFraction, thrustVs15: thrustFactorVs(g.angleDeg),
    };
  }, [v, mat, valid]); // eslint-disable-line react-hooks/exhaustive-deps

  const rigid = v.type === "rigid";
  const calc = r ? shaftCalcs(v, r, mat, L) : null;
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
      </aside>
      <section className="out">
        {!r ? <p className="note">Fill in every input to see a result.</p> : (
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
            <ShaftDiagram v={v} g={r.g} L={L} />
            <p className="note">Motor tilted to the shaft line, one straight shaft through the stuffing tube and the hull bottom to the strut and the prop. Red rings are bushings; the gap between the tube&apos;s outboard bushing and the strut is the span that sets whirl, so keep the span input equal to it, run the tube further out, or add a bushing.</p>
            <div className="cols">
              {rigid ? (
                <Table rows={[["Torsion", ""], ["shear at steady", `${fmt(r.tor.steady.tauMPa, 0)} MPa (SF ${fmt(r.tor.steady.sfFatigue)})`], ["shear at hump", `${fmt(r.tor.hump.tauMPa, 0)} MPa (SF ${fmt(r.tor.hump.sfFatigue)})`], ["shear at motor limit", `${fmt(r.tor.limit.tauMPa, 0)} MPa (SF ${fmt(r.tor.limit.sfFatigue)})`], ["fatigue allowable", `${fmt(r.tor.steady.allowFatigue, 0)} MPa (0.25 × UTS)`], ["yield in shear", `${fmt(r.tor.steady.allowYield, 0)} MPa`], ["twist at steady, whole shaft", `${fmt(r.twist)}°`]]} calcs={calc} />
              ) : (
                <Table rows={[["Flex cable", ""], ["RC .250\" reference load", `${RC_FLEX_REF_NM} N·m (26–30 cc gas, ~16k rpm)`], ["your steady torque", `${fmt(v.tSteady)} N·m = ${fmt(r.flexRatio)}×`], ["your hump torque", `${fmt(v.tHump)} N·m = ${fmt(r.flexRatioHump)}×`], ["cable lay", "LH on one side, RH on the other for counter-rotating twins"], ["whirl", "n/a: the tube supports the cable"], ["bend", `radius ≥ ${L(300)}, ≤ 10° total, greased`]]} calcs={calc} />
              )}
              <Table rows={[["Whirl", ""], ["critical, shaft only", `${fmt(r.crit.shaftOnlyRpm, 0)} rpm`], ["critical with the prop", `${fmt(r.crit.rpm, 0)} rpm`], ["your max rpm", `${v.rpmMax} = ${fmt(r.whirlRatio * 100, 0)}% of critical (keep under ${WHIRL_MARGIN * 100}%)`], ["longest span at this rpm", Number.isFinite(r.maxSpanMm) ? L(r.maxSpanMm) : "any (0 rpm)"], ["span now", L(Number(v.spanMm))]]} calcs={calc} />
              <Table rows={[["Geometry", ""], ["shaft angle", `${fmt(r.g.angleDeg)}° (the v4 Savitsky run assumes 15°)`], ["shaft length", L(r.g.lengthM * 1000)], ["tube exit, aft of coupling", L(r.g.exitFromMotorM * 1000)], ["tube exit to strut", `${L(n("runMm") - r.g.exitFromMotorM * 1000)} along the bottom`], ["tube end to strut bushing", `${L(r.gap)} along the shaft (span input: ${L(Number(v.spanMm))})`], ["thrust pushing down", `${fmt(r.downLbf)} lbf of ${v.thrustLbf} per prop`], ["thrust needed vs the 15° run", `${fmt((r.thrustVs15 - 1) * 100)}% (angle only, trim not re-run)`]]} calcs={calc} />
              <Table rows={[["Drive loss", ""], ["efficiency used", `${fmt(v.driveEff, 2)} (${fmt((1 - v.driveEff) * 100, 0)}% lost)`], ["top speed, motor page defaults", `${fmt(r.mphThis)} mph`], ["with no drive loss", `${fmt(r.mphNone)} mph`], ["rigid 0.95 vs flex 0.90", `${fmt(r.mphRigid)} vs ${fmt(r.mphFlex)} mph`]]} calcs={calc} />
            </div>
            <h2>Critical speed vs span between bushings ({v.material})</h2>
            <WhirlChart v={v} mat={mat} unit={unit} L={L} />
            <p className="note">Simply supported uniform shaft, first mode; the prop on its overhang is added by Dunkerley&apos;s rule. A flex cable sits in its tube the whole way, so this chart only matters for rigid.</p>
            <h2>Torque a shaft can carry vs diameter</h2>
            <TorqueChart v={v} mat={mat} unit={unit} L={L} />
            <p className="note">Infinite-life torsional fatigue at 0.25 × UTS. SF 2 is the line to design to; the motor-limit torque only happens with a stalled prop and a generous ESC setting.</p>
            <h2>Rigid vs flex, in one place</h2>
            <table>
              <thead><tr><th></th><th>Rigid 1/4&quot; shaft</th><th>.250&quot; flex cable</th></tr></thead>
              <tbody>
                <tr><th>what you buy</th><td>precision-ground rod, 10 → 6.35 mm jaw coupling, bronze bushings, lip seals, 1/4&quot;-bore props</td><td>cable (LH + RH), Teflon liner, brass tube, collet coupler, 1/4&quot;-bore props</td></tr>
                <tr><th>what you make</th><td>stuffing tube, strut, inclined motor mount</td><td>tube bend, strut</td></tr>
                <tr><th>torque</th><td>{fmt(torqueCapacityNm(n("dMm") / 1000, mat, 2))} N·m at SF 2 in {v.material}</td><td>unpublished; normal RC load ≈ {RC_FLEX_REF_NM} N·m</td></tr>
                <tr><th>the rule</th><td>bushings every {Number.isFinite(r.maxSpanMm) ? L(r.maxSpanMm) : "–"} or less at {v.rpmMax} rpm; motor within ~1° of the shaft line</td><td>bend radius ≥ {L(300)}, ≤ 10° total, match cable lay to rotation</td></tr>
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
