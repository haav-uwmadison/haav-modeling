import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTree } from "../src/lib/bom.js";
import { addDays, buildRows, overlayPending, clampLeft, daysBetween, openingLeft, dependencyIssues, isActive, isLate, isoDay, layoutFor, matchSteps, relatives, STATUS_LATE, STATUS_NOW } from "../src/lib/plan.js";
import { rollUp } from "../server/plan.mjs";

const NOW = "2027-05-19";
const raw = (id, name, extra = {}) => ({ id, name, owner: "", start: "", end: "", dependsOn: [], status: "Not started", notes: "", kind: "step", locked: false, ...extra });
const items = rollUp([
  raw("0", "Milestones", { status: "" }),
  raw("0.1", "Check-in", { kind: "milestone", start: "2027-05-09", end: "2027-05-09", status: "Done" }),
  raw("0.2", "Trial", { kind: "milestone", start: "2027-05-31", end: "2027-05-31" }),
  raw("1", "Frame", { status: "" }),
  raw("1.1", "Cut panels", { owner: "Ann", start: "2027-05-10", end: "2027-05-14", status: "Done" }),
  raw("1.2", "Fit panels", { owner: "Ann, Bo", start: "2027-05-17", end: "2027-05-21", status: "In progress", dependsOn: ["1.1"] }),
  raw("1.3", "Fit braces", { owner: "Bo", start: "2027-05-11", end: "2027-05-18", dependsOn: ["1.2"] }),  // starts before 1.2 ends, and is late
  raw("2", "Power", { status: "" }),
  raw("2.1", "Cells", { start: "2027-05-24", end: "2027-05-28" }),
  raw("2.2", "Undated", {}),
]);
const tree = buildTree(items);
const step = (id) => tree.byId.get(id);

test("dates: local-day strings, adding days across a month, and whole-day differences", () => {
  assert.equal(isoDay(new Date(2027, 0, 5, 23, 59)), "2027-01-05");
  assert.equal(addDays("2027-01-30", 3), "2027-02-02");
  assert.equal(addDays("2027-09-01", -1), "2027-08-31");
  assert.equal(daysBetween("2027-11-06", "2027-11-08"), 2);  // across the US clock change: still two days
  assert.equal(daysBetween("2027-05-19", "2027-05-19"), 0);
});

test("late means the last day has passed and the step isn't Done; a milestone counts by its date", () => {
  assert.equal(isLate(step("1.3"), NOW), true);   // ended May 18, not started
  assert.equal(isLate(step("1.1"), NOW), false);  // done
  assert.equal(isLate(step("1.2"), NOW), false);  // ends May 21
  assert.equal(isLate(step("0.1"), NOW), false);  // a done milestone
  assert.equal(isLate({ ...step("0.2") }, "2027-06-01"), true);
  assert.equal(isLate(step("1"), NOW), false);     // a phase is never late itself
  assert.equal(isLate(step("2.2"), NOW), false);   // no dates
});

test("happening now: In progress, or scheduled across today and not Done", () => {
  assert.equal(isActive(step("1.2"), NOW), true);
  assert.equal(isActive(step("1.1"), NOW), false);
  assert.equal(isActive(step("2.1"), NOW), false);  // starts next week
  assert.equal(isActive({ ...step("1.3"), start: "2027-05-11", end: "2027-05-24" }, NOW), true);  // not marked, but today is inside its dates
  assert.equal(isActive(step("0.2"), NOW), false);  // milestones aren't "under way"
});

test("a step that starts before something it waits on has finished is flagged; same-day handoffs and Done steps are not", () => {
  assert.deepEqual(dependencyIssues(step("1.3"), tree.byId), [{ id: "1.2", end: "2027-05-21" }]);
  assert.deepEqual(dependencyIssues(step("1.2"), tree.byId), []);  // 1.1 is Done
  const same = { ...step("1.3"), start: "2027-05-21" };
  assert.deepEqual(dependencyIssues(same, tree.byId), []);
  assert.deepEqual(dependencyIssues(step("2.2"), tree.byId), []);  // no dates
  assert.deepEqual(dependencyIssues({ ...step("1.3"), dependsOn: ["9.9"] }, tree.byId), []);  // unknown id
});

test("relatives lists what a step waits on and what waits on it", () => {
  const { needs, blocks } = relatives("1.2", tree.nodes);
  assert.deepEqual([...needs], ["1.1"]);
  assert.deepEqual([...blocks], ["1.3"]);
  assert.deepEqual([...relatives("1", tree.nodes).needs], []);
});

test("filters: late, happening now, owner (inside a shared cell), phase, search", () => {
  const ids = (f) => [...matchSteps(tree.nodes, f, NOW).matched].filter((n) => n.leaf).map((n) => n.id);
  assert.deepEqual(ids({ status: STATUS_LATE }), ["1.3"]);
  assert.deepEqual(ids({ status: STATUS_NOW }), ["1.2"]);
  assert.deepEqual(ids({ owner: "Bo" }), ["1.2", "1.3"]);
  assert.deepEqual(ids({ section: "2" }), ["2.1", "2.2"]);
  assert.deepEqual(ids({ q: "fit pa" }), ["1.2"]);
  const late = matchSteps(tree.nodes, { status: STATUS_LATE }, NOW);
  assert.deepEqual([...late.visible].map((n) => n.id).sort(), ["1", "1.3"]);  // the match and what's above it
  assert.equal(late.forcedOpen, true);
});

test("rows: the plan's tree, collapsed groups hide their children, a filter shows only matches", () => {
  const all = matchSteps(tree.nodes, {}, NOW);
  const keys = (rows) => rows.map((r) => r.key);
  assert.deepEqual(keys(buildRows(tree, all, new Set(["0"]))), ["0", "1", "1.1", "1.2", "1.3", "2", "2.1", "2.2"]);
  assert.deepEqual(keys(buildRows(tree, all, new Set(["0", "1"]))), ["0", "1", "2", "2.1", "2.2"]);
  const rows = buildRows(tree, all, new Set());
  assert.deepEqual(rows.map((r) => r.kind), ["phase", "milestone", "milestone", "phase", "step", "step", "step", "phase", "step", "step"]);
  assert.deepEqual(rows.map((r) => r.depth), [0, 1, 1, 0, 1, 1, 1, 0, 1, 1]);
  const late = buildRows(tree, matchSteps(tree.nodes, { status: STATUS_LATE }, NOW), new Set(["1"]));
  assert.deepEqual(keys(late), ["1", "1.3"]);  // a filter opens what it needs
});

test("rows by person: milestones stay, a shared step sits under each owner, unowned steps get their own group", () => {
  const rows = buildRows(tree, matchSteps(tree.nodes, {}, NOW), new Set(["0"]), "person");
  assert.deepEqual(rows.map((r) => r.key), ["0", "@Ann", "@Ann:1.1", "@Ann:1.2", "@Bo", "@Bo:1.2", "@Bo:1.3", "@No owner", "@No owner:2.1", "@No owner:2.2"]);
  assert.deepEqual(rows.filter((r) => r.id === "1.2").map((r) => r.key), ["@Ann:1.2", "@Bo:1.2"]);  // one item, two rows
  const ann = rows.find((r) => r.key === "@Ann");
  assert.deepEqual([ann.kind, ann.count, ann.done, ann.start, ann.end], ["group", 2, 1, "2027-05-10", "2027-05-21"]);
  const closed = buildRows(tree, matchSteps(tree.nodes, {}, NOW), new Set(["0", "@Ann"]), "person");
  assert.ok(!closed.some((r) => r.key === "@Ann:1.1") && closed.some((r) => r.key === "@Bo:1.2"));
});

test("layout: both panes when there is room, one at a time on a narrow window or when one is collapsed", () => {
  assert.deepEqual(layoutFor({ mode: "split", width: 1400 }), { split: true, show: "both", narrow: false, minPane: 320 });
  assert.deepEqual(layoutFor({ mode: "table", width: 1400 }), { split: false, show: "table", narrow: false });
  assert.deepEqual(layoutFor({ mode: "chart", width: 1400 }), { split: false, show: "chart", narrow: false });
  assert.deepEqual(layoutFor({ mode: "split", width: 600 }), { split: false, show: "table", narrow: true });
  assert.deepEqual(layoutFor({ mode: "chart", width: 600 }), { split: false, show: "chart", narrow: true });
  assert.equal(clampLeft(100, 1000), 320);
  assert.equal(clampLeft(900, 1000), 680);
  assert.equal(clampLeft(500, 1000), 500);
});

test("a change still being saved shows at once: dates, status and dependencies override the stored values", () => {
  const s = step("1.2");
  const moved = overlayPending(s, { start: { value: "2027-05-31", ticket: 1 }, end: { value: "2027-06-03", ticket: 1 } });
  assert.deepEqual([moved.start, moved.end, moved.rolledStart, moved.rolledEnd], ["2027-05-31", "2027-06-03", "2027-05-31", "2027-06-03"]);
  assert.equal(s.start, "2027-05-17");  // the stored step is untouched
  assert.equal(overlayPending(s, { status: { value: "Done" } }).rolledStatus, "Done");
  assert.deepEqual(overlayPending(s, { dependsOn: { value: ["1.1", "2.1"] } }).dependsOn, ["1.1", "2.1"]);
  const m = overlayPending(step("0.2"), { start: { value: "2027-06-28" } });
  assert.deepEqual([m.start, m.end, m.rolledEnd], ["2027-06-28", "2027-06-28", "2027-06-28"]);  // a milestone is one date
  assert.equal(overlayPending(s, undefined), s);
  assert.equal(overlayPending(s, {}), s);
});

test("the chart opens at today, or at the next work when that is weeks away", () => {
  // 600px pane: today sits a third in (200px) when work is near
  assert.equal(openingLeft({ todayX: 1000, nextX: 1100, width: 600 }), 800);
  assert.equal(openingLeft({ todayX: 1000, nextX: null, width: 600 }), 800);  // nothing scheduled: today
  assert.equal(openingLeft({ todayX: 1000, nextX: 700, width: 600 }), 800);  // late work started before today: today
  assert.equal(openingLeft({ todayX: 1000, nextX: 1130, width: 600 }), 800);  // just inside the middle: still today
  assert.equal(openingLeft({ todayX: 1000, nextX: 1500, width: 600 }), 1410);  // starts weeks away: the work leads, 15% in
  assert.equal(openingLeft({ todayX: 100, nextX: 1500, width: 600 }), 1410);
  assert.equal(openingLeft({ todayX: 100, nextX: 200, width: 600 }), 0);  // never scrolls before the start of the chart
});
