"use client";

import { useEffect, useMemo, useState } from "react";
import { evaluate, maxThrust } from "@/lib/model";
import { DATA, DEFAULTS, DEFAULT_MOTOR, MOTOR_DATA, toDesign } from "@/lib/defaults";
import { ESCS, motorLoss, escLoss, loopLoss, scoopFlow, scoopHead, pumpPoint, flowForRise, branchSteady, runRace, RHO_W, CP_W } from "@/lib/cooling";
import { fmt, Field, Pick, Frame, pathD, Label, Table, Calc, ModelVersion } from "@/app/ui";
import { getPage, setPage, useLoaded } from "@/lib/store";

// ---- loads from the motor page's default design: top speed at the steady pack limit, the hump at burst ----

const MOTOR_DESIGN = toDesign(DEFAULTS, DATA.motors[DEFAULT_MOTOR]);
const MOTOR_RESULT = evaluate(MOTOR_DESIGN, MOTOR_DATA);
const LOADS = (() => {
  const { motor: m, prop, nMotors, pack, drive } = MOTOR_DESIGN;
  const propD = { ...prop, eta: prop.eta * drive.eff };
  const hump = maxThrust(m, propD, nMotors, 10, pack.burst * pack.Ah, pack);
  const op = MOTOR_RESULT.op;
  return {
    iSteady: +op.I.toFixed(1), vSteady: +op.V.toFixed(1), rpmSteady: Math.round(op.rpm),
    iHump: +hump.I.toFixed(1), vHump: +hump.V.toFixed(1), rpmHump: Math.round(hump.rpm),
    mphTop: +MOTOR_RESULT.top.mph.toFixed(1), raceMin: +MOTOR_RESULT.raceMin.toFixed(1),
    Kv: m.Kv, R: m.R, I0: m.I0, Imax: m.Imax, motorG: m.g,
  };
})();

const ESC_CHAN_K = 2;  // entry and exit of each ESC's water passage
function motorPick(m) { return { Kv: m.Kv, R: m.R, I0: m.I0, Imax: m.Imax, motorG: m.g }; }
function escPick(e) { return { escEff: e.eff, escG: e.g, rEsc: e.rTh, tEscMax: e.tMax, escChanMm: e.chanMm, escChanM: e.chanM }; }
const MOTOR_KEYS = Object.keys(motorPick(DATA.motors[0])), ESC_KEYS = Object.keys(escPick(ESCS[0]));
const MPS = 0.44704, LPM = 60000;
const COOL_DEFAULTS = {
  ...LOADS,
  rHot: 1.25, motorC: 460, rMotor: 0.2, tMotorMax: 100,
  ...escPick(ESCS[0]), escC: 900,
  loop: "series", tIn: 20, dT: 10, tubeMm: 6, tubeM: 2.5, K: 10, liftCm: 10,
  scoopCp: 0.7, pumpQ: 4, pumpH: 3, humpS: 15,
};


function Verdict({ ok, warn, children }) { return <span className={`verdict ${ok ? "" : warn ? "warn" : "bad"}`}>{children}</span>; }

// ---- the model, from the inputs ----

function solve(v) {
  const n = (k) => Number(v[k]);
  const m = { Kv: n("Kv"), R: n("R"), I0: n("I0") };
  const steady = motorLoss(m, n("iSteady"), n("rpmSteady"), n("rHot"));
  const hump = motorLoss(m, n("iHump"), n("rpmHump"), n("rHot"));
  const limit = motorLoss(m, n("Imax"), n("rpmSteady"), n("rHot"));
  const escS = escLoss(n("vSteady"), n("iSteady"), n("escEff"));
  const escH = escLoss(n("vHump"), n("iHump"), n("escEff"));
  const totalS = 2 * steady.P + 2 * escS, totalH = 2 * hump.P + 2 * escH;
  const series = v.loop === "series";
  const branch = series ? 1 : 0.5;  // parallel: each side's branch sees half the flow
  const chan = { name: "ESC passage", dM: n("escChanMm") / 1000, lenM: n("escChanM"), K: ESC_CHAN_K };
  const segs = [{ name: "tube", dM: n("tubeMm") / 1000, lenM: n("tubeM"), K: n("K") }, chan, ...(series ? [{ ...chan, name: "ESC passage 2" }] : [])];
  const tube = (Q) => loopLoss(Q * branch, segs).hM;  // head the whole loop costs at total flow Q
  const lossAt = (Q) => loopLoss(Q * branch, segs);
  const lift = n("liftCm") / 100;
  const Qreq = flowForRise(totalS, n("dT"));
  const reqLoss = lossAt(Qreq);
  const pump = pumpPoint(n("pumpQ") / LPM, n("pumpH"), tube);
  const uHump = 10 * MPS, uTop = n("mphTop") * MPS;
  const scoopHump = scoopFlow(uHump, n("scoopCp"), lift, tube), scoopTop = scoopFlow(uTop, n("scoopCp"), lift, tube);
  const Qhump = Math.max(pump.Q, scoopHump), Qrun = Math.max(pump.Q, scoopTop);
  const esc = { name: "ESC", P: escS, Phump: escH, C: n("escG") / 1000 * n("escC"), R: n("rEsc") };
  const motor = { name: "motor", P: steady.P, Phump: hump.P, C: n("motorG") / 1000 * n("motorC"), R: n("rMotor") };
  const parts = series ? [esc, { ...esc, name: "ESC 2" }, motor, { ...motor, name: "motor 2" }] : [esc, motor];
  const ss = branchSteady(parts, Qrun * branch, n("tIn"));
  const race = runRace({ parts, Qhump: Qhump * branch, Qrun: Qrun * branch, tIn: n("tIn"), humpS: n("humpS"), raceS: n("raceMin") * 60 });
  const iEsc = series ? 1 : 0, iMotor = series ? 3 : 1;  // the hottest of each kind: last in the line
  const scoopCurve = []; for (let mph = 0; mph <= 45; mph += 1) scoopCurve.push([mph, scoopFlow(mph * MPS, n("scoopCp"), lift, tube) * LPM]);
  return { m, steady, hump, limit, escS, escH, totalS, totalH, segs, lossAt, lift, Qreq, reqLoss, pump, uHump, uTop, scoopHump, scoopTop, Qhump, Qrun, parts, branch, ss, race, iEsc, iMotor, scoopCurve, series };
}

// ---- the arithmetic behind each number, on hover ----

function coolingCalcs(v, r) {
  const n = (k) => Number(v[k]);
  const f = (x, k = 1) => Number(x).toFixed(k);
  const mcp = (Q) => RHO_W * Q * CP_W;
  const loss = (name, l, I, rpm) => `${name}: E = rpm / Kv = ${rpm} / ${v.Kv} = ${f(l.E)} V back-EMF\ncopper = I² R × hot = ${I}² × ${v.R} × ${v.rHot} = ${f(l.Pcu, 0)} W\niron etc = E × I0 = ${f(l.E)} × ${v.I0} = ${f(l.Pfe, 0)} W\ntotal ${f(l.P, 0)} W per motor`;
  const escCalc = (V, I, P) => `ESC draws V I / η and passes V I: heat = V I (1/η − 1)\n= ${V} × ${I} × (1/${v.escEff} − 1) = ${f(P, 0)} W per ESC`;
  const head = (l, Q) => [`${r.series ? "" : "each branch carries half: "}${f(Q * r.branch * 1e6, 1)} mL/s through, in order:`, ...l.parts.map((t) => `${t.name}: v = Q/A = ${f(t.v, 2)} m/s, Re = v d/ν = ${f(t.Re, 0)} → f = ${t.Re < 2300 ? "64/Re" : "0.316/Re^0.25"} = ${f(t.f, 4)}\n  h = (f L/d + K) v²/2g = (${f(t.f, 4)} × ${t.lenM}/${t.dM} + ${t.K}) × ${f(t.v, 2)}²/19.62 = ${f(t.hM, 2)} m`), `total ${f(l.hM, 2)} m = ${f(l.dpPa / 1000, 1)} kPa`].join("\n");
  const scoop = (mph, u, Q) => `head = cp u²/2g − lift = ${v.scoopCp} × ${f(u, 2)}²/19.62 − ${f(r.lift, 2)} = ${f(scoopHead(u, n("scoopCp"), r.lift), 2)} m at ${mph} mph\nflow where the loop's loss equals that head (bisection) = ${f(Q * LPM, 2)} L/min`;
  const part = (i) => { const s = r.ss[i], p = r.parts[i]; return `${p.name}: water enters at ${f(s.tEnter)} °C (inlet ${v.tIn} + heat upstream / ṁ cp)\nR_eff = R + 1/(2 ṁ cp) = ${p.R} + 1/(2 × ${f(mcp(r.Qrun * r.branch), 1)}) = ${f(s.Reff, 3)} K/W\nT = ${f(s.tEnter)} + ${f(p.P, 0)} W × ${f(s.Reff, 3)} = ${f(s.T)} °C\nτ = C R_eff = ${f(p.C, 0)} J/K × ${f(s.Reff, 3)} = ${f(s.tau, 0)} s`; };
  const run = `Euler, 0.5 s steps, parts start at ${v.tIn} °C\nfirst ${v.humpS} s: hump heat, flow ${f(r.Qhump * LPM, 2)} L/min (pump ${f(r.pump.Q * LPM, 2)} or scoop at 10 mph ${f(r.scoopHump * LPM, 2)}, whichever is more)\nthen ${f(n("raceMin") * 60 - n("humpS"), 0)} s: steady heat, flow ${f(r.Qrun * LPM, 2)} L/min (pump or scoop at ${v.mphTop} mph ${f(r.scoopTop * LPM, 2)})\n${r.series ? "series: water passes ESC, ESC, motor, motor" : "parallel: each side's ESC then motor on half the flow"}\ndT/dt = (P − (T − T_water_in)/R_eff) / C`;
  const adia = (i) => `no water: C dT/dt = P\nΔT = (${f(r.parts[i].Phump, 0)} × ${v.humpS} + ${f(r.parts[i].P, 0)} × ${f(n("raceMin") * 60 - n("humpS"), 0)}) / ${f(r.parts[i].C, 0)} = ${f(r.race.end.Ta[i] - n("tIn"))} K`;
  return {
    "steady heat": `2 motors × ${f(r.steady.P, 0)} + 2 ESCs × ${f(r.escS, 0)} = ${f(r.totalS, 0)} W at ${v.iSteady} A, ${v.vSteady} V, ${v.rpmSteady} rpm per motor`,
    "copper, per motor": loss("steady", r.steady, v.iSteady, v.rpmSteady),
    "iron and no-load, per motor": loss("steady", r.steady, v.iSteady, v.rpmSteady),
    "per ESC": escCalc(v.vSteady, v.iSteady, r.escS),
    "total, steady": `2 × ${f(r.steady.P, 0)} + 2 × ${f(r.escS, 0)} = ${f(r.totalS, 0)} W`,
    "total, hump": `${loss("hump", r.hump, v.iHump, v.rpmHump)}\n${escCalc(v.vHump, v.iHump, r.escH)}\n2 × ${f(r.hump.P, 0)} + 2 × ${f(r.escH, 0)} = ${f(r.totalH, 0)} W`,
    "if the ESC let I_max through": loss("motor limit", r.limit, v.Imax, v.rpmSteady),
    "flow for the rise": `Q = P / (ρ cp ΔT) = ${f(r.totalS, 0)} / (${RHO_W} × ${CP_W} × ${v.dT}) = ${f(r.Qreq * 1e6, 1)} mL/s = ${f(r.Qreq * LPM, 2)} L/min`,
    "loop loss at that flow": head(r.reqLoss, r.Qreq),
    "scoop at the hump, 10 mph": scoop(10, r.uHump, r.scoopHump),
    "scoop at top speed": scoop(v.mphTop, r.uTop, r.scoopTop),
    "pump, where its line meets the loop": `pump line h = H0 (1 − Q/Q0) = ${v.pumpH} × (1 − Q/${v.pumpQ} L/min)\nloop loss at ${f(r.pump.Q * LPM, 2)} L/min:\n${head(r.lossAt(r.pump.Q), r.pump.Q)}\nboth ${f(r.pump.hM, 2)} m there`,
    "used in the race run": run,
    "water rise, steady": `ΔT = P / (ṁ cp) = ${f(r.totalS, 0)} / (${f(mcp(r.Qrun), 1)}) = ${f(r.totalS / mcp(r.Qrun))} K at ${f(r.Qrun * LPM, 2)} L/min`,
    "ESC, steady state": part(r.iEsc),
    "motor, steady state": part(r.iMotor),
    "ESC time constant": part(r.iEsc),
    "motor time constant": part(r.iMotor),
    "ESC, peak in the race": run,
    "motor, peak in the race": run,
    "ESC with no water": adia(r.iEsc),
    "motor with no water": adia(r.iMotor),
    "pump the loop needs": `the flow for a ${v.dT} K rise, ${f(r.Qreq * LPM, 2)} L/min, at the head the loop costs there, ${f(r.reqLoss.hM, 2)} m\n(pumps are sold by free flow and shutoff head; this is the point the curve has to pass above)`,
  };
}

// ---- charts ----

// push labels apart vertically so none overlap (13 px apart, keeping their order)
function spread(labels, gap = 13) {
  const out = [...labels].sort((a, b) => a.y - b.y).map((l) => ({ ...l }));
  for (let i = 1; i < out.length; i++) if (out[i].y - out[i - 1].y < gap) out[i].y = out[i - 1].y + gap;
  for (let i = out.length - 2; i >= 0; i--) if (out[i + 1].y - out[i].y < gap) out[i].y = out[i + 1].y - gap;
  return out;
}

function FlowChart({ v, r }) {
  const yMax = Math.max(4, Math.ceil(Math.max(r.scoopCurve[45][1], r.pump.Q * LPM, r.Qreq * LPM) * 1.15));
  const yt = []; for (let y = 0; y <= yMax; y += yMax > 8 ? 2 : 1) yt.push(y);
  return (
    <Frame W={980} H={240} pad={{ l: 46, r: 180, t: 12, b: 36 }} xr={[0, 45]} yr={[0, yMax]} xt={[0, 5, 10, 15, 20, 25, 30, 35, 40, 45]} yt={yt} xl="boat speed (mph)" yl="water flow (L/min)">
      {({ x, y }) => (
        <>
          <path d={pathD(r.scoopCurve, x, y)} fill="none" stroke="#0071e3" strokeWidth={2} />
          <Label x={x(45)} y={y(r.scoopCurve[45][1])} text={`scoop, cp ${v.scoopCp}`} color="#0071e3" />
          <line x1={x(0)} x2={x(45)} y1={y(r.pump.Q * LPM)} y2={y(r.pump.Q * LPM)} stroke="#1d1d1f" strokeDasharray="5 4" />
          <Label x={x(45)} y={y(r.pump.Q * LPM)} text={`pump ${fmt(r.pump.Q * LPM, 2)} L/min`} color="#1d1d1f" />
          <line x1={x(0)} x2={x(45)} y1={y(r.Qreq * LPM)} y2={y(r.Qreq * LPM)} stroke="#ff3b30" strokeDasharray="2 4" />
          <Label x={x(45)} y={y(r.Qreq * LPM)} text={`needed for a ${v.dT} K rise: ${fmt(r.Qreq * LPM, 2)}`} color="#ff3b30" />
          {[[10, r.scoopHump, "hump"], [Number(v.mphTop), r.scoopTop, "top speed"]].map(([mph, Q, t]) => <g key={t}><circle cx={x(mph)} cy={y(Q * LPM)} r={4} fill="#0071e3" /><Label x={x(mph)} y={y(Q * LPM)} text={`${t} ${fmt(Q * LPM, 2)}`} color="#0071e3" dx={8} dy={14} /></g>)}
        </>
      )}
    </Frame>
  );
}

function TempChart({ v, r }) {
  const s = r.race.series;
  const tEnd = s[s.length - 1].t;
  const yMax = Math.ceil(Math.max(Number(v.tMotorMax), Number(v.tEscMax), ...s.map((p) => Math.max(p.Ta[r.iMotor], p.Ta[r.iEsc]))) / 20) * 20 + 20;
  const yt = []; for (let y = 0; y <= yMax; y += 20) yt.push(y);
  const xMax = Math.ceil(tEnd / 60) * 60;
  const xt = []; for (let t = 0; t <= xMax; t += 60) xt.push(t);
  return (
    <Frame W={980} H={300} pad={{ l: 46, r: 190, t: 12, b: 36 }} xr={[0, xMax]} yr={[0, yMax]} xt={xt} yt={yt} xl="seconds into the race" yl="°C">
      {({ x, y }) => {
        const P = (key, i) => pathD(s.map((p) => [p.t, Math.min(p[key][i], yMax)]), x, y);
        const at = (key, i) => Math.min(s[s.length - 1][key][i], yMax);
        return (
          <>
            <rect x={x(0)} y={12} width={x(Number(v.humpS)) - x(0)} height={300 - 12 - 36} fill="#f2f2f7" opacity={0.7} />
            <text x={x(0) + 4} y={22} fontSize={10} fill="#6e6e73">hump</text>
            <line x1={x(0)} x2={x(xMax)} y1={y(Number(v.tMotorMax))} y2={y(Number(v.tMotorMax))} stroke="#ff3b30" strokeDasharray="5 4" />
            <Label x={x(0)} y={y(Number(v.tMotorMax))} text={`motor limit ${v.tMotorMax} °C`} color="#ff3b30" dy={-5} />
            <line x1={x(0)} x2={x(xMax)} y1={y(Number(v.tEscMax))} y2={y(Number(v.tEscMax))} stroke="#b25e00" strokeDasharray="5 4" />
            <Label x={x(0)} y={y(Number(v.tEscMax))} text={`ESC limit ${v.tEscMax} °C`} color="#b25e00" dy={-5} />
            <path d={P("Ta", r.iMotor)} fill="none" stroke="#0a4fb3" strokeWidth={1.5} strokeDasharray="4 3" opacity={0.7} />
            <path d={P("Ta", r.iEsc)} fill="none" stroke="#30b0c7" strokeWidth={1.5} strokeDasharray="4 3" opacity={0.7} />
            <path d={P("T", r.iMotor)} fill="none" stroke="#0a4fb3" strokeWidth={2.5} />
            <path d={P("T", r.iEsc)} fill="none" stroke="#30b0c7" strokeWidth={2.5} />
            <path d={P("tWater", r.iMotor)} fill="none" stroke="#8e8e93" strokeWidth={1.5} />
            {spread([
              { y: y(at("T", r.iMotor)), text: `motor ${fmt(at("T", r.iMotor), 0)} °C`, color: "#0a4fb3" },
              { y: y(at("T", r.iEsc)), text: `ESC ${fmt(at("T", r.iEsc), 0)} °C`, color: "#30b0c7" },
              { y: y(at("tWater", r.iMotor)), text: "water into the motor", color: "#8e8e93" },
              { y: y(at("Ta", r.iMotor)), text: `no water, motor ${fmt(s[s.length - 1].Ta[r.iMotor], 0)}`, color: "#0a4fb3" },
              { y: y(at("Ta", r.iEsc)), text: `no water, ESC ${fmt(s[s.length - 1].Ta[r.iEsc], 0)}`, color: "#30b0c7" },
            ]).map((l) => <Label key={l.text} x={x(xMax)} y={l.y} text={l.text} color={l.color} />)}
          </>
        );
      }}
    </Frame>
  );
}

// ---- the page ----

export default function Cooling() { const loaded = useLoaded(); return <CoolingPage key={loaded} />; }

function CoolingPage() {
  const saved = getPage("cooling");
  const [v, setV] = useState(() => ({ ...COOL_DEFAULTS, ...(saved?.v || {}) }));
  const [motorIdx, setMotorIdx] = useState(() => saved?.motorIdx ?? String(DEFAULT_MOTOR));
  const [escIdx, setEscIdx] = useState(() => saved?.escIdx ?? "0");
  useEffect(() => { setPage("cooling", { v, motorIdx, escIdx }); }, [v, motorIdx, escIdx]);
  const set = (id, val) => { setV((s) => ({ ...s, [id]: val })); if (MOTOR_KEYS.includes(id)) setMotorIdx("custom"); if (ESC_KEYS.includes(id)) setEscIdx("custom"); };
  const chooseMotor = (idx) => { setMotorIdx(idx); if (idx !== "custom") setV((s) => ({ ...s, ...motorPick(DATA.motors[idx]) })); };
  const chooseEsc = (idx) => { setEscIdx(idx); if (idx !== "custom") setV((s) => ({ ...s, ...escPick(ESCS[idx]) })); };
  const escNote = escIdx !== "custom" && ESCS[escIdx] ? ESCS[escIdx].note : "typed numbers";
  const n = (k) => Number(v[k]);
  const valid = ["iSteady", "vSteady", "rpmSteady", "iHump", "vHump", "rpmHump", "Kv", "R", "motorG", "motorC", "rMotor", "escG", "escC", "rEsc", "escChanMm", "escChanM", "dT", "tubeMm", "tubeM", "raceMin", "mphTop"].every((k) => n(k) > 0) && n("escEff") > 0 && n("escEff") <= 1 && n("K") >= 0 && n("humpS") >= 0 && n("pumpQ") >= 0 && n("pumpH") >= 0;
  const r = useMemo(() => (valid ? solve(v) : null), [v, valid]);
  const calc = r ? coolingCalcs(v, r) : null;
  const motorPeak = r && r.race.peak[r.iMotor], escPeak = r && r.race.peak[r.iEsc];
  return (
    <main>
      <aside>
        <fieldset>
          <legend>Loads, motor page defaults</legend>
          <Field id="iSteady" label="Amps per motor, steady" sub="at top speed, 72 A pack" v={v} set={set} step={1} />
          <Field id="vSteady" label="Motor volts, steady" sub="what the ESC passes" v={v} set={set} step={0.5} />
          <Field id="rpmSteady" label="rpm, steady" v={v} set={set} step={100} />
          <Field id="iHump" label="Amps per motor, hump" sub="10 mph at 1.5C burst" v={v} set={set} step={1} />
          <Field id="vHump" label="Motor volts, hump" v={v} set={set} step={0.5} />
          <Field id="rpmHump" label="rpm, hump" v={v} set={set} step={100} />
          <Field id="mphTop" label="Top speed" sub="mph, for the scoop" v={v} set={set} step={0.5} />
          <Field id="raceMin" label="Race" sub="minutes" v={v} set={set} step={0.1} slider={[1, 15, 0.1]} />
          <Field id="humpS" label="Time at the hump" sub="seconds at burst amps, at the start" v={v} set={set} step={5} slider={[0, 120, 5]} />
        </fieldset>
        <fieldset>
          <legend>Motor</legend>
          <div className="row wide"><Pick id="motorPick" value={motorIdx} onChange={chooseMotor} options={[{ value: "custom", label: "custom (type the numbers below)" }, ...DATA.motors.map((m, i) => ({ value: String(i), label: `${m.name} · Kv ${m.Kv} · ${m.Imax} A` }))]} /></div>
          <Field id="R" label="Resistance" sub="ohm at 20 °C, sheet" v={v} set={set} step={0.001} />
          <Field id="I0" label="No-load current" sub="A" v={v} set={set} step={0.1} />
          <Field id="Kv" label="Kv" sub="rpm per volt" v={v} set={set} step={1} />
          <Field id="Imax" label="Current limit" sub="A, the worst the ESC allows" v={v} set={set} step={1} />
          <Field id="rHot" label="Winding R multiplier, hot" sub="copper +0.39%/°C: 1.25 ≈ 85 °C" v={v} set={set} step={0.05} slider={[1, 1.5, 0.05]} />
          <Field id="motorG" label="Mass" sub="g" v={v} set={set} step={10} />
          <Field id="motorC" label="Specific heat" sub="J/(kg·K); steel 460, copper 385, aluminium 900" v={v} set={set} step={10} />
          <Field id="rMotor" label="R, winding to water" sub="K/W through the jacket; estimate, measure it" v={v} set={set} step={0.05} slider={[0.05, 1, 0.05]} />
          <Field id="tMotorMax" label="Limit" sub="°C: N magnets 80, H magnets 120" v={v} set={set} step={5} />
        </fieldset>
        <fieldset>
          <legend>ESC, each</legend>
          <div className="row wide"><label htmlFor="escPick"><small>{escNote}</small></label><Pick id="escPick" value={escIdx} onChange={chooseEsc} options={[{ value: "custom", label: "custom (type the numbers below)" }, ...ESCS.map((e, i) => ({ value: String(i), label: `${e.name} · ${e.cont} A` }))]} /></div>
          <Field id="escEff" label="Efficiency" sub="not on the sheet; 0.95 is the motor page's guess" v={v} set={set} step={0.01} slider={[0.85, 1, 0.01]} />
          <Field id="escG" label="Mass" sub="g, sheet" v={v} set={set} step={10} />
          <Field id="escChanMm" label="Water passage bore" sub="mm; the sheet's tube size" v={v} set={set} step={0.5} slider={[2, 8, 0.5]} />
          <Field id="escChanM" label="Water passage length" sub="m through the case, both channels" v={v} set={set} step={0.05} />
          <Field id="escC" label="Specific heat" sub="J/(kg·K)" v={v} set={set} step={10} />
          <Field id="rEsc" label="R, FETs to water" sub="K/W through the plate; estimate" v={v} set={set} step={0.05} slider={[0.05, 1, 0.05]} />
          <Field id="tEscMax" label="Limit" sub="°C, where its thermal protection cuts back" v={v} set={set} step={5} />
        </fieldset>
        <fieldset>
          <legend>Water loop</legend>
          <div className="row sel"><label htmlFor="loop">Plumbing</label><Pick id="loop" value={v.loop} onChange={(x) => set("loop", x)} options={[{ value: "series", label: "series: ESC, ESC, motor, motor" }, { value: "parallel", label: "parallel: one loop per side" }]} /></div>
          <Field id="tIn" label="Water in" sub="°C, the lake" v={v} set={set} step={1} slider={[0, 35, 1]} />
          <Field id="dT" label="Allowed rise" sub="K, water in to out; sets the flow asked for" v={v} set={set} step={1} slider={[2, 30, 1]} />
          <Field id="tubeMm" label="Tube bore" sub="mm" v={v} set={set} step={0.5} slider={[3, 12, 0.5]} />
          <Field id="tubeM" label="Tube length" sub="m, the whole loop" v={v} set={set} step={0.1} slider={[0.5, 6, 0.1]} />
          <Field id="K" label="Fittings and jackets" sub="minor-loss units, about 1 each; the ESC passages are counted on their own" v={v} set={set} step={1} slider={[0, 30, 1]} />
          <Field id="liftCm" label="Outlet above waterline" sub="cm" v={v} set={set} step={1} />
        </fieldset>
        <fieldset>
          <legend>Scoop and pump</legend>
          <Field id="scoopCp" label="Scoop recovery" sub="fraction of ½ρu² it keeps; 0.5–0.8" v={v} set={set} step={0.05} slider={[0, 1, 0.05]} />
          <Field id="pumpQ" label="Pump free flow" sub="L/min at no head; 0 for no pump" v={v} set={set} step={0.5} slider={[0, 15, 0.5]} />
          <Field id="pumpH" label="Pump shutoff head" sub="m" v={v} set={set} step={0.5} slider={[0, 10, 0.5]} />
        </fieldset>
        <p className="note">Loads are the motor page&apos;s default design at its steady and burst pack limits. Heat is I²R with the winding hot plus the sheet&apos;s no-load current times back-EMF; the ESC&apos;s is its efficiency gap. Water is one lumped node per part, in flow order. The two thermal resistances are the guesses that matter most: put a thermocouple on a jacket and replace them.</p>
      </aside>
      <section className="out">
        {!r ? <p className="note">Fill in every input to see a result.</p> : (
          <>
            <div className="hero">
              <Calc tip={calc["steady heat"]} below><div className="big">{fmt(r.totalS, 0)} W</div></Calc>
              <div className="sub">of heat at the steady limit · {fmt(r.totalH, 0)} W at the hump · 2 × {fmt(r.steady.P, 0)} W motors, 2 × {fmt(r.escS, 0)} W ESCs · <ModelVersion model="cooling" below /></div>
            </div>
            <p>
              <Verdict ok={motorPeak <= n("tMotorMax") - 10} warn={motorPeak <= n("tMotorMax")}>motor peaks at {fmt(motorPeak, 0)} °C of {v.tMotorMax}</Verdict>{" "}
              <Verdict ok={escPeak <= n("tEscMax") - 10} warn={escPeak <= n("tEscMax")}>ESC peaks at {fmt(escPeak, 0)} °C of {v.tEscMax}</Verdict>{" "}
              <Verdict ok={r.Qhump >= r.Qreq} warn={r.Qhump >= r.Qreq * 0.7}>{fmt(r.Qhump * LPM, 2)} L/min at the hump, {fmt(r.Qreq * LPM, 2)} asked for</Verdict>
            </p>
            <div className="cols">
              <Table rows={[["Heat", ""], ["copper, per motor", `${fmt(r.steady.Pcu, 0)} W`], ["iron and no-load, per motor", `${fmt(r.steady.Pfe, 0)} W`], ["per ESC", `${fmt(r.escS, 0)} W`], ["total, steady", `${fmt(r.totalS, 0)} W`], ["total, hump", `${fmt(r.totalH, 0)} W (${fmt(r.hump.P, 0)} per motor)`], ["if the ESC let I_max through", `${fmt(r.limit.P, 0)} W per motor`]]} calcs={calc} />
              <Table rows={[["Water", ""], ["flow for the rise", `${fmt(r.Qreq * LPM, 2)} L/min for ${v.dT} K`], ["loop loss at that flow", `${fmt(r.reqLoss.hM, 2)} m, ${fmt(r.reqLoss.dpPa / 1000, 1)} kPa`], ["scoop at the hump, 10 mph", `${fmt(r.scoopHump * LPM, 2)} L/min`], ["scoop at top speed", `${fmt(r.scoopTop * LPM, 2)} L/min at ${v.mphTop} mph`], ["pump, where its line meets the loop", n("pumpQ") > 0 ? `${fmt(r.pump.Q * LPM, 2)} L/min at ${fmt(r.pump.hM, 2)} m` : "no pump"], ["used in the race run", `${fmt(r.Qhump * LPM, 2)} then ${fmt(r.Qrun * LPM, 2)} L/min`], ["water rise, steady", `${fmt(r.totalS / (RHO_W * r.Qrun * CP_W))} K`], ["pump the loop needs", `≥ ${fmt(r.Qreq * LPM, 2)} L/min at ≥ ${fmt(r.reqLoss.hM, 2)} m (${fmt(r.reqLoss.dpPa / 1000, 1)} kPa)`]]} calcs={calc} />
              <Table rows={[["Temperatures", ""], ["ESC, steady state", `${fmt(r.ss[r.iEsc].T, 0)} °C`], ["motor, steady state", `${fmt(r.ss[r.iMotor].T, 0)} °C`], ["ESC time constant", `${fmt(r.ss[r.iEsc].tau, 0)} s`], ["motor time constant", `${fmt(r.ss[r.iMotor].tau, 0)} s`], ["ESC, peak in the race", `${fmt(escPeak, 0)} °C`], ["motor, peak in the race", `${fmt(motorPeak, 0)} °C`], ["ESC with no water", `${fmt(r.race.end.Ta[r.iEsc], 0)} °C at the end`], ["motor with no water", `${fmt(r.race.end.Ta[r.iMotor], 0)} °C at the end`]]} calcs={calc} />
            </div>
            <h2>Temperatures through the race</h2>
            <TempChart v={v} r={r} />
            <p className="note">Hottest part of each kind, last in the water&apos;s path. Solid lines have water at the flow the scoop or pump gives at that moment; dashed lines are the same heat with no water at all. The grey band is the hump at burst amps. The race is shorter than the motor&apos;s time constant, so the peak sits well under the steady state: thermal mass is doing part of the cooling.</p>
            <h2>What the scoop pushes through the loop</h2>
            <FlowChart v={v} r={r} />
            <p className="note">Ram head is scoop recovery × u²/2g less the lift to the outlet; the flow is where that head equals the loop&apos;s loss: friction in the tube, the fittings and jackets, and the ESCs&apos; own 3 mm passages, which cost more than everything else together. The pump is drawn at its operating point in the same loop. Below the red line the water warms more than the allowed rise; above it the thermal resistances, not the flow, set the temperatures.</p>
          </>
        )}
      </section>
    </main>
  );
}
