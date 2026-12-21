// The live site must never show the made-up samples as if real, and a preview must never reach the live database.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chooseFallback, environmentNote } from "../src/lib/fallback.js";
import { stripSamples } from "../scripts/finish-build.mjs";

const sample = { sample: true, syncedAt: "2026-12-01T00:00:00Z", steps: [] };
const real = { syncedAt: "2026-12-20T10:00:00Z", steps: [] };

test("on the live site (or when the environment is unknown) a sample copy is an error, never data", () => {
  for (const env of ["production", ""]) {
    const choice = chooseFallback(sample, env, "the plan");
    assert.equal(choice.state, "error");
    assert.equal(choice.data, null);
    assert.match(choice.message, /Can't read the plan/);
  }
});

test("a missing fallback is an error everywhere", () => {
  for (const env of ["production", "preview", "development", ""]) assert.equal(chooseFallback(null, env).state, "error");
});

test("samples show, labelled, in development and previews only", () => {
  for (const env of ["development", "preview"]) {
    const choice = chooseFallback(sample, env, "the plan");
    assert.equal(choice.state, "sample");
    assert.equal(choice.data, sample);
    assert.match(choice.message, /Sample data/);
  }
});

test("a real saved copy is shown as saved", () => {
  assert.equal(chooseFallback(real, "production").state, "saved");
  assert.equal(chooseFallback(real, "production").data, real);
});

test("non-live databases are labelled; the live one and an unknown environment are not", () => {
  assert.match(environmentNote("preview"), /Preview database/);
  assert.match(environmentNote("development"), /Local database/);
  assert.equal(environmentNote("production"), "");
  assert.equal(environmentNote(""), "");
});

test("a production build removes the sample files; a real file stays; previews and development keep samples", () => {
  const dir = mkdtempSync(join(tmpdir(), "bom-build-"));
  try {
    const put = (name, body) => writeFileSync(join(dir, name), JSON.stringify(body));
    put("plan.json", sample); put("bom.json", real);
    assert.deepEqual(stripSamples(dir, "preview"), []);
    assert.ok(existsSync(join(dir, "plan.json")));
    assert.deepEqual(stripSamples(dir, "production"), ["plan.json"]);
    assert.ok(!existsSync(join(dir, "plan.json")) && existsSync(join(dir, "bom.json")));
    put("plan.json", sample);
    assert.deepEqual(stripSamples(dir, ""), ["plan.json"]);  // unknown environment counts as live
    writeFileSync(join(dir, "bom.json"), "not json");
    assert.deepEqual(stripSamples(dir, "production"), ["bom.json"]);
  } finally { rmSync(dir, { recursive: true }); }
});
