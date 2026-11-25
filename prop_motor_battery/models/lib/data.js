// The static data the input panels need before the Python model has run: defaults, the motor catalog, the ESCs,
// the shaft materials and both hulls' tables. All of it is exported from the haav package by scripts/sync-python.mjs
// (lib/model-data.json from `python -m haav.api site-data`, lib/hull.json copied from haav/data). Nothing is computed here.
import MODEL from "./model-data.json" with { type: "json" };
import HULL from "./hull.json" with { type: "json" };

const MOTORS = MODEL.motors;
const MOTOR = MODEL.motor;       // { defaults, defaultMotor, fields, limits, close, hulls }
const SHAFT = MODEL.shaft;       // { defaults, materials, driveEff, diameters, whirlMargin, rcFlexRefNm, inch }
const COOLING = MODEL.cooling;   // { defaults, escs, motorPick, escPick, lpm, rhoW, cpW }
const HULL_DEFAULTS = MODEL.hull.defaults;

// the motor inputs a catalog row fills in
const pickMotor = (m) => Object.fromEntries(MOTOR.fields.map((k) => [k, m[k]]));

export { MODEL, HULL, MOTORS, MOTOR, SHAFT, COOLING, HULL_DEFAULTS, pickMotor };
