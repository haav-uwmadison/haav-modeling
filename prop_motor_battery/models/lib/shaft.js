// Prop shaft sizing: torsion, whirl (critical speed), twist and the shaft-line geometry.
// Pure functions, SI inside (m, N·m, rad/s); the page converts. `npm test` checks them by hand.

// UTS and yield in MPa, E and G in GPa, density kg/m^3. Fatigue shear allowable = FATIGUE_SHEAR x UTS
// (Shigley: endurance ~0.5 UTS, shear x0.577, surface and size knock-downs ~0.85) — infinite life, not yield.
const MATERIALS = {
  "316 stainless": { uts: 550, yield: 240, E: 193, G: 77, rho: 8000, note: "the seawater default; soft, so size up" },
  "303 stainless": { uts: 620, yield: 240, E: 193, G: 77, rho: 8000, note: "free machining, slightly less corrosion resistant" },
  "17-4PH H900": { uts: 1310, yield: 1170, E: 196, G: 77, rho: 7800, note: "RC and marine prop-shaft stainless, 2.4x the strength of 316" },
  "4140 steel, HT": { uts: 950, yield: 700, E: 205, G: 80, rho: 7850, note: "strong, rusts; only with a coating" },
};
const FATIGUE_SHEAR = 0.25;
const RC_FLEX_REF_NM = 1.5;       // what a .250" RC flex cable sees behind a 26–30 cc gas engine (~2.5 kW at 16k rpm)
const WHIRL_MARGIN = 0.7;         // run no higher than this fraction of the first critical speed

const polarJ = (d) => Math.PI * Math.pow(d, 4) / 32;      // m^4
const areaI = (d) => Math.PI * Math.pow(d, 4) / 64;        // m^4

// ---- torsion: shear stress tau = T r / J = 16 T / (pi d^3) ----

function torsion(torqueNm, dM, mat) {
  const tau = 16 * torqueNm / (Math.PI * Math.pow(dM, 3)) / 1e6;          // MPa
  const allowFatigue = FATIGUE_SHEAR * mat.uts;
  const allowYield = 0.577 * mat.yield;
  return { tauMPa: tau, allowFatigue, allowYield, sfFatigue: allowFatigue / tau, sfYield: allowYield / tau };
}

// torque a shaft of diameter d can carry at a given fatigue safety factor
function torqueCapacityNm(dM, mat, sf = 1) { return FATIGUE_SHEAR * mat.uts * 1e6 * Math.PI * Math.pow(dM, 3) / (16 * sf); }

// twist over a length, degrees: theta = T L / (G J)
function twistDeg(torqueNm, dM, lengthM, mat) { return torqueNm * lengthM / (mat.G * 1e9 * polarJ(dM)) * 180 / Math.PI; }

// ---- whirl: first critical speed of a uniform shaft between two bushings, plus a prop on an overhang (Dunkerley) ----

function criticalRpm(dM, spanM, mat, propKg = 0, overhangM = 0) {
  const E = mat.E * 1e9, I = areaI(dM);
  const mPerM = mat.rho * Math.PI * dM * dM / 4;
  const wShaft = Math.pow(Math.PI / spanM, 2) * Math.sqrt(E * I / mPerM);              // simply supported, rad/s
  let w = wShaft;
  if (propKg > 0 && overhangM > 0) {
    const wProp = Math.sqrt(3 * E * I / (propKg * Math.pow(overhangM, 3)));            // cantilevered tip mass
    w = 1 / Math.sqrt(1 / (wShaft * wShaft) + 1 / (wProp * wProp));
  }
  return { rpm: w * 60 / (2 * Math.PI), shaftOnlyRpm: wShaft * 60 / (2 * Math.PI) };
}

// the longest span that keeps rpm under WHIRL_MARGIN x critical (shaft only)
function maxSpanM(dM, rpm, mat) {
  const E = mat.E * 1e9, I = areaI(dM);
  const mPerM = mat.rho * Math.PI * dM * dM / 4;
  const wNeed = (rpm * 2 * Math.PI / 60) / WHIRL_MARGIN;
  return Math.PI * Math.sqrt(Math.sqrt(E * I / mPerM) / wNeed);
}

// ---- geometry: motor shaft height above the hull bottom, horizontal run to the strut bushing, prop depth below the bottom ----

function shaftLine(hMotorM, runM, hPropM) {
  const drop = hMotorM + hPropM;
  const angleRad = Math.atan2(drop, runM);
  return {
    angleDeg: angleRad * 180 / Math.PI,
    lengthM: Math.hypot(drop, runM),
    exitFromMotorM: drop > 0 ? runM * hMotorM / drop : 0,     // where the line crosses the hull bottom
    axialFraction: Math.cos(angleRad),
    downFraction: Math.sin(angleRad),
  };
}

// required thrust along the shaft, relative to a run that assumed refDeg (angle only; trim coupling ignored)
function thrustFactorVs(angleDeg, refDeg = 15) { return Math.cos(refDeg * Math.PI / 180) / Math.cos(angleDeg * Math.PI / 180); }

export { MATERIALS, FATIGUE_SHEAR, RC_FLEX_REF_NM, WHIRL_MARGIN, torsion, torqueCapacityNm, twistDeg, criticalRpm, maxSpanM, shaftLine, thrustFactorVs };
