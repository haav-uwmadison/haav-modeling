// npm test — hand-checked numbers for lib/shaft.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MATERIALS, torsion, torqueCapacityNm, twistDeg, criticalRpm, maxSpanM, shaftLine, thrustFactorVs } from "./shaft.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const ss316 = MATERIALS["316 stainless"];
const d = 6.35e-3;  // 1/4"

test("torsion: 3.9 N·m on a 1/4\" shaft is 77.6 MPa", () => {
  const t = torsion(3.9, d, ss316);
  near(t.tauMPa, 77.6, 0.5, "shear");
  near(t.allowFatigue, 137.5, 0.1, "fatigue allowable for 316");
  near(t.sfFatigue, 1.77, 0.02, "safety factor");
  near(torqueCapacityNm(d, ss316, 1), 6.9, 0.1, "capacity at SF 1");
});

test("twist: 2.2 N·m over 700 mm of 1/4\" 316 is about 7 degrees", () => {
  near(twistDeg(2.2, d, 0.7, ss316), 7.2, 0.3, "twist");
});

test("whirl: 1/4\" 316 on a 200 mm span is near 18,400 rpm; 350 mm drops it under 7,500", () => {
  near(criticalRpm(d, 0.2, ss316).rpm, 18400, 300, "200 mm");
  near(criticalRpm(d, 0.35, ss316).rpm, 6000, 300, "350 mm");
  const withProp = criticalRpm(d, 0.2, ss316, 0.04, 0.025).rpm;
  assert.ok(withProp < 18400 && withProp > 17000, `prop on a short overhang barely moves it: ${withProp}`);
  near(maxSpanM(d, 9000, ss316) * 1000, 239, 5, "max span for 9,000 rpm at 70% of critical");
});

test("geometry: 40 mm up, 700 mm run, 60 mm down is an 8.1 degree shaft", () => {
  const g = shaftLine(0.04, 0.7, 0.06);
  near(g.angleDeg, 8.13, 0.05, "angle");
  near(g.lengthM, 0.707, 0.001, "length");
  near(g.exitFromMotorM, 0.28, 0.001, "tube exit");
  near(thrustFactorVs(g.angleDeg), 0.976, 0.002, "thrust vs the 15 degree Savitsky run");
});
