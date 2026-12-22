// The fabrication plan: one Postgres table, items numbered like the MBOM (phase 1, steps 1.1, 1.2, ...).
import { neon } from "@neondatabase/serverless";
import { migrationStatements } from "./migrations.mjs";
import { PEOPLE, seedItems } from "./seed.mjs";

const TABLE = process.env.PLAN_TABLE || "process_items";
if (!/^[a-z_][a-z0-9_]*$/.test(TABLE)) throw new Error("PLAN_TABLE must be a plain table name");
const KEYS = `${TABLE}_key_dates`;  // the old separate key-dates table; folded into milestones on first load, then dropped
export const STATUSES = ["Not started", "In progress", "Done", "Blocked"];
export const KINDS = ["step", "milestone"];  // a milestone is one date, drawn as a diamond
const FIELDS = ["name", "owner", "start", "end", "dependsOn", "status", "notes", "kind", "locked", "parts"];
const COLUMN = { name: "name", owner: "owner", start: "start_on", end: "end_on", dependsOn: "depends_on", status: "status", notes: "notes", kind: "kind", locked: "locked", parts: "parts" };
export const MAX_PARTS = 30;  // BOM parts one step may name
const NO_LINKS = "Linking BOM parts needs a one-time database update that has not been run on this database yet (see bom/README.md, \"Linking steps to BOM parts\").";
const CHANGED = "This item changed since the page loaded it. Reload and try again.";

export class PlanError extends Error {}

/**
 * Which database to use. A Vercel preview deployment never falls back to DATABASE_URL (that is the live plan's); it uses
 * PLAN_PREVIEW_DATABASE_URL or has no database at all. Production, local development and tests use DATABASE_URL as always.
 */
export const databaseUrl = (env = process.env) => (env.VERCEL_ENV === "preview" ? env.PLAN_PREVIEW_DATABASE_URL || "" : env.DATABASE_URL || env.POSTGRES_URL || "");
/** Made-up starter data may be loaded only where it can't be mistaken for the real plan. */
export const mayStartFromSample = (env = process.env) => ["development", "preview"].includes(env.VERCEL_ENV ?? "");

let db;
function sql() {
  const url = databaseUrl();
  if (!url) throw new Error("No database: set DATABASE_URL (previews: PLAN_PREVIEW_DATABASE_URL)");
  return (db ??= neon(url));
}
const run = (text, params = []) => sql().query(text, params);

let ready;
export async function ensure() {
  ready ??= (async () => {
    await run(`CREATE TABLE IF NOT EXISTS ${TABLE} (
      id text PRIMARY KEY, name text NOT NULL, owner text NOT NULL DEFAULT '', start_on date, end_on date,
      depends_on text[] NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
      updated_at timestamptz NOT NULL DEFAULT now())`);
    await run(`ALTER TABLE ${TABLE} ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'step'`);
    await run(`ALTER TABLE ${TABLE} ADD COLUMN IF NOT EXISTS locked boolean NOT NULL DEFAULT false`);
    // The parts column is added by `npm run migrate`, never by the live site itself: the code works without it (see hasParts).
    // Development, previews and tests, whose databases are throwaway, get it automatically.
    if (mayStartFromSample()) for (const statement of migrationStatements(TABLE)) await run(statement);
    const [{ n }] = await run(`SELECT count(*)::int AS n FROM ${TABLE}`);
    if (n === 0 && mayStartFromSample()) {
      for (const i of seedItems()) await insert(i);
    }
    await foldKeyDates();
  })();
  await ready;
}

const insert = (i) => run(
  `INSERT INTO ${TABLE} (id, name, owner, start_on, end_on, depends_on, status, notes, kind, locked${i.parts?.length ? ", parts" : ""}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10${i.parts?.length ? ",$11::jsonb" : ""})`,
  [i.id, i.name, i.owner, i.start || null, i.end || null, i.dependsOn, i.status, i.notes, i.kind ?? "step", Boolean(i.locked), ...(i.parts?.length ? [JSON.stringify(i.parts)] : [])]);

/**
 * Whether the parts column exists. The site is deployed before the database update is run, so everything about parts has to
 * work without it: reads show no parts, other edits are unaffected, and only a change to parts is refused. A "no" is checked
 * again on the next request, so running the update takes effect without a redeploy.
 */
let partsColumn = false;
async function hasParts() {
  if (partsColumn) return true;
  const found = await run(`SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = 'parts'`, [TABLE]);
  return (partsColumn = found.length > 0);
}

/** Key dates used to live in their own table; they become milestones under group 0, once, then that table goes. */
async function foldKeyDates() {
  const [{ t }] = await run(`SELECT to_regclass($1)::text AS t`, [KEYS]);
  if (!t) return;
  const keys = await run(`SELECT * FROM ${KEYS} ORDER BY on_date, id`);
  if (keys.length) {
    const all = (await run(`SELECT id, name FROM ${TABLE}`)).map(fromRow);
    if (!all.some((i) => i.id === "0")) await insert({ id: "0", name: "Milestones", owner: "", start: "", end: "", dependsOn: [], status: "", notes: "", kind: "step", locked: false });
    for (const k of keys) {
      const id = nextChildId(all, "0");
      await insert({ id, name: k.name, owner: "", start: iso(k.on_date), end: iso(k.on_date), dependsOn: [], status: k.status || "Not started", notes: k.notes, kind: "milestone", locked: true });
      all.push({ id, name: k.name });
    }
  }
  await run(`DROP TABLE ${KEYS}`);
}

const iso = (d) => (d ? (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)) : "");
const fromRow = (r) => ({ id: r.id, name: r.name, owner: r.owner, start: iso(r.start_on), end: iso(r.end_on), dependsOn: r.depends_on ?? [], status: r.status, notes: r.notes,
  kind: KINDS.includes(r.kind) ? r.kind : "step", locked: Boolean(r.locked), parts: cleanParts(r.parts, false) });

// ---- Pure logic, shared with the tests ----

/** IDs in tree order: 1, 1.1, 1.2, 1.10, 2 (numeric per segment). */
export const compareIds = (a, b) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return 0;
};
export const isUnder = (id, parentId) => id.startsWith(parentId + ".");

export function nextChildId(items, parentId) {
  const depth = parentId.split(".").length;
  const max = items.filter((i) => isUnder(i.id, parentId)).reduce((m, i) => {
    const path = i.id.split(".");
    return path.length === depth + 1 ? Math.max(m, Number(path[depth]) || 0) : m;
  }, 0);
  return `${parentId}.${max + 1}`;
}

export function rolledStatus(statuses) {
  if (statuses.length && statuses.every((s) => s === "Done")) return "Done";
  if (statuses.some((s) => s === "Blocked")) return "Blocked";
  if (statuses.some((s) => s === "In progress" || s === "Done")) return "In progress";
  return "Not started";
}

/** Phases (and any item with steps under it) take their dates and status from the steps beneath. */
export function rollUp(items) {
  const sorted = [...items].sort((a, b) => compareIds(a.id, b.id));
  return sorted.map((s) => {
    const below = sorted.filter((o) => isUnder(o.id, s.id));
    if (!below.length) return { ...s, leaf: true, rolledStart: s.start, rolledEnd: s.kind === "milestone" ? s.start : s.end, rolledStatus: s.status, stepsBelow: 0, doneBelow: 0 };
    const leaves = below.filter((o) => !below.some((x) => isUnder(x.id, o.id)));
    const starts = leaves.map((o) => o.start).filter(Boolean), ends = leaves.map((o) => o.end).filter(Boolean);
    return { ...s, leaf: false, rolledStart: starts.length ? starts.sort()[0] : "", rolledEnd: ends.length ? ends.sort().at(-1) : "",
      rolledStatus: rolledStatus(leaves.map((o) => o.status)), stepsBelow: leaves.length, doneBelow: leaves.filter((o) => o.status === "Done").length };
  });
}

/** Items whose last day has passed and that aren't Done; a milestone counts by its one date. The same rule as isLate() in src/lib/plan.js. */
export const lateCount = (items, today) => items.filter((s) => s.status !== "Done" && ((s.kind === "milestone" ? s.start : s.end) || "9999") < today).length;

export function summarize(items, today = new Date().toISOString().slice(0, 10)) {
  const leaves = items.filter((s) => s.leaf && s.kind !== "milestone");
  const milestones = items.filter((s) => s.leaf && s.kind === "milestone");
  const dated = leaves.filter((s) => s.start && s.end);
  const open = dated.filter((s) => s.status !== "Done");
  const current = items.find((s) => !s.id.includes(".") && s.rolledStatus !== "Done" && leaves.some((l) => isUnder(l.id, s.id)));  // a group of only milestones is not a phase
  const next = open.sort((a, b) => a.start.localeCompare(b.start) || compareIds(a.id, b.id))[0];
  return {
    steps: leaves.length, milestones: milestones.length, done: leaves.filter((s) => s.status === "Done").length,
    inProgress: leaves.filter((s) => s.status === "In progress").length, blocked: leaves.filter((s) => s.status === "Blocked").length,
    unscheduled: leaves.length - dated.length, unassigned: leaves.filter((s) => !s.owner && s.status !== "Done").length,
    overdue: lateCount([...leaves, ...milestones], today), finish: dated.map((s) => s.end).sort().at(-1) ?? "",
    nextUp: next?.id ?? "", currentPhase: current?.id ?? "",
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v) => String(v ?? "").trim();
const ITEM_ID = /^\d+(\.\d+)*$/;

/**
 * The BOM parts a step needs: [{ id, name }], the part's Item ID in the sheet and its name when it was linked (the name is how
 * a renumbered or renamed part is noticed later). When `strict` a bad entry throws; otherwise (reading what is stored) it is dropped.
 */
export function cleanParts(value, strict = false) {
  let list = value;
  if (typeof list === "string") { try { list = JSON.parse(list); } catch { list = null; } }
  if (!Array.isArray(list)) { if (strict && value != null && value !== "") throw new PlanError("Parts must be a list"); return []; }
  const out = [], seen = new Set();
  for (const p of list) {
    const id = text(p?.id), name = text(p?.name);
    if (!ITEM_ID.test(id) || !name || name.length > 500) { if (strict) throw new PlanError("Each part needs its BOM item number and name"); continue; }
    if (!seen.has(id)) { seen.add(id); out.push({ id, name }); }
  }
  if (strict && out.length > MAX_PARTS) throw new PlanError(`A step can name at most ${MAX_PARTS} parts`);
  return out;
}

/** Checks one field's value and returns what to store. Throws a PlanError the page can show. */
export function clean(field, value, all, selfId) {
  if (!FIELDS.includes(field)) throw new PlanError(`That field cannot be edited: ${field}`);
  if (field === "dependsOn") {
    const deps = (Array.isArray(value) ? value : text(value).split(",")).map(text).filter(Boolean);
    for (const d of deps) {
      if (d === selfId) throw new PlanError("A step cannot depend on itself");
      if (!all.some((i) => i.id === d)) throw new PlanError(`No step with ID ${d}`);
    }
    return [...new Set(deps)];
  }
  if (field === "locked") return value === true || value === "true" || value === 1;
  if (field === "parts") return cleanParts(value, true);
  const t = text(value);
  if (field === "kind") { if (!KINDS.includes(t)) throw new PlanError(`Kind must be one of: ${KINDS.join(", ")}`); return t; }
  if (t.length > (field === "notes" ? 2000 : 500)) throw new PlanError(`${field} is too long`);
  if (field === "name" && !t) throw new PlanError("Description is required");
  if ((field === "start" || field === "end") && t && (!DATE.test(t) || new Date(t + "T00:00:00Z").toISOString().slice(0, 10) !== t)) throw new PlanError("Dates must look like 2027-09-15");
  return t;
}
const same = (field, a, b) => (field === "parts" ? JSON.stringify(cleanParts(a)) === JSON.stringify(cleanParts(b)) : field === "dependsOn" ? [...(Array.isArray(a) ? a : text(a).split(","))].map(text).filter(Boolean).join(",") === (b ?? []).join(",")
  : field === "locked" ? Boolean(a === true || a === "true" || a === 1) === Boolean(b) : text(a) === text(b));

// ---- Reads and writes ----

export async function readPlan() {
  await ensure();
  const items = rollUp((await run(`SELECT * FROM ${TABLE}`)).map(fromRow));
  return { syncedAt: new Date().toISOString(), environment: process.env.VERCEL_ENV ?? "", steps: items, totals: summarize(items), options: { status: STATUSES, kind: KINDS, people: peopleIn(items), partLinks: await hasParts() } };
}

/** The roster plus anyone already named as an owner, for the people dropdowns. */
export const peopleIn = (items) => [...new Set([...PEOPLE, ...items.flatMap((i) => String(i.owner ?? "").split(",").map((o) => o.trim()).filter(Boolean))])].sort((a, b) => a.localeCompare(b));

export async function apply(request) {
  await ensure();
  const all = (await run(`SELECT * FROM ${TABLE}`)).map(fromRow);
  const find = (id) => {
    const item = all.find((i) => i.id === id);
    if (!item) throw new PlanError(`Item ${id} is no longer in the plan. Reload the page.`);
    return item;
  };
  switch (request.action) {
    case "update": {
      const item = find(request.id);
      if (item.name !== request.expectName) throw new PlanError(CHANGED);
      const fields = Object.keys(request.changes ?? {});
      const values = Object.fromEntries(fields.map((f) => [f, clean(f, request.changes[f], all, item.id)]));
      for (const f of fields) if (!same(f, request.expect?.[f], item[f])) throw new PlanError(CHANGED);
      const kind = "kind" in values ? values.kind : item.kind;
      if (fields.includes("parts") && !(await hasParts())) throw new PlanError(NO_LINKS);
      if (kind === "milestone" && ("start" in values || "end" in values || "kind" in values)) {
        // A milestone is one date: whichever date was given is the date.
        const on = "start" in values ? values.start : "end" in values ? values.end : item.start || item.end;
        values.start = on; values.end = on; if (!fields.includes("start")) fields.push("start"); if (!fields.includes("end")) fields.push("end");
      }
      const start = "start" in values ? values.start : item.start, end = "end" in values ? values.end : item.end;
      if (start && end && end < start) throw new PlanError("The end date is before the start date");
      if (!fields.length) return { ok: true, id: item.id };
      // The WHERE clause repeats the checks, so an edit made in between is caught.
      const params = [item.id, item.name];
      const param = (f, v) => (f === "parts" ? JSON.stringify(v) : f === "start" || f === "end" ? v || null : v);
      const cast = (f) => (f === "parts" ? "::jsonb" : "");
      const sets = fields.map((f) => { params.push(param(f, values[f])); return `${COLUMN[f]} = $${params.length}${cast(f)}`; });
      const guarded = fields.filter((f) => f in (request.expect ?? {}) || !(kind === "milestone" && (f === "start" || f === "end")));
      const guards = guarded.map((f) => { params.push(param(f, item[f])); return `${COLUMN[f]} IS NOT DISTINCT FROM $${params.length}${cast(f)}`; });
      const rows = await run(`UPDATE ${TABLE} SET ${sets.join(", ")}, updated_at = now() WHERE id = $1 AND name = $2 AND ${guards.join(" AND ")} RETURNING id`, params);
      if (!rows.length) throw new PlanError(CHANGED);
      return { ok: true, id: item.id };
    }
    case "create": {
      const parent = find(request.parentId);
      const id = nextChildId(all, parent.id);
      const given = { status: "Not started", kind: "step", locked: false, ...(request.values ?? {}) };
      const values = Object.fromEntries(FIELDS.map((f) => [f, f in given ? clean(f, given[f], all, id) : f === "dependsOn" || f === "parts" ? [] : f === "locked" ? false : ""]));
      if (values.parts.length && !(await hasParts())) throw new PlanError(NO_LINKS);
      if (values.kind === "milestone") { const on = values.start || values.end; values.start = on; values.end = on; }
      if (values.start && values.end && values.end < values.start) throw new PlanError("The end date is before the start date");
      try { await insert({ id, ...values }); }
      catch (e) { if (/duplicate key/.test(e.message)) throw new PlanError("Someone else added a step at the same moment. Try again."); throw e; }
      return { ok: true, id };
    }
    case "delete": {
      const item = find(request.id);
      if (item.name !== request.expectName) throw new PlanError(CHANGED);
      const gone = all.filter((i) => i.id === item.id || isUnder(i.id, item.id)).map((i) => i.id);
      if (gone.length !== request.count) throw new PlanError(CHANGED);
      await sql().transaction((tx) => [
        tx.query(`DELETE FROM ${TABLE} WHERE id = ANY($1)`, [gone]),
        tx.query(`UPDATE ${TABLE} SET depends_on = ARRAY(SELECT d FROM unnest(depends_on) AS d WHERE NOT d = ANY($1)), updated_at = now() WHERE depends_on && $1`, [gone]),
      ]);
      return { ok: true, id: item.id };
    }
    default:
      throw new PlanError("Unknown action");
  }
}
