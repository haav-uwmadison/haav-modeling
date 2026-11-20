// The boat model, ported from prop_motor_battery/willmarley.ipynb (section 8.8) and hump.ipynb.
// Pure functions, no DOM: app/page.js uses it, and `npm test` checks it against the notebooks.

const RHO = 999.0;          // water, kg/m^3
const M_PER_IN = 0.0254;
const N_PER_LBF = 4.4482;
const MPS_PER_MPH = 0.44704;
const PITCH_UNITS = 1056;   // in/min per mph
const SLIP_DESIGN = 0.8;    // the prop's design point: 80% of pitch speed
const APPENDAGE_REF_MPH = 30; // appendage drag is given at this speed and scales with v^2

// ---- drive: flex cable + stuffing tube + strut bushings lose shaft power; strut, stub shaft and rudder add drag ----
// drive = { eff, appendageLbf }. eff multiplies the power that reaches the water; appendageLbf is the drag of
// everything hanging under the hull at APPENDAGE_REF_MPH. Neither is in the Savitsky tables.

const NO_DRIVE = { eff: 1, appendageLbf: 0 };
function appendageLbf(drive, vMph) { return (drive?.appendageLbf || 0) * Math.pow(vMph / APPENDAGE_REF_MPH, 2); }
function propWithDrive(prop, drive) { return { ...prop, eta: prop.eta * (drive?.eff ?? 1) }; }

// ---- hull: Savitsky tables at fixed weights, interpolated in speed and in weight ----

function hullTableAt(hull, lb) {
  const weights = Object.keys(hull).map(Number).sort((a, b) => a - b);
  if (lb <= weights[0]) return { lo: weights[0], hi: weights[0], f: 0 };
  if (lb >= weights[weights.length - 1]) { const w = weights[weights.length - 1]; return { lo: w, hi: w, f: 0 }; }
  for (let i = 0; i < weights.length - 1; i++) {
    if (lb >= weights[i] && lb <= weights[i + 1]) return { lo: weights[i], hi: weights[i + 1], f: (lb - weights[i]) / (weights[i + 1] - weights[i]) };
  }
}

function interp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 0; while (xs[i + 1] < x) i++;
  const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return ys[i] + t * (ys[i + 1] - ys[i]);
}

// column: 1 resistance N, 2 required thrust N, 3 trim deg. Below 5 mph the table is ramped from zero (no model).
function hullValue(hull, lb, vMph, col) {
  const { lo, hi, f } = hullTableAt(hull, lb);
  const one = (w) => {
    const t = hull[w];
    const xs = [0, ...t.map((p) => p[0])];
    const ys = [0, ...t.map((p) => p[col])];
    return interp(xs, ys, vMph);
  };
  return f === 0 ? one(lo) : (1 - f) * one(lo) + f * one(hi);
}

function thrustRequiredLbf(hull, lb, vMph, drive = NO_DRIVE) { return hullValue(hull, lb, vMph, 2) / N_PER_LBF + appendageLbf(drive, vMph); }
function resistanceLbf(hull, lb, vMph, drive = NO_DRIVE) { return hullValue(hull, lb, vMph, 1) / N_PER_LBF + appendageLbf(drive, vMph); }

// ---- prop: linear K_T(J), K_Q(J) set so the design point has the chosen efficiency ----

function propCurves(prop) {
  const J0 = prop.pitch / prop.D;                       // thrust -> 0 at pitch speed
  const Jd = SLIP_DESIGN * J0;
  const KT0 = prop.KT / (1 - Jd / J0);
  const KQd = (Jd * prop.KT) / (2 * Math.PI * prop.eta);
  const KQ0 = KQd / (1 - Jd / (1.1 * J0));
  return { J0, KT0, KQ0 };
}

// ---- one motor at ESC volts V and boat speed v: where motor torque meets prop torque ----

function operatingPoint(m, prop, vMph, V) {
  const Kt = 60 / (2 * Math.PI * m.Kv);
  const Dm = prop.D * M_PER_IN;
  const { J0, KT0, KQ0 } = propCurves(prop);
  const v = vMph * MPS_PER_MPH;
  // Motor torque falls with rpm (then flattens at I_max); prop torque rises with rpm. One crossing: bisect on rev/s.
  const motorI = (n) => Math.min((V - n * 60 / m.Kv) / m.R, m.Imax);
  const motorQ = (n) => Kt * (motorI(n) - m.I0);
  const propQ = (n) => { const J = v / Math.max(n * Dm, 1e-6); return KQ0 * Math.max(1 - J / (1.1 * J0), 0.02) * RHO * n * n * Math.pow(Dm, 5); };
  let lo = 0, hi = m.Kv * V / 60;                       // no-load rev/s is the most it can spin
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (motorQ(mid) > propQ(mid)) lo = mid; else hi = mid; }
  const n = (lo + hi) / 2;
  const rpm = n * 60;
  const I = Math.max(motorI(n), m.I0);
  const J = v / Math.max(n * Dm, 1e-6);
  const KT = KT0 * Math.max(1 - J / J0, 0);
  const thrustN = KT * RHO * n * n * Math.pow(Dm, 4);
  const torque = Kt * (I - m.I0);
  const shaftW = torque * rpm * 2 * Math.PI / 60;
  return { rpm, I, V, thrustN, J, torque, shaftW, elecW: V * I, eff: shaftW / Math.max(V * I, 1e-9) };
}

// ---- the motor's own power curve at pack volts: what the winding can do, and what the pack lets through ----

// Full volts: I = (V - rpm/Kv) / R capped at Imax, so shaft power climbs with rpm at constant torque until the
// knee rpm = Kv (V - Imax R), then falls to zero at no-load rpm = Kv V. Under a pack limit the ESC lowers the
// voltage instead, so each motor gets W = packA V escEff / nMotors electrical: R I^2 + (rpm/Kv) I = W.
function motorCurve(m, pack, nMotors, packA, burstA) {
  const V = Math.min(pack.V, m.Vmax || pack.V);
  const Kt = 60 / (2 * Math.PI * m.Kv);
  const noLoadRpm = m.Kv * V;
  const kneeRpm = m.Kv * (V - m.Imax * m.R);
  const shaftW = (rpm, I) => Kt * Math.max(I - m.I0, 0) * rpm * 2 * Math.PI / 60;
  const fullI = (rpm) => Math.min((V - rpm / m.Kv) / m.R, m.Imax);
  const budgetI = (rpm, A) => { const W = A * V * pack.escEff / nMotors, b = rpm / m.Kv; return Math.min((-b + Math.sqrt(b * b + 4 * m.R * W)) / (2 * m.R), fullI(rpm), m.Imax); };
  const pts = [];
  for (let rpm = 0; rpm <= noLoadRpm; rpm += noLoadRpm / 120) pts.push({ rpm, fullW: shaftW(rpm, fullI(rpm)), steadyW: shaftW(rpm, budgetI(rpm, packA)), burstW: shaftW(rpm, budgetI(rpm, burstA)) });
  const steadyCornerRpm = m.Kv * (V - (packA * pack.escEff / nMotors) * m.R);  // at full volts the budget is packA escEff / nMotors amps; above this rpm the winding can't draw even that
  return { V, Kt, noLoadRpm, kneeRpm, kneeW: shaftW(kneeRpm, m.Imax), kneeNm: Kt * (m.Imax - m.I0), steadyCornerRpm, steadyW: shaftW(steadyCornerRpm, budgetI(steadyCornerRpm, packA)), pts };
}

// ---- the most thrust the drive can make at a speed, within pack and motor limits ----

function maxThrust(m, prop, nMotors, vMph, packLimitA, pack) {
  const packAmps = (V) => { const op = operatingPoint(m, prop, vMph, V); return [nMotors * V * op.I / (pack.escEff * pack.V), op]; };
  const ok = (a, op) => a <= packLimitA && op.rpm <= m.maxRpm;
  let lo = 4, hi = Math.min(pack.V, m.Vmax || pack.V);
  let [a, op] = packAmps(hi);
  if (!ok(a, op)) {
    for (let k = 0; k < 36; k++) { const mid = (lo + hi) / 2; const [am, opm] = packAmps(mid); if (ok(am, opm)) lo = mid; else hi = mid; }
    [a, op] = packAmps(lo);
  }
  // which wall the drive is against at this speed
  const limit = a >= packLimitA * 0.999 ? "pack" : op.rpm >= m.maxRpm * 0.999 ? "rpm" : op.I >= m.Imax * 0.999 ? "motor" : "volts";
  // how much of each limit is used up here (1 = against it)
  const use = { pack: a / packLimitA, motor: op.I / m.Imax, rpm: op.rpm / m.maxRpm, volts: op.V / Math.min(pack.V, m.Vmax || pack.V) };
  return { ...op, packAmps: a, thrustLbf: nMotors * op.thrustN / N_PER_LBF, nMotors, limit, use };
}

// what each limit means, for the page
const LIMITS = {
  pack: { label: "pack steady amps", short: "pack amps", color: "#0071e3" },
  motor: { label: "motor current limit", short: "motor amps", color: "#ff3b30" },
  rpm: { label: "motor max rpm", short: "rpm", color: "#af52de" },
  volts: { label: "full pack volts", short: "volts", color: "#34c759" },
};
const CLOSE = 0.85;   // a limit using more than this of its headroom is "close"

// ---- top speed: where thrust at the steady limit meets the hull's required thrust ----

function topSpeed(m, prop, nMotors, packLimitA, pack, hull, lb, drive = NO_DRIVE) {
  const propD = propWithDrive(prop, drive);
  const margin = (v) => maxThrust(m, propD, nMotors, v, packLimitA, pack).thrustLbf - thrustRequiredLbf(hull, lb, v, drive);
  const vMax = 50;
  if (margin(vMax) > 0) return { mph: vMax, beyondTable: true };
  let lo = 5, hi = vMax;
  if (margin(lo) <= 0) return { mph: 0, beyondTable: false };
  for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (margin(mid) > 0) lo = mid; else hi = mid; }
  return { mph: lo, beyondTable: false };
}

// ---- everything the page shows for one design ----

function evaluate(design, data) {
  const { motor: m, prop, nMotors, pack, boat, race } = design;
  const drive = design.drive || NO_DRIVE;
  const propD = propWithDrive(prop, drive);                 // what the water sees after drive losses
  const steadyA = pack.rating * pack.Ah * pack.derate;
  const burstA = pack.burst * pack.Ah;
  const top = topSpeed(m, prop, nMotors, steadyA, pack, data.hull, boat.lb, drive);
  const op = maxThrust(m, propD, nMotors, top.mph, steadyA, pack);
  const need = thrustRequiredLbf(data.hull, boat.lb, top.mph, drive);
  const speeds = []; for (let v = 0; v <= 45; v += 0.5) speeds.push(v);
  const curve = speeds.map((v) => {
    const st = maxThrust(m, propD, nMotors, v, steadyA, pack), bu = maxThrust(m, propD, nMotors, v, burstA, pack);
    return {
      v, need: thrustRequiredLbf(data.hull, boat.lb, v, drive), res: resistanceLbf(data.hull, boat.lb, v, drive),
      steady: st.thrustLbf, burst: bu.thrustLbf, steadyLimit: st.limit, burstLimit: bu.limit, steadyUse: st.use,
    };
  });
  const hump = curve.filter((p) => p.v >= 5 && p.v <= 15);
  const humpNeed = Math.max(...hump.map((p) => p.need));
  const humpMarginSteady = Math.min(...hump.map((p) => p.steady - p.need));
  const humpMarginBurst = Math.min(...hump.map((p) => p.burst - p.need));
  const pitchFromSpeed = top.mph * PITCH_UNITS / (op.rpm * SLIP_DESIGN);
  const raceHours = race.miles / Math.max(top.mph, 1);
  const ahRace = op.packAmps * raceHours * race.reserve / race.usable;
  const warnings = [];
  if (top.mph === 0) warnings.push("The props can't reach the hull's required thrust at any speed above 5 mph.");
  if (top.beyondTable) warnings.push("Top speed is beyond the 50 mph hull table; the number shown is capped.");
  if (op.I >= m.Imax * 0.999) warnings.push(`Motor at its ${m.Imax} A current limit.`);
  if (op.packAmps >= steadyA * 0.999) warnings.push(`Pack at its ${steadyA.toFixed(0)} A steady limit (${pack.rating}C × ${pack.Ah} Ah × ${pack.derate}).`);
  if (op.rpm >= m.maxRpm * 0.999) warnings.push(`Motor at its ${m.maxRpm} rpm limit.`);
  if (m.Pcont && op.elecW > m.Pcont) warnings.push(`Motor over its ${m.Pcont} W continuous rating.`);
  if (op.V >= Math.min(pack.V, m.Vmax || pack.V) * 0.999) warnings.push("Motor at full pack voltage: the ESC has nothing left to give.");
  if (humpMarginBurst < 0) warnings.push("Props can't clear the hump even at the burst limit (as far as this model can tell).");
  if (ahRace > pack.Ah) warnings.push(`The race needs ${ahRace.toFixed(0)} Ah with reserve; the pack is ${pack.Ah} Ah.`);
  if (prop.pitch / prop.D < 0.8 || prop.pitch / prop.D > 2.2) warnings.push("Pitch/diameter outside 0.8–2.2: an unusual prop.");
  if (m.flag) warnings.push(`Catalog note: ${m.flag}`);
  return {
    top, op, need, resistance: resistanceLbf(data.hull, boat.lb, top.mph, drive), appendage: appendageLbf(drive, top.mph), drive, curve, humpNeed, humpMarginSteady, humpMarginBurst,
    steadyA, burstA, pitchFromSpeed, raceMin: raceHours * 60, ahRace, runtimeMin: 60 * race.usable * pack.Ah / Math.max(op.packAmps, 1e-6),
    packKw: op.packAmps * pack.V / 1000, shaftKw: nMotors * op.shaftW / 1000, warnings,
  };
}

// ---- rank the catalog: best prop (coarse grid) for every winding ----

function rankCatalog(design, data, onProgress) {
  const Ds = [3.0, 3.5, 4.0, 4.5, 5.0], PDs = [1.3, 1.6, 1.9];   // pitch >= 4 in, as the notebook's pitch floor
  const steadyA = design.pack.rating * design.pack.Ah * design.pack.derate;
  const drive = design.drive || NO_DRIVE;
  const out = [];
  data.motors.forEach((m, i) => {
    if (m.Vmax && m.Vmax < design.pack.V * 0.6) return;   // can't take even a reduced pack voltage usefully
    let best = null;
    for (const D of Ds) for (const pd of PDs) {
      const prop = { ...design.prop, D, pitch: D * pd };
      const t = topSpeed(m, prop, design.nMotors, steadyA, design.pack, data.hull, design.boat.lb, drive);
      if (t.mph > 0 && (!best || t.mph > best.mph)) best = { mph: t.mph, prop };
    }
    if (best) {
      const op = maxThrust(m, propWithDrive(best.prop, drive), design.nMotors, best.mph, steadyA, design.pack);
      out.push({ motor: m, prop: best.prop, mph: best.mph, op });
    }
    if (onProgress) onProgress((i + 1) / data.motors.length);
  });
  out.sort((a, b) => b.mph - a.mph || b.op.eff - a.op.eff);
  return out;
}

export { evaluate, rankCatalog, maxThrust, topSpeed, thrustRequiredLbf, resistanceLbf, operatingPoint, propCurves, motorCurve, LIMITS, CLOSE };
