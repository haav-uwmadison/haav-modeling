// The process page's pure logic: what is late or happening now, which steps wait on which, and the flat list of
// rows that the table and the chart both draw, so they always show the same tasks in the same order.
import { lineage, people } from "./bom.js";

export const ROW_HEIGHT = 34;
export const NO_OWNER = "No owner";

const pad = (n) => String(n).padStart(2, "0");
/** A Date as YYYY-MM-DD in the viewer's own time zone (a plan's days are calendar days, not UTC instants). */
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDay(new Date());
export const addDays = (iso, days) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + days); return isoDay(d); };
/** Whole days from a to b (b - a), unaffected by daylight saving. */
export const daysBetween = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);

const isMilestone = (s) => s.leaf && s.kind === "milestone";
const finish = (s) => (isMilestone(s) ? s.start : s.end);

/** A step whose last day has passed and that isn't Done. Milestones count by their one date. */
export const isLate = (s, now) => Boolean(s.leaf && finish(s) && finish(s) < now && s.status !== "Done");
/** Every late step and milestone in `nodes`: the one definition behind the summary tile, the footer and the Late filter. */
export const lateItems = (nodes, now) => nodes.filter((n) => isLate(n, now));
/** A step under way today: marked In progress, or not finished and scheduled across today. */
export const isActive = (s, now) => Boolean(s.leaf && !isMilestone(s) && s.status !== "Done" && (s.status === "In progress" || (s.start && s.end && s.start <= now && now <= s.end)));

/**
 * The steps this one waits on that are still running after it starts: [{ id, end }]. A step may begin the day its
 * predecessor ends. Missing dates, unknown ids and steps that are Done raise nothing.
 */
export function dependencyIssues(step, byId) {
  if (!step.leaf || !step.start) return [];
  return step.dependsOn.map((id) => byId.get(id)).filter((p) => p && p.status !== "Done" && finish(p) && finish(p) > step.start).map((p) => ({ id: p.id, end: finish(p) }));
}

/** What a step waits on, and what waits on it (direct links only), as sets of ids. */
export function relatives(id, nodes) {
  const me = nodes.find((n) => n.id === id);
  const needs = new Set(me?.leaf ? me.dependsOn : []);
  const blocks = new Set(nodes.filter((n) => n.leaf && n.dependsOn.includes(id)).map((n) => n.id));
  return { needs, blocks };
}

export const STATUS_LATE = "__late";
export const STATUS_NOW = "__now";
export const STATUS_SHORT = "__short";  // starting soon (or late) with parts that aren't ordered

/** Like the BOM's filterTree, plus "Late" and "Happening now" in the status filter; a match also shows everything above it. */
export function matchSteps(nodes, { q = "", section = "", owner = "", status = "" }, now = today(), short = new Set()) {
  const needle = q.trim().toLowerCase();
  const text = (x) => [x.id, x.name, x.owner, x.notes, x.status].join(" ").toLowerCase();
  const okStatus = (n) => {
    if (!status) return true;
    if (!n.leaf) return false;
    if (status === STATUS_LATE) return isLate(n, now);
    if (status === STATUS_NOW) return isActive(n, now);
    if (status === STATUS_SHORT) return short.has(n.id);
    return (n.status || "-") === status;
  };
  const matched = new Set(nodes.filter((n) => {
    const path = lineage(n);
    return (!section || path.some((x) => x.id === section)) && okStatus(n) && (!owner || (n.leaf && people(n.owner).includes(owner))) &&
      (!needle || path.some((x) => text(x).includes(needle)));
  }));
  return { matched, visible: new Set([...matched].flatMap(lineage)), forcedOpen: needle !== "" || Boolean(status) };
}

/**
 * The rows both panes draw, top to bottom. Phase mode follows the plan's own tree. Person mode keeps the milestones group
 * as it is, then makes a group per owner holding that person's steps (a shared step sits under each owner).
 * `closed` holds item ids (and "@Name" for person groups). A row is
 * { key, id, node, depth, kind: "group" | "phase" | "step" | "milestone", branch, open, name, start, end, count }.
 */
export function buildRows(tree, { visible, forcedOpen }, closed, groupBy = "phase") {
  const rows = [];
  const open = (id) => forcedOpen || !closed.has(id);
  const walk = (n, depth, prefix) => {
    if (!visible.has(n)) return;
    const branch = !n.leaf;
    const isOpen = branch && open(n.id);
    rows.push({ key: `${prefix}${n.id}`, id: n.id, node: n, depth, kind: branch ? "phase" : n.kind === "milestone" ? "milestone" : "step", branch, open: isOpen, name: n.name, start: n.rolledStart, end: n.rolledEnd });
    if (isOpen) for (const c of n.children) walk(c, depth + 1, prefix);
  };
  if (groupBy !== "person") {
    for (const r of tree.roots) walk(r, 0, "");
    return rows;
  }
  const milestones = tree.byId.get("0");
  for (const r of tree.roots) if (r === milestones) walk(r, 0, "");
  const work = tree.nodes.filter((n) => n.leaf && n.kind !== "milestone" && visible.has(n));
  const names = [...new Set(work.flatMap((s) => people(s.owner)))].sort((a, b) => a.localeCompare(b));
  const groups = [...names.map((name) => [name, work.filter((s) => people(s.owner).includes(name))]), [NO_OWNER, work.filter((s) => !people(s.owner).length)]].filter(([, list]) => list.length);
  for (const [name, list] of groups) {
    const gid = `@${name}`, isOpen = open(gid);
    const starts = list.map((s) => s.rolledStart).filter(Boolean).sort(), ends = list.map((s) => s.rolledEnd).filter(Boolean).sort();
    rows.push({ key: gid, id: gid, node: null, depth: 0, kind: "group", branch: true, open: isOpen, name, start: starts[0] ?? "", end: ends.at(-1) ?? "", count: list.length, done: list.filter((s) => s.status === "Done").length });
    if (isOpen) for (const s of list) rows.push({ key: `${gid}:${s.id}`, id: s.id, node: s, depth: 1, kind: "step", branch: false, open: false, name: s.name, start: s.rolledStart, end: s.rolledEnd });
  }
  return rows;
}

/**
 * Where the chart's left edge sits when it opens: today a third of the way in, so the recent past and the weeks ahead are both
 * there. If the next work starts beyond the pane's middle (a plan that begins weeks from now), that work leads instead, so the
 * chart doesn't open on an empty grid with the first bars cut off at the edge. Positions are pixels along the time axis.
 */
export function openingLeft({ todayX, nextX = null, width }) {
  const atToday = Math.max(0, todayX - width / 3);
  if (nextX == null || nextX - atToday <= width * 0.55) return atToday;
  return Math.max(0, nextX - width * 0.15);
}

/** The row's top edge in a pane that starts at its first row. */
export const rowTop = (index) => index * ROW_HEIGHT;

/** Which of a split's three layouts is on screen: both, only the table, or only the chart. Narrow windows can't fit both. */
export function layoutFor({ mode, width, minPane = 320, narrowBelow = 880 }) {
  if (width < narrowBelow) return { split: false, show: mode === "chart" ? "chart" : "table", narrow: true };
  if (mode === "table" || mode === "chart") return { split: false, show: mode, narrow: false };
  return { split: true, show: "both", narrow: false, minPane };
}

/** Keeps the divider away from both edges so neither pane is squeezed to nothing. */
export const clampLeft = (left, total, min = 320) => Math.max(min, Math.min(left, total - min));

/**
 * A step as the page should show it while changes to it are still being saved: `waiting` is { field: { value } }.
 * Both panes read the result, so an edit made in one shows in the other at once. A phase's roll-up catches up on the reload.
 */
export function overlayPending(step, waiting) {
  if (!waiting || !Object.keys(waiting).length) return step;
  const next = { ...step };
  for (const [field, { value }] of Object.entries(waiting)) next[field] = field === "dependsOn" || field === "parts" ? [...value] : value;
  if (step.kind === "milestone" && "start" in waiting) next.end = next.start;
  if (step.leaf) {
    if ("start" in waiting || "end" in waiting) { next.rolledStart = next.start; next.rolledEnd = step.kind === "milestone" ? next.start : next.end; }
    if ("status" in waiting) next.rolledStatus = next.status;
  }
  return next;
}
