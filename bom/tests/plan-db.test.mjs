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

// ---- Linking steps to BOM parts: the new column, and the site working before and after the one-time database update ----

/** A table exactly as the site before parts left it (no parts column), holding one step. */
async function oldTable(name) {
  await pg.query(`CREATE TABLE ${name} (id text PRIMARY KEY, name text NOT NULL, owner text NOT NULL DEFAULT '', start_on date, end_on date,
    depends_on text[] NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now(),
    kind text NOT NULL DEFAULT 'step', locked boolean NOT NULL DEFAULT false)`);
  await put(name, "1", "Frame");
  await put(name, "1.1", "Cut panels");
}
const PARTS = [{ id: "1.2.1", name: "Battery" }, { id: "1.1.3", name: "Foam" }];
const hasColumn = async (table) => (await pg.query(`SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = 'parts'`, [table])).rows.length > 0;

test("the live site, deployed before the database update, runs: reads work, other edits work, only a change to parts is refused, nothing is altered", async () => {
  const p = await plan({ VERCEL_ENV: "production", DATABASE_URL: REAL_URL });
  const table = process.env.PLAN_TABLE;
  await oldTable(table);
  const read = await p.readPlan();
  assert.equal(read.options.partLinks, false, "the page is told linking isn't available yet");
  assert.deepEqual(read.steps.find((s) => s.id === "1.1").parts, []);
  assert.deepEqual(await p.apply({ action: "update", id: "1.1", expectName: "Cut panels", changes: { owner: "Ann" }, expect: { owner: "" } }), { ok: true, id: "1.1" });
  assert.deepEqual(await p.apply({ action: "create", parentId: "1", values: { name: "Next" } }), { ok: true, id: "1.2" });
  await assert.rejects(p.apply({ action: "update", id: "1.1", expectName: "Cut panels", changes: { parts: PARTS }, expect: { parts: [] } }), /one-time database update/);
  await assert.rejects(p.apply({ action: "create", parentId: "1", values: { name: "With parts", parts: PARTS } }), /one-time database update/);
  assert.deepEqual(await p.apply({ action: "create", parentId: "1", values: { name: "Empty parts is fine", parts: [] } }), { ok: true, id: "1.3" });
  assert.equal(await hasColumn(table), false, "the live site never adds the column itself");
  assert.equal((await p.readPlan()).steps.find((s) => s.id === "1.1").owner, "Ann");
});

test("once the update has run, a warm site starts offering links without a restart, and the old rows read as having no parts", async () => {
  const p = await plan({ VERCEL_ENV: "production", DATABASE_URL: REAL_URL });
  const table = process.env.PLAN_TABLE;
  const { migrationStatements } = await import("../server/migrations.mjs");
  await oldTable(table);
  assert.equal((await p.readPlan()).options.partLinks, false);
  for (const statement of migrationStatements(table)) await pg.query(statement);
  for (const statement of migrationStatements(table)) await pg.query(statement);  // safe to run twice
  const read = await p.readPlan();
  assert.equal(read.options.partLinks, true);
  assert.deepEqual(read.steps.map((s) => s.parts), [[], []]);
  assert.deepEqual(await p.apply({ action: "update", id: "1.1", expectName: "Cut panels", changes: { parts: PARTS }, expect: { parts: [] } }), { ok: true, id: "1.1" });
  assert.deepEqual((await p.readPlan()).steps.find((s) => s.id === "1.1").parts, PARTS);
});

test("development and previews add the column themselves (their databases are throwaway)", async () => {
  const p = await plan({ VERCEL_ENV: "preview", PLAN_PREVIEW_DATABASE_URL: PREVIEW_URL });
  await p.ensure();
  assert.equal(await hasColumn(process.env.PLAN_TABLE), true);
  assert.equal((await p.readPlan()).options.partLinks, true);
});

test("parts: saved with a step, checked, replaced, cleared, and the edit guard refuses a change made by someone else in between", async () => {
  const p = await plan({ VERCEL_ENV: "development", DATABASE_URL: REAL_URL });
  await p.ensure();
  await pg.query(`DELETE FROM ${process.env.PLAN_TABLE}`);  // development starts from the made-up plan; this test wants its own two rows
  await put(process.env.PLAN_TABLE, "1", "Frame");
  await put(process.env.PLAN_TABLE, "1.1", "Cut panels");
  const step = async () => (await p.readPlan()).steps.find((s) => s.id === "1.1");
  const update = (changes, expect) => p.apply({ action: "update", id: "1.1", expectName: "Cut panels", changes, expect });

  await update({ parts: [{ id: "1.1.3", name: " Foam " }, { id: "1.1.3", name: "Foam" }, { id: "1.2.1", name: "Battery" }] }, { parts: [] });
  assert.deepEqual((await step()).parts, [{ id: "1.1.3", name: "Foam" }, { id: "1.2.1", name: "Battery" }], "trimmed and de-duplicated, in the order given");

  // someone else changed the parts since this page loaded: refused, nothing written
  await assert.rejects(update({ parts: [{ id: "1.3", name: "Steering" }] }, { parts: [] }), /changed since the page loaded/);
  assert.equal((await step()).parts.length, 2);
  // the same page, up to date, can replace them; and clear them
  await update({ parts: [{ id: "1.3", name: "Steering" }] }, { parts: [{ id: "1.2.1", name: "Battery" }, { id: "1.1.3", name: "Foam" }].reverse() });
  assert.deepEqual((await step()).parts, [{ id: "1.3", name: "Steering" }]);
  await update({ parts: [] }, { parts: [{ id: "1.3", name: "Steering" }] });
  assert.deepEqual((await step()).parts, []);

  // bad values change nothing
  for (const bad of ["x", [{ id: "abc", name: "Foam" }], [{ id: "1.1", name: "" }], [{ id: "1.1" }], Array.from({ length: 31 }, (_, i) => ({ id: `9.${i + 1}`, name: "P" }))]) {
    await assert.rejects(update({ parts: bad }, { parts: [] }), /Parts must|needs its BOM|at most/);
  }
  assert.deepEqual((await step()).parts, []);

  // other fields still save with the parts column present, and creating a step can carry parts
  await update({ owner: "Bo" }, { owner: "" });
  assert.deepEqual(await p.apply({ action: "create", parentId: "1", values: { name: "New", parts: PARTS } }), { ok: true, id: "1.2" });
  assert.deepEqual((await p.readPlan()).steps.find((s) => s.id === "1.2").parts, PARTS);
});

test("rollback: the previous version's own statements run against the table with the parts column and leave the links alone", async () => {
  const p = await plan({ VERCEL_ENV: "development", DATABASE_URL: REAL_URL });
  await p.ensure();
  const t = process.env.PLAN_TABLE;
  await pg.query(`DELETE FROM ${t}`);
  await put(t, "1", "Frame");
  await put(t, "1.1", "Cut panels");
  await p.apply({ action: "update", id: "1.1", expectName: "Cut panels", changes: { parts: PARTS }, expect: { parts: [] } });
  // The statements the version before this one ran (server/plan.mjs, 0.20.4): read everything, insert by listed columns, update by listed columns.
  const rows = (await pg.query(`SELECT * FROM ${t}`)).rows;
  assert.equal(rows.length, 2);
  await pg.query(`INSERT INTO ${t} (id, name, owner, start_on, end_on, depends_on, status, notes, kind, locked) VALUES ('1.2','Old insert','',NULL,NULL,'{}','','', 'step', false)`);
  await pg.query(`UPDATE ${t} SET owner = $3, updated_at = now() WHERE id = $1 AND name = $2 AND owner IS NOT DISTINCT FROM ''`, ["1.1", "Cut panels", "Ann"]);
  const after = (await pg.query(`SELECT id, parts FROM ${t} ORDER BY id`)).rows;
  assert.deepEqual(after.find((r) => r.id === "1.1").parts, PARTS, "links survive the old version's edits");
  assert.deepEqual(after.find((r) => r.id === "1.2").parts, [], "rows the old version adds get the empty default");
});
