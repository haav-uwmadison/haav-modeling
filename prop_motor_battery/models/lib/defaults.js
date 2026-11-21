// The default design the pages start from (2 x SSS 56154-V2 12Y, 3.5" x 6.3", 3 x 48 V 30 Ah at 1C, 160 lb).
import DATA from "./data.json" with { type: "json" };
import HULL from "./hull.json" with { type: "json" };

const DEFAULT_MOTOR = DATA.motors.findIndex((m) => m.name === "SSS 56154-V2 12Y");
const MOTOR_FIELDS = ["Kv", "R", "I0", "Imax", "maxRpm", "Vmax"];

function pick(m) { return { Kv: m.Kv, R: m.R, I0: m.I0, Imax: m.Imax, maxRpm: m.maxRpm, Vmax: m.Vmax }; }

const DEFAULTS = {
  packV: 48, packAh: 90, packC: 1.0, derate: 0.8, burstC: 1.5, escEff: 0.95,
  lb: 160, miles: 2, reserve: 1.3,
  nMotors: 2, ...pick(DATA.motors[DEFAULT_MOTOR]),
  D: 3.5, pitch: 6.3, KT: 0.127, eta: 0.7,
  driveEff: 0.92, appendage: 3,
  hull: "v6",
};

// The page's input state -> the design object lib/model.js evaluates.
function toDesign(v, base) {
  const n = (k) => Number(v[k]);
  return {
    motor: { ...base, Kv: n("Kv"), R: n("R"), I0: n("I0"), Imax: n("Imax"), maxRpm: n("maxRpm"), Vmax: n("Vmax") },
    nMotors: Number(v.nMotors),
    prop: { D: n("D"), pitch: n("pitch"), KT: n("KT"), eta: n("eta") },
    pack: { V: n("packV"), Ah: n("packAh"), rating: n("packC"), derate: n("derate"), burst: n("burstC"), escEff: n("escEff") },
    boat: { lb: n("lb") }, race: { miles: n("miles"), reserve: n("reserve"), usable: 0.8 },
    drive: { eff: n("driveEff"), appendageLbf: n("appendage") },
  };
}

// DATA with the default hull's tables in place of the v4 ones data.json carries: what the motor page evaluates by default.
const MOTOR_DATA = { ...DATA, hull: HULL.versions[DEFAULTS.hull].weights };

export { DATA, HULL, DEFAULTS, DEFAULT_MOTOR, MOTOR_FIELDS, MOTOR_DATA, pick, toDesign };
