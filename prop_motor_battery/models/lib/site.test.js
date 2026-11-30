// npm test — the site's own checks. The physics is tested in Python (prop_motor_battery/tests, `make test`); here we
// check that the copy of the haav package the browser loads matches the source, and that the version files agree.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const here = (p) => new URL(p, import.meta.url);

test("public/py/haav is the haav package, file for file", () => {
  const src = here("../../haav/");
  if (!existsSync(src)) return;   // Vercel builds only this folder
  const manifest = JSON.parse(readFileSync(here("../public/py/manifest.json")));
  assert.ok(manifest.files.includes("api.py") && manifest.files.includes("data/hull.json") && manifest.files.includes("data/sss_motors.csv"));
  for (const f of manifest.files) assert.equal(readFileSync(here(`../public/py/haav/${f}`), "utf8"), readFileSync(new URL(f, src), "utf8"), f);
  assert.equal(readFileSync(here("../lib/hull.json"), "utf8"), readFileSync(new URL("data/hull.json", src), "utf8"));
});

test("model-data.json: the defaults the inputs start from are the package's (180 lb, v6, 263 windings)", () => {
  const m = JSON.parse(readFileSync(here("../lib/model-data.json")));
  assert.equal(m.motor.defaults.lb, 180);
  assert.equal(m.motor.defaults.hull, "v6");
  assert.equal(m.motors.length, 263);
  assert.equal(m.motors[m.motor.defaultMotor].name, "SSS 56154-V2 12Y");
  assert.ok(m.shaft.defaults.tSteady > 0 && m.cooling.defaults.iSteady > 0 && m.cooling.escs.length >= 1);
  assert.equal(m.hull.defaults.lb, 180);
});

test("versions.json: site matches the repo VERSION, each model's version is its latest log entry", () => {
  const V = JSON.parse(readFileSync(here("../lib/versions.json")));
  const root = here("../../../VERSION");
  if (existsSync(root)) assert.equal(V.site, readFileSync(root, "utf8").trim());
  for (const [name, m] of Object.entries(V.models)) assert.equal(m.version, m.log[0].v, `${name}: version vs log`);
});
