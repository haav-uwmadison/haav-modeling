// npm test — checks model.js against numbers from the notebooks (willmarley.ipynb §8.8, hump.ipynb).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluate, rankCatalog, motorCurve } from "./model.js";

const DATA = JSON.parse(readFileSync(new URL("./data.json", import.meta.url)));
const HULL = JSON.parse(readFileSync(new URL("./hull.json", import.meta.url)));
const pack = { V: 48, Ah: 90, rating: 1.0, derate: 0.8, burst: 1.5, escEff: 0.95 };
const race = { miles: 2, reserve: 1.3, usable: 0.8 };
const motor = (name) => DATA.motors.find((m) => m.name === name);

const cases = [
  // hump.ipynb: 2 x 56123-V1 12Y, 3.28 x 5.5, K_T 0.099 -> steady top 32.0-32.5 mph (notebook reads 32.5 off a 0.5 mph grid), hump +16.5 / +47.7
  { name: "SSS 56123-V1 12Y", D: 3.28, pitch: 5.5, KT: 0.099, mph: 32.25, humpSteady: 16.5, humpBurst: 47.7 },
  // prop grid for 56154-V2 12Y (consistent model): 3.5 x 6.3 -> 31.4, 3.0 x 6.0 -> 32.2, 4.0 x 8.0 -> 30.7
  { name: "SSS 56154-V2 12Y", D: 3.5, pitch: 6.3, KT: 0.127, mph: 31.4 },
  { name: "SSS 56154-V2 12Y", D: 3.0, pitch: 6.0, KT: 0.127, mph: 32.2 },
  { name: "SSS 56154-V2 12Y", D: 4.0, pitch: 8.0, KT: 0.127, mph: 30.7 },
];

for (const c of cases) {
  test(`${c.name} ${c.D}x${c.pitch} matches the notebook`, () => {
    const r = evaluate({ motor: motor(c.name), prop: { D: c.D, pitch: c.pitch, KT: c.KT, eta: 0.7 }, nMotors: 2, pack, boat: { lb: 160 }, race }, DATA);
    assert.ok(Math.abs(r.top.mph - c.mph) <= 0.3, `top speed ${r.top.mph.toFixed(2)} vs ${c.mph}`);
    if (c.humpSteady) assert.ok(Math.abs(r.humpMarginSteady - c.humpSteady) <= 0.3, `hump steady ${r.humpMarginSteady.toFixed(1)}`);
    if (c.humpBurst) assert.ok(Math.abs(r.humpMarginBurst - c.humpBurst) <= 0.3, `hump burst ${r.humpMarginBurst.toFixed(1)}`);
  });
}

test("ranking the catalog is sane and quick", () => {
  const t0 = Date.now();
  const ranked = rankCatalog({ motor: null, prop: { KT: 0.12, eta: 0.7 }, nMotors: 2, pack, boat: { lb: 160 }, race }, DATA);
  assert.ok(ranked.length > 100, `${ranked.length} windings pass`);
  assert.ok(ranked[0].mph > 30 && ranked[0].mph < 40, `top speed ${ranked[0].mph}`);
  assert.ok(Date.now() - t0 < 15000, "took too long");
});

test("drive loss and appendage drag take speed off the top", () => {
  const base = { motor: motor("SSS 56154-V2 12Y"), prop: { D: 3.5, pitch: 6.3, KT: 0.127, eta: 0.7 }, nMotors: 2, pack, boat: { lb: 160 }, race };
  const none = evaluate(base, DATA).top.mph;
  const eff92 = evaluate({ ...base, drive: { eff: 0.92, appendageLbf: 0 } }, DATA);
  const app5 = evaluate({ ...base, drive: { eff: 0.92, appendageLbf: 5 } }, DATA);
  assert.ok(Math.abs(none - 31.4) <= 0.3, `no drive loss ${none.toFixed(2)}`);
  assert.ok(Math.abs(eff92.top.mph - 30.0) <= 0.3, `92% drive ${eff92.top.mph.toFixed(2)}`);
  assert.ok(Math.abs(app5.top.mph - 27.8) <= 0.3, `92% + 5 lbf ${app5.top.mph.toFixed(2)}`);
  assert.ok(Math.abs(app5.appendage - 5 * (app5.top.mph / 30) ** 2) < 1e-9, "appendage drag scales with v^2");
  assert.ok(app5.humpMarginSteady < eff92.humpMarginSteady && eff92.humpMarginSteady < 19.4, "hump margin shrinks");
});

test("the binding limit is reported: pack at 1C, something else with a huge pack", () => {
  const base = { motor: motor("SSS 56154-V2 12Y"), prop: { D: 3.5, pitch: 6.3, KT: 0.127, eta: 0.7 }, nMotors: 2, boat: { lb: 160 }, race };
  const r1 = evaluate({ ...base, pack }, DATA);
  assert.equal(r1.op.limit, "pack");
  assert.ok(r1.curve.every((p) => ["pack", "motor", "rpm", "volts"].includes(p.steadyLimit)), "every point names a limit");
  const r2 = evaluate({ ...base, pack: { ...pack, Ah: 900 } }, DATA);
  assert.notEqual(r2.op.limit, "pack", `with 900 Ah the pack is not the wall: ${r2.op.limit}`);
});

test("hull.json: the rebuilt v4 tables match data.json, and v6 at 160 lb is a sane planing boat", () => {
  for (const lb of ["80", "160", "200"]) for (const [i, row] of DATA.hull[lb].entries()) {
    const r = HULL.versions.v4.weights[lb][i];
    assert.ok(Math.abs(r[1] - row[1]) <= 0.051 && Math.abs(r[2] - row[2]) <= 0.051, `v4 ${lb} lb ${row[0]} mph: ${r[1]} vs ${row[1]}`);
  }
  const base = { motor: motor("SSS 56154-V2 12Y"), prop: { D: 3.5, pitch: 6.3, KT: 0.127, eta: 0.7 }, nMotors: 2, pack, boat: { lb: 160 }, race, drive: { eff: 0.92, appendageLbf: 3 } };
  const v6 = evaluate(base, { ...DATA, hull: HULL.versions.v6.weights });
  const v4 = evaluate(base, DATA);
  assert.ok(v6.top.mph > 24 && v6.top.mph < 32, `v6 top speed ${v6.top.mph}`);
  assert.ok(v6.humpMarginSteady > v4.humpMarginSteady, `v6 hump is easier: ${v6.humpMarginSteady} vs ${v4.humpMarginSteady}`);
  assert.ok(HULL.cfd.rows.length > 20 && HULL.study.baseline.length === 31 && HULL.hydrostatics.components.length === 7);
});

test("motor power curve at 48 V: knee at Kv (V - Imax R), pack budget flat below its corner", () => {
  const m = motor("SSS 56154-V2 12Y");
  const c = motorCurve(m, pack, 2, 72, 135);
  assert.ok(Math.abs(c.kneeRpm - 165 * (48 - 133 * 0.0712)) < 1e-6);          // 6358 rpm
  assert.ok(Math.abs(c.kneeW / 1000 - 5.08) < 0.02);                            // 7.63 N·m at 6358 rpm
  assert.ok(Math.abs(c.kneeNm - 7.63) < 0.01);
  const at = (rpm) => c.pts.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a));
  assert.ok(at(3000).steadyW < at(5000).steadyW * 1.02 && at(5000).steadyW > 1400 && at(5000).steadyW < 1650); // ~1.5 kW per motor, nearly flat
  assert.ok(at(3000).steadyW < at(3000).fullW);                                  // the pack is what holds it back
  assert.ok(c.steadyCornerRpm > 7000 && c.steadyCornerRpm < c.noLoadRpm);
  assert.ok(at(c.noLoadRpm).fullW < 1e-6);
});

test("versions.json: site matches the repo VERSION, each model's version is its latest log entry", () => {
  const V = JSON.parse(readFileSync(new URL("./versions.json", import.meta.url)));
  const root = new URL("../../../VERSION", import.meta.url);
  try { assert.equal(V.site, readFileSync(root, "utf8").trim()); } catch (e) { if (e.code !== "ENOENT") throw e; }
  for (const [name, m] of Object.entries(V.models)) assert.equal(m.version, m.log[0].v, `${name}: version vs log`);
});
