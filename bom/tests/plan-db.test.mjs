// plan.mjs against a throwaway in-memory Postgres (dev/neon-shim.mjs, loaded by `npm test`): what each environment may do.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pg } from "../dev/neon-shim.mjs";

const REAL_URL = "postgres://live-database.invalid/plan";      // stand-ins: nothing here connects to anything
const PREVIEW_URL = "postgres://preview-database.invalid/plan";
let n = 0;

/** A fresh copy of server/plan.mjs with its own table, under the given environment. */
async function plan(env) {
  for (const k of ["VERCEL_ENV", "DATABASE_URL", "POSTGRES_URL", "PLAN_PREVIEW_DATABASE_URL"]) delete process.env[k];
  Object.assign(process.env, env, { PLAN_TABLE: `plan_t${++n}` });
  globalThis.__neonUrls = [];
  return import(`../server/plan.mjs?case=${n}`);
}
const put = (table, id, name) => pg.query(`INSERT INTO ${table} (id, name, owner, start_on, end_on, depends_on, status, notes, kind, locked) VALUES ($1,$2,'',NULL,NULL,'{}','Not started','','step',false)`, [id, name]);

test("the live site reads and writes the DATABASE_URL database", async () => {
  const p = await plan({ VERCEL_ENV: "production", DATABASE_URL: REAL_URL });
  await p.ensure();
  await put(process.env.PLAN_TABLE, "1", "Frame");
  await put(process.env.PLAN_TABLE, "1.1", "Cut panels");
  assert.deepEqual(globalThis.__neonUrls, [REAL_URL]);
  const before = await p.readPlan();
  assert.equal(before.environment, "production");
  assert.deepEqual(await p.apply({ action: "update", id: "1.1", expectName: "Cut panels", changes: { owner: "Ann" }, expect: { owner: "" } }), { ok: true, id: "1.1" });
  assert.equal((await p.readPlan()).steps.find((s) => s.id === "1.1").owner, "Ann");
  assert.deepEqual(await p.apply({ action: "create", parentId: "1", values: { name: "Next" } }), { ok: true, id: "1.2" });
});

test("on the live site an empty database stays empty: the made-up starter plan is never loaded", async () => {
  const p = await plan({ VERCEL_ENV: "production", DATABASE_URL: REAL_URL });
  assert.deepEqual((await p.readPlan()).steps, []);
});

test("with no environment set (an unknown deployment) it still uses DATABASE_URL and does not seed", async () => {
  const p = await plan({ DATABASE_URL: REAL_URL });
  assert.deepEqual((await p.readPlan()).steps, []);
  assert.deepEqual(globalThis.__neonUrls, [REAL_URL]);
});

test("a preview never touches DATABASE_URL: no database of its own means no reads and no writes", async () => {
  const p = await plan({ VERCEL_ENV: "preview", DATABASE_URL: REAL_URL });
  await assert.rejects(p.readPlan(), /No database/);
  await assert.rejects(p.apply({ action: "update", id: "1", expectName: "x", changes: { name: "y" } }), /No database/);
  assert.deepEqual(globalThis.__neonUrls, []);
});

test("a preview with its own database uses only that one, and may start from the made-up plan", async () => {
  const p = await plan({ VERCEL_ENV: "preview", DATABASE_URL: REAL_URL, PLAN_PREVIEW_DATABASE_URL: PREVIEW_URL });
  const read = await p.readPlan();
  assert.equal(read.environment, "preview");
  assert.ok(read.steps.length > 30);
  assert.deepEqual([...new Set(globalThis.__neonUrls)], [PREVIEW_URL]);
});

test("the database choice is a plain function of the environment", async () => {
  const { databaseUrl, mayStartFromSample } = await plan({});
  assert.equal(databaseUrl({ VERCEL_ENV: "production", DATABASE_URL: "a", PLAN_PREVIEW_DATABASE_URL: "b" }), "a");
  assert.equal(databaseUrl({ VERCEL_ENV: "production", POSTGRES_URL: "p" }), "p");
  assert.equal(databaseUrl({ VERCEL_ENV: "preview", DATABASE_URL: "a" }), "");
  assert.equal(databaseUrl({ VERCEL_ENV: "preview", DATABASE_URL: "a", PLAN_PREVIEW_DATABASE_URL: "b" }), "b");
  assert.equal(databaseUrl({ VERCEL_ENV: "development", DATABASE_URL: "a" }), "a");
  assert.equal(databaseUrl({ DATABASE_URL: "a" }), "a");
  assert.equal(mayStartFromSample({ VERCEL_ENV: "production" }), false);
  assert.equal(mayStartFromSample({}), false);
  assert.equal(mayStartFromSample({ VERCEL_ENV: "development" }), true);
});
