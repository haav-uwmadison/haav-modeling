// Cooling: where the heat comes from (copper, iron, ESC switching), the water loop that carries it away,
// and what a scoop or a pump can push through that loop. SI inside; the page converts for display.

export const RHO_W = 998;        // kg/m³, water at 20 °C
export const CP_W = 4182;        // J/(kg·K)
export const NU_W = 1.0e-6;      // m²/s, kinematic viscosity at 20 °C
export const G = 9.81;
export const CU_ALPHA = 0.00393; // copper resistance per K above 20 °C

// ---- parts we can buy ----

// ESCs. eff and rTh are estimates to replace with measurements; chan is the water passage through the case.
export const ESCS = [
  { name: "Hobbywing SeaKing 200A HV V4", cont: 200, peak: 1000, cells: "5–14S", g: 386, eff: 0.95, rTh: 0.35, tMax: 100, chanMm: 3, chanM: 0.25, dims: "106 × 51 × 31 mm", note: "sheet: 200 A continuous, 1000 A peak, 5–14S, 386 g, dual water channel for 3 mm ID tube, IP67; thermal protection cuts power around 100 °C" },
];

// ---- heat ----

// One motor at I amps and rpm: copper I²R with the winding hot, plus the no-load loss E·I0 (iron, bearings,
// windage, all lumped into I0 on the sheet) where E = rpm / Kv is the back-EMF.
export function motorLoss(m, I, rpm, rHot = 1) {
  const E = rpm / m.Kv;
  const Pcu = I * I * m.R * rHot;
  const Pfe = E * m.I0;
  return { E, Pcu, Pfe, P: Pcu + Pfe };
}

// One ESC passing V volts and I amps to its motor at efficiency eff: it draws V·I/eff and the difference is heat.
export function escLoss(V, I, eff) { return V * I * (1 / eff - 1); }

// ---- hydraulics of the loop ----

// Head lost pushing Q (m³/s) through one segment: inner diameter d (m), length L (m) and K minor-loss units
// (elbows, barbs, the jackets). Darcy–Weisbach; laminar f = 64/Re, Blasius above 2300.
export function tubeLoss(Q, dM, lenM, K) {
  const A = Math.PI * dM * dM / 4;
  const v = Q / A;
  const Re = v * dM / NU_W;
  const f = Re < 1e-9 ? 0 : Re < 2300 ? 64 / Re : 0.316 / Math.pow(Re, 0.25);
  const hM = (f * lenM / dM + K) * v * v / (2 * G);
  return { A, v, Re, f, hM, dpPa: RHO_W * G * hM };
}

// The whole loop: a list of segments { dM, lenM, K }, losses added up.
export function loopLoss(Q, segs) {
  const parts = segs.map((g) => ({ ...g, ...tubeLoss(Q, g.dM, g.lenM, g.K) }));
  const hM = parts.reduce((a, b) => a + b.hM, 0);
  return { hM, dpPa: RHO_W * G * hM, parts };
}
// the loop can be one segment, a list of them, or a function Q → head (for branches in parallel)
const lossHead = (Q, loop) => (typeof loop === "function" ? loop(Q) : Array.isArray(loop) ? loopLoss(Q, loop).hM : tubeLoss(Q, loop.dM, loop.lenM, loop.K).hM);

// Flow that balances an available head against the loop's loss: bisection on Q.
function flowForHead(hAvailM, tube) {
  if (hAvailM <= 0) return 0;
  let lo = 0, hi = 1e-2;  // 600 L/min is plenty of range
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (lossHead(mid, tube) < hAvailM) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// A ram scoop facing forward at boat speed u recovers cp × u²/2g of head, less the height it has to lift to the outlet.
export function scoopHead(uMps, cp, liftM) { return cp * uMps * uMps / (2 * G) - liftM; }
export function scoopFlow(uMps, cp, liftM, tube) { return flowForHead(scoopHead(uMps, cp, liftM), tube); }

// A small pump drawn as a straight line from shutoff head H0 (m) to free flow Q0 (m³/s): h = H0 (1 − Q/Q0).
// Its operating point is where that line meets the loop's loss curve.
export function pumpPoint(Q0, H0, tube) {
  if (Q0 <= 0 || H0 <= 0) return { Q: 0, hM: 0 };
  let lo = 0, hi = Q0;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (lossHead(mid, tube) < H0 * (1 - mid / Q0)) lo = mid; else hi = mid; }
  const Q = (lo + hi) / 2;
  return { Q, hM: H0 * (1 - Q / Q0) };
}

// Flow (m³/s) that carries P watts away with the water rising dT kelvin: Q = P / (ρ cp ΔT).
export function flowForRise(P, dT) { return P / (RHO_W * CP_W * dT); }

// ---- temperatures ----

// Lumped parts in one coolant branch, in flow order. Each part: { P (W, the heat going in now), C (J/K), R (K/W
// from the hot spot to the coolant) }. Water enters at tIn and warms as it passes each part. The heat a part
// hands to the water is q = (T − tEnter) / (R + 1/(2 ṁ cp)); the 1/(2 ṁ cp) is the water's own rise across
// the part, counted at its mean. Returns per-part coolant-in temperatures and q for the given part temperatures.
function branchExchange(parts, T, Qb, tIn) {
  const mcp = RHO_W * Qb * CP_W;
  const out = [];
  let tEnter = tIn;
  for (let i = 0; i < parts.length; i++) {
    const Reff = parts[i].R + (mcp > 0 ? 1 / (2 * mcp) : Infinity);
    const q = mcp > 0 ? (T[i] - tEnter) / Reff : 0;
    out.push({ tEnter, q, Reff });
    tEnter += mcp > 0 ? q / mcp : 0;
  }
  return out;
}

// Steady state at constant heat: solve part by part down the branch (each part's T only depends on upstream).
export function branchSteady(parts, Qb, tIn) {
  const mcp = RHO_W * Qb * CP_W;
  let tEnter = tIn;
  return parts.map((p) => {
    const Reff = p.R + (mcp > 0 ? 1 / (2 * mcp) : Infinity);
    const T = mcp > 0 ? tEnter + p.P * Reff : Infinity;
    const row = { tEnter, T, Reff, tau: p.C * Reff, tLeave: mcp > 0 ? tEnter + p.P / mcp : Infinity };
    tEnter = row.tLeave;
    return row;
  });
}

// The race: hump heat for the first humpS seconds at flow Qhump, then steady heat at flow Qrun, for raceS in all.
// Parts start at tIn. Also integrates the adiabatic case (no water at all) for the same heat.
export function runRace({ parts, Qhump, Qrun, tIn, humpS, raceS, dt = 0.5 }) {
  const T = parts.map(() => tIn), Ta = parts.map(() => tIn);
  const series = [];
  for (let t = 0; t <= raceS + 1e-9; t += dt) {
    const hump = t < humpS;
    const now = parts.map((p) => ({ ...p, P: hump ? p.Phump : p.P }));
    const ex = branchExchange(now, T, hump ? Qhump : Qrun, tIn);
    if (Math.round(t / dt) % Math.max(1, Math.round(2 / dt)) === 0 || t + dt > raceS) series.push({ t, T: [...T], Ta: [...Ta], tWater: ex.map((e) => e.tEnter) });
    for (let i = 0; i < parts.length; i++) {
      T[i] += dt * (now[i].P - ex[i].q) / parts[i].C;
      Ta[i] += dt * now[i].P / parts[i].C;
    }
  }
  return { series, peak: parts.map((_, i) => Math.max(...series.map((s) => s.T[i]))), end: series[series.length - 1] };
}
