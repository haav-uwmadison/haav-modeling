// npm test — hand-checked numbers for cooling.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { motorLoss, escLoss, tubeLoss, loopLoss, scoopFlow, scoopHead, pumpPoint, flowForRise, branchSteady, runRace, RHO_W, CP_W } from "./cooling.js";

const m = { Kv: 165, R: 0.0712, I0: 1.2 };
const tube = { dM: 0.006, lenM: 2.5, K: 10 };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("heat: 42 A at 5893 rpm with the winding 25% hotter is 157 W copper + 43 W iron; the ESC adds 86 W", () => {
  const l = motorLoss(m, 42, 5893, 1.25);
  near(l.Pcu, 42 * 42 * 0.0712 * 1.25, 0.01);
  near(l.Pfe, (5893 / 165) * 1.2, 0.01);
  near(l.P, 199.9, 0.1);
  near(escLoss(38.7, 42, 0.95), 38.7 * 42 * (1 / 0.95 - 1), 0.01);
});

test("loop: 0.82 L/min carries 571 W at a 10 K rise and costs about 0.33 m of head in 2.5 m of 6 mm tube", () => {
  const Q = flowForRise(571, 10);
  near(Q * 60000, 571 / (RHO_W * CP_W * 10) * 60000, 1e-6);
  near(Q * 60000, 0.82, 0.01);
  const t = tubeLoss(Q, tube.dM, tube.lenM, tube.K);
  near(t.v, 0.484, 0.002);
  near(t.hM, 0.333, 0.005);
});

test("scoop and pump: more speed pushes more water; a 4 L/min, 3 m pump settles near 1.9 L/min in this loop", () => {
  const u10 = 10 * 0.44704, u28 = 28.3 * 0.44704;
  near(scoopHead(u28, 0.7, 0.1), 0.7 * u28 * u28 / (2 * 9.81) - 0.1, 1e-9);
  assert.ok(scoopFlow(u28, 0.7, 0.1, tube) > 3 * scoopFlow(u10, 0.7, 0.1, tube));
  assert.equal(scoopFlow(0, 0.7, 0.1, tube), 0);
  const p = pumpPoint(4 / 60000, 3, tube);
  near(p.Q * 60000, 1.9, 0.05);
  near(tubeLoss(p.Q, tube.dM, tube.lenM, tube.K).hM, p.hM, 1e-6);
});

test("temperatures: in series the water warms past each part; the race run stays below the steady state and under the adiabatic line", () => {
  const parts = [{ P: 85.5, Phump: 126, C: 225, R: 0.35 }, { P: 85.5, Phump: 126, C: 225, R: 0.35 }, { P: 200, Phump: 600, C: 819, R: 0.2 }, { P: 200, Phump: 600, C: 819, R: 0.2 }];
  const Q = 0.82 / 60000;
  const ss = branchSteady(parts, Q, 20);
  assert.ok(ss[1].tEnter > ss[0].tEnter && ss[3].tEnter > ss[2].tEnter);
  near(ss[0].T, 20 + 85.5 * (0.35 + 1 / (2 * RHO_W * Q * CP_W)), 1e-6);
  const race = runRace({ parts, Qhump: 1.2 / 60000, Qrun: 3.7 / 60000, tIn: 20, humpS: 15, raceS: 252 });
  for (let i = 0; i < 4; i++) {
    assert.ok(race.peak[i] < ss[i].T + 1, "the run never beats the steady state at the lower flow");
    assert.ok(race.end.Ta[i] > race.end.T[i], "water helps");
  }
  near(race.end.Ta[2], 20 + (600 * 15 + 200 * 237) / 819, 1.5);  // adiabatic: ∫P dt / C
});

test("loop of segments: two 3 mm ESC passages cost far more than the 6 mm tube around them, and the total is the sum", () => {
  const Q = 1.5 / 60000;
  const segs = [tube, { dM: 0.003, lenM: 0.25, K: 2 }, { dM: 0.003, lenM: 0.25, K: 2 }];
  const l = loopLoss(Q, segs);
  near(l.hM, l.parts.reduce((a, b) => a + b.hM, 0), 1e-9);
  assert.ok(l.parts[1].hM > l.parts[0].hM, "a 3 mm passage beats 2.5 m of 6 mm tube");
  assert.ok(scoopFlow(28 * 0.44704, 0.7, 0.1, segs) < scoopFlow(28 * 0.44704, 0.7, 0.1, tube));
  near(scoopFlow(28 * 0.44704, 0.7, 0.1, (Q) => loopLoss(Q, segs).hM), scoopFlow(28 * 0.44704, 0.7, 0.1, segs), 1e-12);  // a function works the same
});
