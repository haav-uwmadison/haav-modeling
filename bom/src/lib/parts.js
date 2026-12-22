// Which BOM parts a fabrication step needs, and whether they are here. Pure functions, so the table, the chart, the editor
// and the BOM page all give the same answer, and the tests can pin it down.
//
// What the BOM records (the sheet's Status column): Not ordered / Ordered / Received for bought parts, and Fabricated for
// made ones. It has no lead time, expected date or order date. A part's status therefore says only where it is in that
// short list; the readiness shown is as good as the sheet is kept up to date, and a blank status counts as unknown.
import { addDays } from "./plan.js";

/** How far ahead a step counts as "starting soon" for the parts warning. */
export const SOON_DAYS = 14;

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const HERE = new Set(["received", "fabricated"]);
const COMING = new Set(["ordered", "in progress"]);
const TODO = new Set(["not ordered", "not started", "purchase from makerspace"]);

/** "here" (in hand), "coming" (ordered or being made), "todo" (not ordered yet), or "unknown" (blank or not one the page knows). */
export function statusClass(status) {
  const s = norm(status);
  return HERE.has(s) ? "here" : COMING.has(s) ? "coming" : TODO.has(s) ? "todo" : "unknown";
}

/** The BOM as the readiness code wants it: `ok` is false while it is loading or can't be read, so nothing is shown as ready. */
export function indexBom(items, ok = true) {
  const list = Array.isArray(items) ? items : [];
  const byId = new Map(list.map((i) => [i.id, i]));
  const byName = new Map();
  for (const i of list) byName.set(norm(i.name), [...(byName.get(norm(i.name)) ?? []), i]);
  return { ok: Boolean(ok), items: list, byId, byName };
}

/** The part-level items under an assembly (its leaves), or the item itself when it is a part. */
const leavesOf = (item, bom) => (item.leaf ? [item] : bom.items.filter((i) => i.leaf && i.id.startsWith(item.id + ".")));

/** The worst of several classes, for an assembly: not ordered beats unknown beats ordered beats here. */
const WORST = ["todo", "unknown", "coming", "here"];
const worst = (classes) => WORST.find((c) => classes.includes(c)) ?? "unknown";

/**
 * One saved link ({ id, name }) against the BOM now. Returns
 *   { link, item, state, status, problem, here, total }
 * `state` is here | coming | todo | unknown; `problem` is "" or why it can't be trusted:
 *   unreadable  the BOM can't be read right now (state unknown);
 *   missing     no item with that number or that name any more (unknown);
 *   renamed     the number is still there but under another name: renamed, or a different part took its place (unknown until accepted);
 *   moved       the name was found under another number (still used: the name is the stronger clue, and `item` says where it went);
 *   ambiguous   the number is gone and several items share the name (unknown);
 *   no status   the sheet has no status for it (unknown).
 * An assembly is here when its own status says so, else when all its parts are; `here` and `total` count its parts.
 */
export function resolvePart(link, bom) {
  const base = { link, item: null, state: "unknown", status: "", problem: "", here: 0, total: 1 };
  if (!bom.ok) return { ...base, problem: "unreadable" };
  const byId = bom.byId.get(link.id);
  let item = null, problem = "";
  if (byId && norm(byId.name) === norm(link.name)) item = byId;
  else {
    const same = bom.byName.get(norm(link.name)) ?? [];
    if (same.length === 1) { item = same[0]; problem = "moved"; }
    else if (byId) return { ...base, item: byId, problem: "renamed" };
    else return { ...base, problem: same.length > 1 ? "ambiguous" : "missing" };
  }
  const leaves = leavesOf(item, bom);
  const own = statusClass(item.status);
  const classes = leaves.map((l) => statusClass(l.status));
  let state;
  if (item.leaf) state = own;
  else if (own === "here") state = "here";
  else state = leaves.length ? worst(classes) : "unknown";
  const total = item.leaf ? 1 : leaves.length;
  const here = item.leaf ? (own === "here" ? 1 : 0) : state === "here" && own === "here" ? total : classes.filter((c) => c === "here").length;
  const noStatus = item.leaf && state === "unknown";
  return { link, item, state, status: item.leaf ? item.status : state === "here" ? "All here" : "", problem: problem || (noStatus ? "no status" : ""), here, total };
}

/** Whether a step still needs its parts soon: not Done, and starting within SOON_DAYS (or already started, or late). */
export function startsSoon(step, now) {
  if (!step.leaf || step.kind === "milestone" || step.status === "Done") return false;
  return Boolean(step.start && step.start <= addDays(now, SOON_DAYS));
}

/**
 * The readiness of one step's linked parts, or null when it has none (so nothing is drawn).
 *   level  "ready" all here | "waiting" some ordered, none unordered | "short" at least one not ordered or not found | "unknown" can't tell
 *   label  "2 of 3 here", or "Status unknown" when the BOM can't be read
 *   alert  not Done, starting soon or late, and a part is not ordered (or can't be found): the case to spot
 * An unreadable BOM is never an alert and never ready: it says unknown.
 */
export function stepReadiness(step, bom, now) {
  const links = step.parts ?? [];
  if (!links.length || !step.leaf || step.kind === "milestone") return null;
  const parts = links.map((l) => resolvePart(l, bom));
  const count = (state) => parts.filter((p) => p.state === state).length;
  const total = parts.length, here = count("here"), coming = count("coming"), todo = count("todo");
  const unknown = total - here - coming - todo;
  const gone = parts.filter((p) => p.problem === "missing" || p.problem === "ambiguous").length;
  const soon = startsSoon(step, now);
  const late = Boolean(step.status !== "Done" && step.end && step.end < now);
  let level;
  if (!bom.ok) level = "unknown";
  else if (todo || gone) level = "short";
  else if (unknown) level = "unknown";
  else if (coming) level = "waiting";
  else level = "ready";
  const alert = bom.ok && soon && (todo > 0 || gone > 0);
  const label = !bom.ok ? "Status unknown" : `${here} of ${total} here`;
  const detail = !bom.ok ? "the BOM can't be read right now" : [todo && `${todo} not ordered`, gone && `${gone} not found in the BOM`, coming && `${coming} on the way`, unknown - gone > 0 && `${unknown - gone} unclear`].filter(Boolean).join(", ");
  return { parts, total, here, coming, todo, unknown, level, label, detail, alert, soon, late, done: step.status === "Done" };
}

/** The ids of the steps whose parts are a problem now (the "Parts short" filter and the footer count). */
export function stepsShort(nodes, bom, now) {
  return new Set(nodes.filter((n) => stepReadiness(n, bom, now)?.alert).map((n) => n.id));
}

/** Items matching a search (number, name, supplier, part number), best first, for the editor's picker. */
export function searchParts(items, query, skip = new Set(), limit = 8) {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const rank = (i) => {
    const hay = norm([i.id, i.name, i.supplier, i.partNumber].join(" "));
    if (!words.every((w) => hay.includes(w))) return -1;
    return norm(i.name).startsWith(words[0]) ? 0 : norm(i.name).includes(words[0]) ? 1 : 2;
  };
  return items.filter((i) => !skip.has(i.id)).map((i) => [rank(i), i]).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0] || a[1].id.localeCompare(b[1].id, undefined, { numeric: true })).slice(0, limit).map(([, i]) => i);
}

/** The steps (not Done) that need each BOM item, for the BOM page: Map of current item id -> [{ id, name }]. */
export function stepsNeeding(steps, bom) {
  const out = new Map();
  if (!bom.ok) return out;
  for (const s of steps) {
    if (!s.leaf || s.status === "Done") continue;
    for (const link of s.parts ?? []) {
      const r = resolvePart(link, bom);
      if (!r.item || (r.problem && r.problem !== "moved" && r.problem !== "no status")) continue;
      out.set(r.item.id, [...(out.get(r.item.id) ?? []), { id: s.id, name: s.name }]);
    }
  }
  return out;
}
