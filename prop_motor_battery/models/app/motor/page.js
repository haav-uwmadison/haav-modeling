"use client";

import { useEffect, useMemo, useState } from "react";
import { evaluate, rankCatalog, topSpeed, maxThrust, thrustRequiredLbf, propCurves, motorCurve, LIMITS, CLOSE } from "@/lib/model";
import { DATA, HULL, DEFAULTS, DEFAULT_MOTOR, MOTOR_FIELDS, pick, toDesign } from "@/lib/defaults";
import { fmt, signed, Field, Pick, Frame, pathD, Label, Table, Calc, ModelVersion, Button } from "@/app/ui";
import { getPage, setPage, useLoaded } from "@/lib/store";

// ---- charts: plain SVG from computed paths ----

// consecutive points that share a limit become one coloured run; runs share their boundary point so the line stays joined
function runsBy(curve, key, val) {
  const runs = [];
  curve.forEach((p, i) => {
    const last = runs[runs.length - 1];
    if (last && last.limit === p[key]) last.pts.push([p.v, val(p)]);
    else runs.push({ limit: p[key], pts: [...(last ? [last.pts[last.pts.length - 1]] : []), [p.v, val(p)]] });
  });
  return runs;
}

function ThrustChart({ r }) {
  const yMax = Math.max(60, ...r.curve.map((p) => Math.max(p.need, Math.min(p.steady, 200)))) * 1.1;
  const clip = (v) => Math.min(v, yMax);
  const steadyRuns = runsBy(r.curve.filter((p) => p.v >= 5), "steadyLimit", (p) => clip(p.steady));
  const burstRuns = runsBy(r.curve.filter((p) => p.v >= 5), "burstLimit", (p) => clip(p.burst));
  const seen = [...new Set([...steadyRuns, ...burstRuns].map((q) => q.limit))];
  const yt = []; for (let v = 0; v <= yMax; v += yMax > 150 ? 50 : 20) yt.push(v);
  const at = (v) => r.curve[Math.round(v * 2)];
  return (
    <Frame W={980} H={340} pad={{ l: 46, r: 150, t: 12, b: 36 }} xr={[0, 45]} yr={[0, yMax]} xt={[0, 5, 10, 15, 20, 25, 30, 35, 40, 45]} yt={yt} xl="boat speed (mph)" yl="lbf">
      {({ x, y }) => (
        <>
          <rect x={x(0)} y={12} width={x(5) - x(0)} height={340 - 12 - 36} fill="#f2f2f7" opacity={0.6} />
          <text x={x(2.5)} y={340 - 36 - 6} textAnchor="middle" fontSize={10} fill="#6e6e73">no model</text>
          {burstRuns.map((q, i) => <path key={`b${i}`} d={pathD(q.pts, x, y)} fill="none" stroke={LIMITS[q.limit].color} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" opacity={0.8} />)}
          {steadyRuns.map((q, i) => <path key={`s${i}`} d={pathD(q.pts, x, y)} fill="none" stroke={LIMITS[q.limit].color} strokeWidth={3} strokeLinejoin="round" />)}
          {steadyRuns.filter((q) => q.pts.length > 4).map((q, i) => { const mid = q.pts[Math.floor(q.pts.length / 2)]; return <Label key={`l${i}`} x={x(mid[0])} y={y(mid[1])} text={LIMITS[q.limit].label} color={LIMITS[q.limit].color} dx={0} dy={-8} anchor="middle" />; })}
          <g fontSize={11}>
            {(() => { const y0 = 340 - 36 - 8 - (seen.length * 16 + 46); return (
              <>
                <text x={x(45) + 6} y={y0} fill="#6e6e73" fontWeight={600}>what limits the props</text>
                {seen.map((k, i) => <g key={k}><line x1={x(45) + 6} x2={x(45) + 24} y1={y0 + 14 + i * 16} y2={y0 + 14 + i * 16} stroke={LIMITS[k].color} strokeWidth={3} /><text x={x(45) + 30} y={y0 + 18 + i * 16} fill={LIMITS[k].color}>{LIMITS[k].label}</text></g>)}
                <text x={x(45) + 6} y={y0 + 22 + seen.length * 16} fill="#6e6e73">solid: steady {fmt(r.steadyA, 0)} A</text>
                <text x={x(45) + 6} y={y0 + 36 + seen.length * 16} fill="#6e6e73">dashed: burst {fmt(r.burstA, 0)} A</text>
              </>
            ); })()}
          </g>
          <path d={pathD(r.curve.map((p) => [p.v, p.need]), x, y)} fill="none" stroke="#1d1d1f" strokeWidth={2} strokeLinejoin="round" />
          <path d={pathD(r.curve.map((p) => [p.v, p.res]), x, y)} fill="none" stroke="#8e8e93" strokeWidth={2} strokeDasharray="4 4" />
          <Label x={x(45)} y={y(at(45).need)} text="thrust required" color="#1d1d1f" />
          <Label x={x(45)} y={y(at(45).res)} text="resistance" color="#8e8e93" dy={14} />
          {r.top.mph > 0 && (
            <>
              <circle cx={x(r.top.mph)} cy={y(r.need)} r={9} fill="none" stroke={LIMITS[r.op.limit].color} strokeWidth={3} />
              <circle cx={x(r.top.mph)} cy={y(r.need)} r={5} fill="#0a4fb3" stroke="#fff" strokeWidth={2} />
              <Label x={x(r.top.mph)} y={y(r.need)} text={`${fmt(r.top.mph)} mph · ${LIMITS[r.op.limit].short} binding`} color={LIMITS[r.op.limit].color} dx={12} dy={-8} />
              {Object.keys(LIMITS).filter((k) => k !== r.op.limit && r.op.use[k] >= CLOSE).map((k, i) => <Label key={k} x={x(r.top.mph)} y={y(r.need)} text={`${LIMITS[k].short} close (${fmt(r.op.use[k] * 100, 0)}%)`} color={LIMITS[k].color} dx={12} dy={6 + i * 13} />)}
            </>
          )}
        </>
      )}
    </Frame>
  );
}

// how close each limit is at every speed on the steady line; the binding one sits at 100%
function HeadroomChart({ r }) {
  const keys = Object.keys(LIMITS);
  const pts = r.curve.filter((p) => p.v >= 5);
  const atTop = r.op.use;
  const order = [...keys].sort((a, b) => atTop[b] - atTop[a]);
  return (
    <Frame W={980} H={230} pad={{ l: 46, r: 180, t: 12, b: 36 }} xr={[0, 45]} yr={[0, 110]} xt={[0, 5, 10, 15, 20, 25, 30, 35, 40, 45]} yt={[0, 25, 50, 75, 100]} xl="boat speed (mph)" yl="% of limit used">
      {({ x, y }) => (
        <>
          <rect x={x(0)} y={12} width={x(5) - x(0)} height={230 - 12 - 36} fill="#f2f2f7" opacity={0.6} />
          <rect x={x(0)} y={y(100)} width={x(45) - x(0)} height={y(CLOSE * 100) - y(100)} fill="#fff8e6" />
          <line x1={x(0)} x2={x(45)} y1={y(100)} y2={y(100)} stroke="#ff3b30" strokeDasharray="5 4" />
          <text x={x(0) + 4} y={y(CLOSE * 100) - 4} fontSize={10} fill="#b25e00">close: over {CLOSE * 100}%</text>
          {keys.map((k) => <path key={k} d={pathD(pts.map((p) => [p.v, Math.min(p.steadyUse[k] * 100, 110)]), x, y)} fill="none" stroke={LIMITS[k].color} strokeWidth={k === r.op.limit ? 3 : 1.5} opacity={k === r.op.limit ? 1 : 0.8} />)}
          {r.top.mph > 0 && <line x1={x(r.top.mph)} x2={x(r.top.mph)} y1={y(0)} y2={y(110)} stroke="#0a4fb3" strokeDasharray="2 4" />}
          {order.map((k, i) => {
            const u = atTop[k], binding = k === r.op.limit, close = !binding && u >= CLOSE;
            return <Label key={k} x={x(45)} y={y(0) - 4 - (order.length - 1 - i) * 15} text={`${LIMITS[k].short} ${fmt(u * 100, 0)}%${binding ? " · binding" : close ? " · close" : ""}`} color={binding || close ? LIMITS[k].color : "#8e8e93"} dy={0} />;
          })}
          <Label x={x(45)} y={y(0) - 4 - order.length * 15 - 4} text="at top speed" color="#6e6e73" />
        </>
      )}
    </Frame>
  );
}

// ---- the motor's power curve at pack volts, and where the prop puts it ----

function MotorCurveChart({ d, r }) {
  const c = motorCurve(d.motor, d.pack, d.nMotors, r.steadyA, r.burstA);
  const kw = (w) => w / 1000;
  const yMax = Math.ceil(kw(c.kneeW) * 1.15);
  const xMax = Math.ceil(c.noLoadRpm / 1000) * 1000;
  const xt = [], yt = [];
  for (let v = 0; v <= xMax; v += 1000) xt.push(v);
  for (let v = 0; v <= yMax; v += yMax > 8 ? 2 : 1) yt.push(v);
  const opW = r.op.shaftW ?? (r.shaftKw * 1000) / d.nMotors;
  const atKnee = c.pts.reduce((a, b) => (Math.abs(b.rpm - c.kneeRpm) < Math.abs(a.rpm - c.kneeRpm) ? b : a));
  return (
    <Frame W={980} H={260} pad={{ l: 46, r: 190, t: 14, b: 36 }} xr={[0, xMax]} yr={[0, yMax]} xt={xt} yt={yt} xl="motor rpm" yl="shaft power per motor (kW)">
      {({ x, y }) => (
        <>
          <path d={pathD(c.pts.map((p) => [p.rpm, kw(p.fullW)]), x, y)} fill="none" stroke="#1d1d1f" strokeWidth={2} />
          <path d={pathD(c.pts.map((p) => [p.rpm, kw(p.burstW)]), x, y)} fill="none" stroke="#0071e3" strokeWidth={1.5} strokeDasharray="5 4" />
          <path d={pathD(c.pts.map((p) => [p.rpm, kw(p.steadyW)]), x, y)} fill="none" stroke="#0071e3" strokeWidth={2.5} />
          <circle cx={x(c.kneeRpm)} cy={y(kw(c.kneeW))} r={4} fill="#1d1d1f" />
          <Label x={x(c.kneeRpm)} y={y(kw(c.kneeW))} text={`knee ${fmt(c.kneeRpm, 0)} rpm · ${fmt(kw(c.kneeW), 1)} kW at ${d.motor.Imax} A`} color="#1d1d1f" dx={-8} dy={-8} anchor="end" />
          {d.motor.maxRpm < xMax && <><line x1={x(d.motor.maxRpm)} x2={x(d.motor.maxRpm)} y1={y(0)} y2={y(yMax)} stroke="#8e8e93" strokeDasharray="2 4" /><Label x={x(d.motor.maxRpm)} y={y(yMax)} text={`max rpm input ${d.motor.maxRpm}`} color="#8e8e93" dy={10} /></>}
          <circle cx={x(r.op.rpm)} cy={y(kw(opW))} r={7} fill="none" stroke="#30b0c7" strokeWidth={2} />
          <Label x={x(r.op.rpm)} y={y(kw(opW))} text={`now: ${fmt(r.op.rpm, 0)} rpm, ${fmt(kw(opW), 2)} kW, ${fmt(r.op.I, 0)} A`} color="#30b0c7" dx={10} dy={16} />
          <Label x={x(xMax)} y={y(kw(atKnee.fullW))} text={`full ${fmt(c.V, 0)} V, ${d.motor.Imax} A motor limit`} color="#1d1d1f" dy={-10} />
          <Label x={x(xMax)} y={y(kw(c.steadyW))} text={`pack steady ${fmt(r.steadyA, 0)} A`} color="#0071e3" dy={4} />
          <Label x={x(xMax)} y={y(kw(c.pts.reduce((a, b) => (b.burstW > a.burstW ? b : a)).burstW))} text={`pack burst ${fmt(r.burstA, 0)} A`} color="#0071e3" dy={-8} />
        </>
      )}
    </Frame>
  );
}

// ---- prop sweeps: the same drive with one prop dimension moved, top speed and steady hump margin ----

function quickProp(d, prop) {
  const steadyA = d.pack.rating * d.pack.Ah * d.pack.derate;
  const propD = { ...prop, eta: prop.eta * d.drive.eff };
  const t = topSpeed(d.motor, prop, d.nMotors, steadyA, d.pack, d.hullTable, d.boat.lb, d.drive);
  let hump = Infinity;
  for (let v = 5; v <= 15; v += 1) hump = Math.min(hump, maxThrust(d.motor, propD, d.nMotors, v, steadyA, d.pack).thrustLbf - thrustRequiredLbf(d.hullTable, d.boat.lb, v, d.drive));
  const op = t.mph > 0 ? maxThrust(d.motor, propD, d.nMotors, t.mph, steadyA, d.pack) : null;
  return { mph: t.mph, hump, rpm: op ? op.rpm : 0, I: op ? op.I : 0 };
}

function range(a, b, step) { const out = []; for (let x = a; x <= b + 1e-9; x += step) out.push(+x.toFixed(4)); return out; }

// top speed and hump margin against one prop dimension; the current value is ringed
function SweepChart({ xs, rows, cur, xl, xt }) {
  const yMax = Math.max(40, ...rows.map((r) => Math.max(r.mph, r.hump))) * 1.1;
  const yt = []; for (let v = 0; v <= yMax; v += 10) yt.push(v);
  const at = rows[xs.findIndex((x) => Math.abs(x - cur) < 1e-6)];
  return (
    <Frame W={480} H={250} pad={{ l: 40, r: 20, t: 14, b: 36 }} xr={[xs[0], xs[xs.length - 1]]} yr={[Math.min(0, ...rows.map((r) => r.hump)) * 1.1, yMax]} xt={xt} yt={yt} xl={xl} yl="mph · lbf">
      {({ x, y }) => (
        <>
          <line x1={x(xs[0])} x2={x(xs[xs.length - 1])} y1={y(0)} y2={y(0)} stroke="#c7c7cc" />
          <path d={pathD(xs.map((v, i) => [v, rows[i].mph]), x, y)} fill="none" stroke="#0a4fb3" strokeWidth={2.5} />
          <path d={pathD(xs.map((v, i) => [v, rows[i].hump]), x, y)} fill="none" stroke="#30b0c7" strokeWidth={2} />
          <Label x={x(xs[xs.length - 1])} y={y(rows[rows.length - 1].mph)} text="top speed" color="#0a4fb3" dx={-4} dy={-8} anchor="end" />
          {(() => { const k = rows.reduce((b, r, i) => (r.hump > rows[b].hump ? i : b), 0); const f = k / (xs.length - 1); return <Label x={x(xs[k])} y={y(rows[k].hump)} text="hump margin, steady" color="#30b0c7" dx={f < 0.2 ? 4 : f > 0.8 ? -4 : 0} dy={-8} anchor={f < 0.2 ? "start" : f > 0.8 ? "end" : "middle"} />; })()}
          {at && <>
            <line x1={x(cur)} x2={x(cur)} y1={y(0)} y2={y(yMax)} stroke="#6e6e73" strokeDasharray="2 4" />
            <circle cx={x(cur)} cy={y(at.mph)} r={5} fill="none" stroke="#0a4fb3" strokeWidth={2} />
            <circle cx={x(cur)} cy={y(at.hump)} r={5} fill="none" stroke="#30b0c7" strokeWidth={2} />
            <Label x={x(cur)} y={y(yMax)} text={`now: ${fmt(at.mph)} mph, +${fmt(at.hump, 0)} lbf, ${fmt(at.rpm, 0)} rpm`} color="#6e6e73" dx={6} dy={10} />
          </>}
        </>
      )}
    </Frame>
  );
}

function PropSweeps({ d }) {
  const pitches = range(3, 10, 0.25), diams = range(2.5, 5.5, 0.125);
  const pd = d.prop.pitch / d.prop.D;
  const byPitch = useMemo(() => pitches.map((p) => quickProp(d, { ...d.prop, pitch: p })), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const byDiam = useMemo(() => diams.map((D) => quickProp(d, { ...d.prop, D, pitch: D * pd })), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const curP = pitches.find((p) => Math.abs(p - d.prop.pitch) < 0.125) ?? d.prop.pitch;
  const curD = diams.find((D) => Math.abs(D - d.prop.D) < 0.0625) ?? d.prop.D;
  return (
    <div className="cols">
      <div><h3>Pitch, at {d.prop.D}&quot; diameter</h3><SweepChart xs={pitches} rows={byPitch} cur={curP} xl="pitch (in)" xt={[3, 4, 5, 6, 7, 8, 9, 10]} /></div>
      <div><h3>Diameter, at pitch/diameter {fmt(pd, 2)}</h3><SweepChart xs={diams} rows={byDiam} cur={curD} xl="diameter (in)" xt={[2.5, 3, 3.5, 4, 4.5, 5, 5.5]} /></div>
    </div>
  );
}

// ---- top speed over the whole pitch x diameter grid; cells that can't clear the hump are marked ----

function PropMap({ d }) {
  const Ds = range(2.5, 5.5, 0.25), PDs = range(1.0, 2.4, 0.1);
  const cells = useMemo(() => PDs.map((pd) => Ds.map((D) => quickProp(d, { ...d.prop, D, pitch: D * pd }))), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const speeds = cells.flat().map((c) => c.mph).filter((v) => v > 0);
  const lo = Math.min(...speeds), hi = Math.max(...speeds);
  const shade = (v) => { const t = hi > lo ? (v - lo) / (hi - lo) : 0.5; const c = ["#f3f8fe", "#e4eefc", "#cfe2fb", "#9ec5f5", "#5ea5ee", "#0071e3", "#0a66d6", "#0a4fb3"]; return c[Math.min(c.length - 1, Math.floor(t * c.length))]; };
  const W = 980, H = 380, pad = { l: 54, r: 150, t: 10, b: 40 };
  const cw = (W - pad.l - pad.r) / Ds.length, ch = (H - pad.t - pad.b) / PDs.length;
  const X = (i) => pad.l + i * cw, Y = (j) => pad.t + (PDs.length - 1 - j) * ch;
  const ci = Ds.findIndex((D) => Math.abs(D - d.prop.D) < 0.125), cj = PDs.findIndex((pd) => Math.abs(pd - d.prop.pitch / d.prop.D) < 0.05);
  const best = cells.flat().reduce((b, c, k) => (c.hump >= 0 && c.mph > (b ? b.c.mph : 0) ? { c, k } : b), null);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`}>
      {PDs.map((pd, j) => Ds.map((D, i) => {
        const c = cells[j][i]; const dark = c.mph > 0 && (c.mph - lo) / Math.max(hi - lo, 1e-9) > 0.6;
        return (
          <g key={`${i}-${j}`}>
            <rect x={X(i)} y={Y(j)} width={cw} height={ch} fill={c.mph > 0 ? shade(c.mph) : "#f2f2f7"} stroke="#fff" />
            {c.mph > 0 && c.hump < 0 && <line x1={X(i) + 3} y1={Y(j) + ch - 3} x2={X(i) + cw - 3} y2={Y(j) + 3} stroke="#ff3b30" strokeWidth={1.5} />}
            <text x={X(i) + cw / 2} y={Y(j) + ch / 2 + 4} textAnchor="middle" fontSize={10} fill={c.mph > 0 ? (dark ? "#fff" : "#1d1d1f") : "#8e8e93"}>{c.mph > 0 ? c.mph.toFixed(1) : "–"}</text>
          </g>
        );
      }))}
      {ci >= 0 && cj >= 0 && <rect x={X(ci)} y={Y(cj)} width={cw} height={ch} fill="none" stroke="#30b0c7" strokeWidth={3} />}
      {best && <rect x={X(best.k % Ds.length)} y={Y(Math.floor(best.k / Ds.length))} width={cw} height={ch} fill="none" stroke="#1d1d1f" strokeWidth={2} strokeDasharray="4 3" />}
      {Ds.map((D, i) => <text key={D} x={X(i) + cw / 2} y={H - pad.b + 16} textAnchor="middle" fontSize={11} fill="#6e6e73">{D}</text>)}
      {PDs.map((pd, j) => <text key={pd} x={pad.l - 6} y={Y(j) + ch / 2 + 4} textAnchor="end" fontSize={11} fill="#6e6e73">{pd.toFixed(1)}</text>)}
      <text x={pad.l + (W - pad.l - pad.r) / 2} y={H - 4} textAnchor="middle" fontSize={12} fill="#1d1d1f">diameter (in)</text>
      <text x={14} y={pad.t + (H - pad.t - pad.b) / 2} textAnchor="middle" fontSize={12} fill="#1d1d1f" transform={`rotate(-90 14 ${pad.t + (H - pad.t - pad.b) / 2})`}>pitch ÷ diameter</text>
      <g fontSize={11}>
        <text x={W - pad.r + 12} y={pad.t + 14} fill="#6e6e73" fontWeight={600}>top speed, mph</text>
        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => <g key={t}><rect x={W - pad.r + 12} y={pad.t + 24 + i * 16} width={14} height={14} fill={shade(lo + t * (hi - lo))} /><text x={W - pad.r + 32} y={pad.t + 35 + i * 16} fill="#6e6e73">{(lo + t * (hi - lo)).toFixed(0)}</text></g>)}
        <rect x={W - pad.r + 12} y={pad.t + 116} width={14} height={14} fill="none" stroke="#30b0c7" strokeWidth={3} /><text x={W - pad.r + 32} y={pad.t + 127} fill="#6e6e73">your prop</text>
        <rect x={W - pad.r + 12} y={pad.t + 136} width={14} height={14} fill="none" stroke="#1d1d1f" strokeWidth={2} strokeDasharray="4 3" /><text x={W - pad.r + 32} y={pad.t + 147} fill="#6e6e73">fastest, clears hump</text>
        <line x1={W - pad.r + 14} y1={pad.t + 168} x2={W - pad.r + 24} y2={pad.t + 158} stroke="#ff3b30" strokeWidth={1.5} /><text x={W - pad.r + 32} y={pad.t + 167} fill="#6e6e73">can&apos;t clear the hump</text>
        <rect x={W - pad.r + 12} y={pad.t + 176} width={14} height={14} fill="#f2f2f7" /><text x={W - pad.r + 32} y={pad.t + 187} fill="#6e6e73">won&apos;t plane</text>
      </g>
    </svg>
  );
}

// ---- the prop's own curves: thrust and torque coefficients and efficiency against advance ratio, with the operating point ----

function PropCurveChart({ d, r }) {
  const { J0, KT0, KQ0 } = propCurves(d.prop);
  const Js = range(0, J0, J0 / 60);
  const KT = (J) => KT0 * Math.max(1 - J / J0, 0), KQ = (J) => KQ0 * Math.max(1 - J / (1.1 * J0), 0.02);
  const eta = (J) => (J * KT(J)) / (2 * Math.PI * KQ(J));
  const yMax = Math.max(KT0, 10 * KQ0, 1) * 1.05;
  const Jd = 0.8 * J0, Jop = r.op.J;
  return (
    <Frame W={980} H={260} pad={{ l: 46, r: 150, t: 12, b: 36 }} xr={[0, J0]} yr={[0, yMax]} xt={range(0, J0, 0.2).map((j) => +j.toFixed(1))} yt={range(0, yMax, 0.2).map((v) => +v.toFixed(1))} xl="advance ratio J = speed ÷ (rev/s × diameter)" yl="coefficient">
      {({ x, y }) => (
        <>
          <path d={pathD(Js.map((J) => [J, KT(J)]), x, y)} fill="none" stroke="#0a4fb3" strokeWidth={2} />
          <path d={pathD(Js.map((J) => [J, 10 * KQ(J)]), x, y)} fill="none" stroke="#8e8e93" strokeWidth={2} />
          <path d={pathD(Js.map((J) => [J, Math.min(eta(J), yMax)]), x, y)} fill="none" stroke="#34c759" strokeWidth={2} />
          <Label x={x(J0 * 0.12)} y={y(KT(J0 * 0.12))} text="K_T, thrust" color="#0a4fb3" dy={-8} />
          <Label x={x(J0 * 0.12)} y={y(10 * KQ(J0 * 0.12))} text="10 × K_Q, torque" color="#8e8e93" dy={-8} />
          {(() => { const k = Js.reduce((b, J) => (eta(J) > eta(b) ? J : b), 0); return <Label x={x(k)} y={y(eta(k))} text="efficiency" color="#34c759" dx={0} dy={-10} anchor="middle" />; })()}
          <line x1={x(Jd)} x2={x(Jd)} y1={y(0)} y2={y(yMax)} stroke="#c7c7cc" strokeDasharray="2 4" />
          <Label x={x(Jd)} y={y(yMax)} text={`design point (80% of pitch speed), η ${d.prop.eta}`} color="#6e6e73" dy={10} />
          <line x1={x(Jop)} x2={x(Jop)} y1={y(0)} y2={y(yMax)} stroke="#30b0c7" strokeDasharray="4 3" />
          <circle cx={x(Jop)} cy={y(eta(Jop))} r={6} fill="#30b0c7" stroke="#fff" strokeWidth={2} />
          <Label x={x(Jop)} y={y(eta(Jop))} text={`at top speed: J ${fmt(Jop, 2)}, η ${fmt(eta(Jop), 2)}, slip ${fmt((1 - Jop / J0) * 100, 0)}%`} color="#30b0c7" dx={10} dy={-8} />
        </>
      )}
    </Frame>
  );
}

function RatingChart({ d }) {
  const Cs = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  const pts = Cs.map((C) => [C, topSpeed(d.motor, d.prop, d.nMotors, C * d.pack.Ah * d.pack.derate, { ...d.pack, rating: C }, d.hullTable, d.boat.lb, d.drive).mph]);
  const cur = pts.find((p) => Math.abs(p[0] - d.pack.rating) < 1e-9);
  return (
    <Frame W={980} H={230} pad={{ l: 46, r: 150, t: 12, b: 36 }} xr={[0.4, 3.1]} yr={[0, 55]} xt={Cs} yt={[0, 10, 20, 30, 40, 50]} xl="pack continuous rating (C), same derate" yl="top speed (mph)">
      {({ x, y }) => (
        <>
          <path d={pathD(pts, x, y)} fill="none" stroke="#0071e3" strokeWidth={2} />
          {pts.map(([C, v]) => (
            <g key={C}>
              <circle cx={x(C)} cy={y(v)} r={3.5} fill="#0071e3" stroke="#fff" strokeWidth={1.5} />
              <text x={x(C)} y={y(v) - 9} textAnchor="middle" fontSize={10} fill="#6e6e73">{(C * d.pack.Ah * d.pack.derate).toFixed(0)} A</text>
            </g>
          ))}
          {cur && <><circle cx={x(cur[0])} cy={y(cur[1])} r={7} fill="none" stroke="#30b0c7" strokeWidth={2} /><Label x={x(cur[0])} y={y(cur[1])} text="now" color="#30b0c7" dx={10} /></>}
          <Label x={x(3.1)} y={y(pts[pts.length - 1][1])} text="same motor and prop" color="#0071e3" />
        </>
      )}
    </Frame>
  );
}

// ---- the page ----

// ---- the arithmetic behind each number on the page, shown on hover ----

function motorCalcs(d, r) {
  const m = d.motor, p = d.prop, pk = d.pack, op = r.op, n = d.nMotors;
  const Kt = 60 / (2 * Math.PI * m.Kv);
  const etaEff = p.eta * d.drive.eff;
  const { J0, KT0, KQ0 } = propCurves({ ...p, eta: etaEff });
  const Dm = p.D * 0.0254, rps = op.rpm / 60, vms = r.top.mph * 0.44704;
  const KT = KT0 * Math.max(1 - op.J / J0, 0), KQ = KQ0 * Math.max(1 - op.J / (1.1 * J0), 0.02);
  const Vcap = Math.min(pk.V, m.Vmax || pk.V);
  const raceH = d.race.miles / Math.max(r.top.mph, 1);
  const hullNeed = r.need - r.appendage;
  const f = (x, k = 2) => Number(x).toFixed(k);
  return {
    "top speed": `top speed = the speed where thrust made = thrust required\n${f(op.thrustLbf, 1)} lbf made = ${f(r.need, 1)} lbf required at ${f(r.top.mph, 1)} mph\n(bisection on speed, 5 to 50 mph; thrust made is the most the drive can give at ${f(r.steadyA, 0)} A)`,
    "limited by": `at this speed the ESC voltage is raised until one limit is hit:\npack ${f(op.use.pack * 100, 0)}%  motor amps ${f(op.use.motor * 100, 0)}%  rpm ${f(op.use.rpm * 100, 0)}%  volts ${f(op.use.volts * 100, 0)}%`,
    "ESC volts": `highest V ≤ ${f(Vcap, 0)} V with pack A ≤ ${f(r.steadyA, 0)} and rpm ≤ ${m.maxRpm}\n→ V = ${f(op.V, 1)} V (bisection on V)`,
    "amps per motor": `I = (V − rpm/Kv) / R\n  = (${f(op.V, 1)} − ${f(op.rpm, 0)}/${m.Kv}) / ${m.R}\n  = ${f(op.I, 1)} A   (limit ${m.Imax} A)`,
    "rpm": `rpm where motor torque = prop torque\nmotor: Q = Kt (I − I0), Kt = 60/(2π·Kv) = 60/(2π·${m.Kv}) = ${f(Kt, 4)} N·m/A\nprop:  Q = K_Q ρ n² D⁵, K_Q(J) = K_Q0 (1 − J/(1.1·J0)) = ${f(KQ0, 4)}×(1 − ${f(op.J)}/(1.1×${f(J0)})) = ${f(KQ, 4)}\n       = ${f(KQ, 4)} × 999 × ${f(rps, 1)}² × ${f(Dm, 4)}⁵ = ${f(op.torque)} N·m\n→ n = ${f(rps, 1)} rev/s = ${f(op.rpm, 0)} rpm (bisection on n)`,
    "knee at pack volts": (() => { const c = motorCurve(m, pk, n, r.steadyA, r.burstA); return `at full ${f(c.V, 0)} V the current is I = (V − rpm/Kv)/R until it hits Imax = ${m.Imax} A:\nknee rpm = Kv (V − Imax R) = ${m.Kv} × (${f(c.V, 0)} − ${m.Imax} × ${m.R}) = ${f(c.kneeRpm, 0)} rpm\ntorque there = Kt (Imax − I0) = ${f(Kt, 4)} × (${m.Imax} − ${m.I0}) = ${f(c.kneeNm)} N·m\npower = ${f(c.kneeNm)} × 2π × ${f(c.kneeRpm, 0)}/60 = ${f(c.kneeW / 1000)} kW per motor, needs ${m.Imax} × ${n} = ${m.Imax * n} A from the pack\nno-load rpm = Kv V = ${f(c.noLoadRpm, 0)}`; })(),
    "torque": `Q = Kt (I − I0) = ${f(Kt, 4)} × (${f(op.I, 1)} − ${m.I0}) = ${f(op.torque)} N·m`,
    "shaft power": `P = Q × 2π × rpm/60 × ${n}\n  = ${f(op.torque)} × 2π × ${f(op.rpm, 0)}/60 × ${n} = ${f(r.shaftKw * 1000, 0)} W`,
    "motor efficiency": `η = shaft W / (V × I) = ${f(op.shaftW, 0)} / (${f(op.V, 1)} × ${f(op.I, 1)}) = ${f(op.eff)}`,
    "advance ratio J": `J = v / (n × D) = ${f(vms)} m/s / (${f(rps, 1)} rev/s × ${f(Dm, 4)} m) = ${f(op.J)}\nJ0 = pitch / D = ${p.pitch} / ${p.D} = ${f(J0)}  (thrust is zero there)`,
    "steady limit": `${pk.rating} C × ${pk.Ah} Ah × ${pk.derate} = ${f(r.steadyA, 1)} A`,
    "draw at top speed": `pack A = ${n} × V × I / (η_esc × V_pack)\n       = ${n} × ${f(op.V, 1)} × ${f(op.I, 1)} / (${pk.escEff} × ${pk.V}) = ${f(op.packAmps, 1)} A\nkW = ${f(op.packAmps, 1)} × ${pk.V} / 1000 = ${f(r.packKw)}`,
    "burst limit": `${pk.burst} C × ${pk.Ah} Ah = ${f(r.burstA, 0)} A`,
    "race uses": `hours = ${d.race.miles} mi / ${f(r.top.mph, 1)} mph = ${f(raceH, 3)} h\nAh = pack A × hours × reserve / usable\n   = ${f(op.packAmps, 1)} × ${f(raceH, 3)} × ${d.race.reserve} / 0.8 = ${f(r.ahRace, 1)} Ah`,
    "full pack at this speed": `min = 60 × 0.8 usable × ${pk.Ah} Ah / ${f(op.packAmps, 1)} A = ${f(r.runtimeMin, 0)} min`,
    "thrust made": `K_T(J) = K_T0 (1 − J/J0) = ${f(KT0, 4)} × (1 − ${f(op.J)}/${f(J0)}) = ${f(KT, 4)}\n  K_T0 = K_T at design / (1 − 0.8) = ${p.KT} / 0.2 = ${f(KT0, 4)}\nT = K_T ρ n² D⁴ = ${f(KT, 4)} × 999 × ${f(rps, 1)}² × ${f(Dm, 4)}⁴ = ${f(op.thrustN, 1)} N per prop\n× ${n} props / 4.448 = ${f(op.thrustLbf, 1)} lbf`,
    "thrust required at speed": `hull table (${d.hull}, Savitsky, ${d.boat.lb} lb, ${f(r.top.mph, 1)} mph): ${f(hullNeed, 1)} lbf along the shaft line\n+ appendages ${d.drive.appendageLbf} × (${f(r.top.mph, 1)}/30)² = ${f(r.appendage, 1)} lbf\n= ${f(r.need, 1)} lbf   (resistance row: same with the hull's resistance column)`,
    "drive loss": `prop η used = η × drive = ${p.eta} × ${d.drive.eff} = ${f(etaEff, 3)}\nK_Q is set from η, so lower η means more torque per lbf of thrust`,
    "hump: required": `max over 5–15 mph of the hull's required thrust (+ appendages) = ${f(r.humpNeed, 1)} lbf`,
    "hump margin, steady": `min over 5–15 mph of (thrust at ${f(r.steadyA, 0)} A − required) = ${f(r.humpMarginSteady, 1)} lbf`,
    "hump margin, burst": `min over 5–15 mph of (thrust at ${f(r.burstA, 0)} A − required) = ${f(r.humpMarginBurst, 1)} lbf`,
    "pitch the speed implies": `pitch = mph × 1056 / (rpm × 0.8)\n      = ${f(r.top.mph, 1)} × 1056 / (${f(op.rpm, 0)} × 0.8) = ${f(r.pitchFromSpeed)} in   (1056 in/min per mph, 20% slip)`,
  };
}

export default function Page() { const loaded = useLoaded(); return <MotorPage key={loaded} />; }

function MotorPage() {
  const saved = getPage("motor");
  const [v, setV] = useState(() => ({ ...DEFAULTS, ...(saved?.v || {}) }));
  const [motorIdx, setMotorIdx] = useState(() => saved?.motorIdx ?? String(DEFAULT_MOTOR));
  useEffect(() => { setPage("motor", { v, motorIdx }); }, [v, motorIdx]);
  const [rank, setRank] = useState(null);
  const [ranking, setRanking] = useState(false);

  const set = (id, val) => { setV((s) => ({ ...s, [id]: val })); if (MOTOR_FIELDS.includes(id)) setMotorIdx("custom"); };
  const chooseMotor = (idx) => { setMotorIdx(idx); if (idx !== "custom") setV((s) => ({ ...s, ...pick(DATA.motors[idx]) })); };

  const hullKey = HULL.versions[v.hull] ? v.hull : "v6";
  const design = useMemo(() => ({ ...toDesign(v, motorIdx === "custom" ? { name: "custom", flag: "" } : { ...DATA.motors[motorIdx] }), hull: hullKey, hullTable: HULL.versions[hullKey].weights }), [v, motorIdx, hullKey]);
  const data = useMemo(() => ({ ...DATA, hull: design.hullTable }), [design.hullTable]);

  const valid = design.motor.Kv > 0 && design.motor.R > 0 && design.prop.D > 0 && design.prop.pitch > 0 && design.pack.V > 0 && design.pack.Ah > 0;
  const r = useMemo(() => (valid ? evaluate(design, data) : null), [design, data, valid]);
  const d = design;
  const calc = r ? motorCalcs(d, r) : null;

  const runRank = () => {
    setRanking(true);
    setTimeout(() => { setRank(rankCatalog(design, data, null)); setRanking(false); }, 30);
  };
  const applyRanked = (row) => { chooseMotor(String(DATA.motors.indexOf(row.motor))); setV((s) => ({ ...s, ...pick(row.motor), D: row.prop.D, pitch: Number(row.prop.pitch.toFixed(2)) })); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return (
    <>
      <main>
        <aside>
          <fieldset>
            <legend>Battery</legend>
            <Field id="packV" label="Pack voltage" sub="nominal, V" v={v} set={set} step={1} />
            <Field id="packAh" label="Capacity" sub="Ah, all packs in parallel" v={v} set={set} step={5} slider={[10, 300]} />
            <Field id="packC" label="Continuous rating" sub="C" v={v} set={set} step={0.1} slider={[0.3, 5]} />
            <Field id="derate" label="Steady derate" sub="fraction of rating you'll hold" v={v} set={set} step={0.05} />
            <Field id="burstC" label="Burst rating" sub="C, seconds only (hump)" v={v} set={set} step={0.1} />
            <Field id="escEff" label="ESC efficiency" v={v} set={set} step={0.01} />
          </fieldset>
          <fieldset>
            <legend>Boat</legend>
            <div className="row sel"><label htmlFor="hull">Hull<small>Savitsky tables by revision</small></label><Pick id="hull" value={hullKey} onChange={(x) => set("hull", x)} options={Object.entries(HULL.versions).map(([k, h]) => ({ value: k, label: `${k} · ${h.dims.thrust_angle_deg}° shaft · ${h.label.match(/\((.*)\)/)[1]}` }))} /></div>
            <Field id="lb" label="All-up weight" sub="lb, Savitsky tables 80–200" v={v} set={set} step={5} slider={[80, 200]} />
            <Field id="miles" label="Race distance" sub="miles" v={v} set={set} step={0.5} />
            <Field id="reserve" label="Energy reserve" sub="× race energy" v={v} set={set} step={0.05} />
          </fieldset>
          <fieldset>
            <legend>Motor</legend>
            <div className="row wide">
              <Pick id="motor" wide value={motorIdx} onChange={chooseMotor} options={[{ value: "custom", label: "custom (type the numbers below)" }, ...DATA.motors.map((m, i) => ({ value: String(i), label: `${m.name} · Kv ${m.Kv} · ${m.Imax} A` }))]} />
            </div>
            <div className="row"><label htmlFor="nMotors">Motors</label><Pick id="nMotors" value={v.nMotors} onChange={(x) => set("nMotors", Number(x))} options={[{ value: "2", label: "2 (twins)" }, { value: "1", label: "1" }]} /></div>
            <Field id="Kv" label="Kv" sub="rpm per volt" v={v} set={set} step={5} slider={[100, 1500]} />
            <Field id="R" label="Resistance" sub="ohm" v={v} set={set} step={0.001} />
            <Field id="I0" label="No-load current" sub="A" v={v} set={set} step={0.1} />
            <Field id="Imax" label="Current limit" sub="A" v={v} set={set} step={5} />
            <Field id="maxRpm" label="Max rpm" v={v} set={set} step={1000} slider={[0, 60000, 500]} />
            <Field id="Vmax" label="Max volts" sub="winding rating" v={v} set={set} step={1} />
          </fieldset>
          <fieldset>
            <legend>Propeller</legend>
            <Field id="D" label="Diameter" sub="in" v={v} set={set} step={0.05} slider={[2, 6]} />
            <Field id="pitch" label="Pitch" sub="in" v={v} set={set} step={0.1} slider={[2, 12]} />
            <Field id="KT" label="K_T at design" sub="thrust coeff. at 80% pitch speed" v={v} set={set} step={0.005} slider={[0.04, 0.25]} />
            <Field id="eta" label="Efficiency at design" v={v} set={set} step={0.01} slider={[0.4, 0.85]} />
          </fieldset>
          <fieldset>
            <legend>Drive</legend>
            <Field id="driveEff" label="Drive efficiency" sub="flex cable, stuffing tube, strut bushings; 1 = none" v={v} set={set} step={0.01} slider={[0.8, 1]} />
            <Field id="appendage" label="Appendage drag" sub="lbf at 30 mph: strut, stub shaft, rudder; scales with v²" v={v} set={set} step={0.5} slider={[0, 12]} />
          </fieldset>
          <p className="note">Hull: Savitsky sweeps of the v4 (15° shaft) and v6 (11° shaft) hulls from hull/hydrodynamics-savitsky, 5–50 mph, interpolated between the 80/100/125/153.6/160/200 lb tables at each hull&apos;s baseline CG. 0–5 mph is a ramp from zero, not a model. Prop: linear K_T(J) to zero at pitch speed; K_Q set so the design point hits the chosen efficiency. Motor sheet: SSS catalog.</p>
        </aside>

        <section className="out">
          {!r ? <p className="note">Fill in every input to see a result.</p> : (
            <>
              <div className="hero">
                <Calc tip={calc["top speed"]} below><div className="big calc-host">{r.top.mph > 0 ? `${fmt(r.top.mph)} mph` : "won't plane"}</div></Calc>
                <div className="sub">{r.top.mph > 0 && `${d.race.miles} mi race in ${fmt(r.raceMin)} min · `}{d.nMotors} × {d.motor.name} · {d.prop.D}&quot; × {d.prop.pitch}&quot; prop · {d.boat.lb} lb · {HULL.versions[d.hull].label.split(" ")[0]} hull · <ModelVersion model="motor" below /></div>
              </div>
              <ul className="warn">{r.warnings.map((w) => <li key={w} className={/can't|over its|won't/.test(w) ? "bad" : ""}>{w}</li>)}</ul>
              <div className="cols">
                <Table rows={[["Motor", ""], ["limited by", `${LIMITS[r.op.limit].label}${Object.keys(LIMITS).filter((k) => k !== r.op.limit && r.op.use[k] >= CLOSE).map((k) => `; ${LIMITS[k].short} close at ${fmt(r.op.use[k] * 100, 0)}%`).join("")}`], ["ESC volts", `${fmt(r.op.V)} V`], ["amps per motor", `${fmt(r.op.I, 0)} A of ${d.motor.Imax}`], ["rpm", fmt(r.op.rpm, 0)], ["knee at pack volts", `${fmt(motorCurve(d.motor, d.pack, d.nMotors, r.steadyA, r.burstA).kneeRpm, 0)} rpm (${fmt(motorCurve(d.motor, d.pack, d.nMotors, r.steadyA, r.burstA).kneeW / 1000, 1)} kW, needs ${d.motor.Imax} A)`], ["torque", `${fmt(r.op.torque, 2)} N·m`], ["shaft power", `${fmt(r.shaftKw, 2)} kW total`], ["motor efficiency", fmt(r.op.eff, 2)], ["advance ratio J", `${fmt(r.op.J, 2)} (zero thrust at ${fmt(d.prop.pitch / d.prop.D, 2)})`]]} calcs={calc} />
                <Table rows={[["Pack", ""], ["steady limit", `${fmt(r.steadyA, 0)} A (${d.pack.rating}C × ${d.pack.Ah} Ah × ${d.pack.derate})`], ["draw at top speed", `${fmt(r.op.packAmps)} A = ${fmt(r.packKw, 2)} kW`], ["burst limit", `${fmt(r.burstA, 0)} A (${d.pack.burst}C)`], ["race uses", `${fmt(r.ahRace, 0)} Ah of ${d.pack.Ah} (with ${d.race.reserve}× reserve, 80% usable)`], ["full pack at this speed", `${fmt(r.runtimeMin, 0)} min`]]} calcs={calc} />
                <Table rows={[["Hull & prop", ""], ["thrust made", `${fmt(r.op.thrustLbf)} lbf`], ["thrust required at speed", `${fmt(r.need)} lbf (resistance ${fmt(r.resistance)}, of which appendages ${fmt(r.appendage)})`], ["drive loss", `${fmt((1 - r.drive.eff) * 100, 0)}% of shaft power`], ["hump: required", `${fmt(r.humpNeed)} lbf (peak, 5–15 mph)`], ["hump margin, steady", `${signed(r.humpMarginSteady)} lbf`], ["hump margin, burst", `${signed(r.humpMarginBurst)} lbf`], ["pitch the speed implies", `${fmt(r.pitchFromSpeed)} in at 80% slip`]]} calcs={calc} />
              </div>
              <h2>Thrust the props can make vs thrust the hull needs</h2>
              <ThrustChart r={r} />
              <h2>How close each limit is, along the steady line</h2>
              <HeadroomChart r={r} />
              <p className="note">Pack amps, motor amps, rpm and ESC volts as a share of their limits at every speed. The thick line is the one binding at top speed; anything in the shaded band is within {fmt((1 - CLOSE) * 100, 0)}% of its own wall and would take over if the binding one were raised.</p>
              <h2>The motor&apos;s power curve at pack volts</h2>
              <MotorCurveChart d={d} r={r} />
              <p className="note">Drawn from the catalog constants: Kv, winding resistance, no-load current and the current limit. Black is the winding at full volts, current-limited: torque is constant up to the knee, then back-EMF takes the current away and power falls to zero at no-load rpm. Blue is what this pack lets through at its steady and burst amps; the ESC lowers the voltage to hold the pack there, so power is nearly flat and the slower the prop turns, the more torque it gets for the same power. The ring is the prop at top speed.</p>
              <h2>Moving one prop dimension</h2>
              <PropSweeps d={d} />
              <p className="note">Left: pitch swept with the diameter held. Right: diameter swept with the pitch-to-diameter ratio held, so the prop keeps its shape. Where the speed line goes flat the pack has capped the power, and the only thing left to trade is hump margin.</p>
              <h2>Top speed across prop sizes</h2>
              <PropMap d={d} />
              <p className="note">Every pitch-to-diameter ratio against every diameter, same motor and pack. Hatched cells plane but can&apos;t get over the hump at steady amps; grey cells never plane. The dashed cell is the fastest prop that still clears the hump.</p>
              <h2>The prop&apos;s own curves</h2>
              <PropCurveChart d={d} r={r} />
              <p className="note">Thrust falls to zero at pitch speed (J = pitch ÷ diameter). The operating point should sit near the design point; far to the left means too much pitch for the speed, far to the right means the prop is unwinding.</p>
              <h2>What the pack&apos;s rating buys</h2>
              <RatingChart d={d} />
            </>
          )}
          <h2>Every SSS winding, best coarse-grid prop <Button size="sm" className="rounded-full" onClick={runRank} disabled={ranking || !valid}>Rank the catalog</Button>
            <span className="progress">{ranking ? "running…" : rank ? `${rank.length} of ${DATA.motors.length} windings can plane the boat at ${fmt(r?.steadyA, 0)} A steady` : ""}</span></h2>
          <p className="note">Same pack, boat and prop coefficients as above; the prop diameter and pitch are searched (3–5 in, P/D 1.3–1.9) for each winding. Click <em>use</em> to load one into the inputs.</p>
          {rank && (
            <div className="rankwrap">
              <table>
                <thead><tr><th>#</th><th>winding</th><th className="n">Kv</th><th className="n">mph</th><th className="n">prop</th><th className="n">V / A</th><th className="n">rpm</th><th className="n">eff</th><th className="n">lb</th><th>note</th><th></th></tr></thead>
                <tbody>
                  {rank.slice(0, 40).map((row, i) => (
                    <tr key={row.motor.name + i}>
                      <td>{i + 1}</td><td>{row.motor.name}</td><td className="n">{row.motor.Kv}</td><td className="n">{fmt(row.mph)}</td><td className="n">{row.prop.D} × {row.prop.pitch.toFixed(1)}</td>
                      <td className="n">{fmt(row.op.V, 0)} / {fmt(row.op.I, 0)}</td><td className="n">{fmt(row.op.rpm, 0)}</td><td className="n">{fmt(row.op.eff, 2)}</td><td className="n">{(row.motor.g / 453.6).toFixed(1)}</td>
                      <td className="note">{row.motor.flag}</td><td><Button variant="outline" size="xs" className="rounded-full" onClick={() => applyRanked(row)}>use</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}

