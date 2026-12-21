// Linking steps to BOM parts: how a saved link is matched to the BOM now, and what readiness a step shows. Made-up parts only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { indexBom, resolvePart, searchParts, startsSoon, statusClass, stepReadiness, stepsNeeding, stepsShort } from "../src/lib/parts.js";
import { lateItems, matchSteps, STATUS_SHORT } from "../src/lib/plan.js";
import { buildTree } from "../src/lib/bom.js";
import { rollUp, summarize } from "../server/plan.mjs";

const NOW = "2027-05-19";
const part = (id, name, status, extra = {}) => ({ id, name, type: "Purchased", status, leaf: true, onBoat: true, supplier: "", partNumber: "", ...extra });
const assembly = (id, name, status = "") => ({ id, name, type: "Assembly", status, leaf: false, onBoat: true });
const ITEMS = [
  assembly("1", "Boat"), assembly("1.1", "Hull"),
  part("1.1.1", "Cloth", "Received"), part("1.1.2", "Resin", "Ordered"), part("1.1.3", "Foam", "Not ordered"),
  assembly("1.2", "Power"), part("1.2.1", "Battery", "Received", { partNumber: "BP-12", supplier: "Acme" }), part("1.2.2", "Motor", ""),
  assembly("1.3", "Steering", "Fabricated"), part("1.3.1", "Blade", "Not ordered"),
];
const bom = indexBom(ITEMS);
const link = (id, name) => ({ id, name });
const step = (parts, extra = {}) => ({ id: "2.1", name: "Fit it", leaf: true, kind: "step", status: "Not started", start: "2027-05-20", end: "2027-05-24", dependsOn: [], parts, ...extra });

test("the sheet's statuses fall into here, on the way, not ordered, or unknown; a blank or strange one is never ready", () => {
  for (const s of ["Received", "Fabricated", " received "]) assert.equal(statusClass(s), "here");
  for (const s of ["Ordered", "In progress"]) assert.equal(statusClass(s), "coming");
  for (const s of ["Not ordered", "Not started", "Purchase from Makerspace"]) assert.equal(statusClass(s), "todo");
  for (const s of ["", null, undefined, "Delivered?", "Shipped"]) assert.equal(statusClass(s), "unknown");
});

test("a link matches the part with that number and name", () => {
  const r = resolvePart(link("1.1.2", "Resin"), bom);
  assert.deepEqual([r.state, r.status, r.problem, r.item.id], ["coming", "Ordered", "", "1.1.2"]);
  assert.equal(resolvePart(link("1.1.2", " resin "), bom).problem, "", "case and spacing don't matter");
});

test("a renumbered part is found again by its name, and the move is noted", () => {
  const moved = indexBom(ITEMS.map((i) => (i.id === "1.1.1" ? { ...i, id: "1.4.7" } : i)));
  const r = resolvePart(link("1.1.1", "Cloth"), moved);
  assert.deepEqual([r.problem, r.item.id, r.state], ["moved", "1.4.7", "here"]);
});

test("a renamed part (the number is there under another name) is not trusted until someone accepts it", () => {
  const renamed = indexBom(ITEMS.map((i) => (i.id === "1.1.2" ? { ...i, name: "Epoxy" } : i)));
  const r = resolvePart(link("1.1.2", "Resin"), renamed);
  assert.deepEqual([r.problem, r.state, r.item.name], ["renamed", "unknown", "Epoxy"]);
  assert.equal(resolvePart(link("1.1.2", "Epoxy"), renamed).problem, "", "accepting the new name fixes the link");
  // and the same number now holding a different part is the same case
  const swapped = indexBom(ITEMS.map((i) => (i.id === "1.1.3" ? { ...i, name: "Gelcoat" } : i)));
  assert.equal(resolvePart(link("1.1.3", "Foam"), swapped).problem, "renamed");
});

test("a deleted part is missing, and two parts with one name after a renumber are ambiguous: neither is ever ready", () => {
  const gone = indexBom(ITEMS.filter((i) => i.id !== "1.1.1"));
  const r = resolvePart(link("1.1.1", "Cloth"), gone);
  assert.deepEqual([r.problem, r.state, r.item], ["missing", "unknown", null]);
  const twins = indexBom([...ITEMS.filter((i) => i.id !== "1.1.1"), part("1.5.1", "Cloth", "Received"), part("1.6.1", "Cloth", "Received")]);
  assert.equal(resolvePart(link("1.1.1", "Cloth"), twins).problem, "ambiguous");
  assert.equal(resolvePart(link("1.1.1", "Cloth"), twins).state, "unknown");
});

test("a part with no status in the sheet is unknown, with a note", () => {
  const r = resolvePart(link("1.2.2", "Motor"), bom);
  assert.deepEqual([r.state, r.problem], ["unknown", "no status"]);
});

test("an assembly is here only when its own status says so or every part under it is; otherwise its worst part decides", () => {
  assert.deepEqual(resolvePart(link("1.3", "Steering"), bom).state, "here", "its own status is Fabricated");
  const hull = resolvePart(link("1.1", "Hull"), bom);
  assert.deepEqual([hull.state, hull.here, hull.total], ["todo", 1, 3]);
  const done = indexBom(ITEMS.map((i) => (i.id.startsWith("1.1.") ? { ...i, status: "Received" } : i)));
  assert.deepEqual([resolvePart(link("1.1", "Hull"), done).state, resolvePart(link("1.1", "Hull"), done).here], ["here", 3]);
  const onTheWay = indexBom(ITEMS.map((i) => (i.id === "1.1.3" ? { ...i, status: "Ordered" } : i)));
  assert.equal(resolvePart(link("1.1", "Hull"), onTheWay).state, "coming");
  assert.equal(resolvePart(link("1.2", "Power"), bom).state, "unknown", "a part with no status makes the assembly unclear, not ready");
});

test("an unreadable BOM makes every part unknown, never here", () => {
  const down = indexBom(ITEMS, false);
  for (const id of ["1.1.1", "1.3"]) {
    const r = resolvePart(link(id, id === "1.3" ? "Steering" : "Cloth"), down);
    assert.deepEqual([r.state, r.problem], ["unknown", "unreadable"]);
  }
  const r = stepReadiness(step([link("1.1.1", "Cloth")], { start: "2027-05-10" }), down, NOW);
  assert.deepEqual([r.level, r.label, r.alert, r.here], ["unknown", "Status unknown", false, 0]);
});

test("a step with no linked parts has no readiness at all, and neither does a milestone", () => {
  assert.equal(stepReadiness(step([]), bom, NOW), null);
  assert.equal(stepReadiness(step(undefined), bom, NOW), null);
  assert.equal(stepReadiness(step([link("1.1.1", "Cloth")], { kind: "milestone" }), bom, NOW), null);
  assert.equal(stepReadiness(step([link("1.1.1", "Cloth")], { leaf: false }), bom, NOW), null);
});

test("readiness counts the parts that are here and names what is missing", () => {
  const ready = stepReadiness(step([link("1.1.1", "Cloth"), link("1.2.1", "Battery")]), bom, NOW);
  assert.deepEqual([ready.level, ready.label, ready.alert], ["ready", "2 of 2 here", false]);
  const waiting = stepReadiness(step([link("1.1.1", "Cloth"), link("1.1.2", "Resin")]), bom, NOW);
  assert.deepEqual([waiting.level, waiting.label, waiting.detail, waiting.alert], ["waiting", "1 of 2 here", "1 on the way", false]);
  const short = stepReadiness(step([link("1.1.1", "Cloth"), link("1.1.2", "Resin"), link("1.1.3", "Foam")], { start: "2027-09-01" }), bom, NOW);
  assert.deepEqual([short.level, short.label, short.detail, short.alert], ["short", "1 of 3 here", "1 not ordered, 1 on the way", false]);  // far off: red-ish, but not an alert yet
  const unclear = stepReadiness(step([link("1.2.2", "Motor")]), bom, NOW);
  assert.deepEqual([unclear.level, unclear.alert], ["unknown", false]);
});

test("the alert: a step starting within two weeks, started, or late, with a part not ordered or not found", () => {
  const foam = [link("1.1.3", "Foam")];
  assert.equal(stepReadiness(step(foam, { start: "2027-06-02" }), bom, NOW).alert, true, "starts in exactly 14 days");
  assert.equal(stepReadiness(step(foam, { start: "2027-06-03" }), bom, NOW).alert, false, "15 days away");
  assert.equal(stepReadiness(step(foam, { start: "2027-05-10", end: "2027-05-14", status: "In progress" }), bom, NOW).alert, true, "late and not done");
  assert.equal(stepReadiness(step(foam, { start: "2027-05-10", end: "2027-05-14", status: "Done" }), bom, NOW).alert, false, "done steps never alert");
  const missing = indexBom(ITEMS.filter((i) => i.id !== "1.1.3"));
  assert.equal(stepReadiness(step(foam), missing, NOW).alert, true, "a part that left the BOM is a problem on a step starting soon");
  assert.equal(stepReadiness(step([link("1.1.2", "Resin")]), bom, NOW).alert, false, "ordered parts are on their way: no alert");
  assert.equal(stepReadiness(step(foam, { start: "" , end: ""}), bom, NOW).alert, false, "no dates, nothing to be soon about");
  assert.equal(startsSoon(step(foam, { kind: "milestone" }), NOW), false);
});

test("a moved or renamed part is not an alert by itself, but never counts as here while the name is in doubt", () => {
  const renamed = indexBom(ITEMS.map((i) => (i.id === "1.1.1" ? { ...i, name: "Glass cloth" } : i)));
  const r = stepReadiness(step([link("1.1.1", "Cloth")]), renamed, NOW);
  assert.deepEqual([r.here, r.level, r.alert], [0, "unknown", false]);
});

test("the Parts short filter and the BOM page's needed-by list use the same resolution", () => {
  const items = rollUp([
    { id: "1", name: "Phase", start: "", end: "", status: "", dependsOn: [], kind: "step", parts: [] },
    { id: "1.1", name: "A", start: "2027-05-20", end: "2027-05-21", status: "Not started", dependsOn: [], kind: "step", parts: [link("1.1.3", "Foam")] },
    { id: "1.2", name: "B", start: "2027-05-20", end: "2027-05-21", status: "Not started", dependsOn: [], kind: "step", parts: [link("1.1.1", "Cloth")] },
    { id: "1.3", name: "C", start: "2027-05-20", end: "2027-05-21", status: "Done", dependsOn: [], kind: "step", parts: [link("1.1.3", "Foam")] },
    { id: "1.4", name: "D", start: "2027-05-20", end: "2027-05-21", status: "Not started", dependsOn: [], kind: "step", parts: [link("1.1.2", "Old name")] },
  ]);
  const tree = buildTree(items);
  const short = stepsShort(tree.nodes, bom, NOW);
  assert.deepEqual([...short], ["1.1"]);
  const { matched } = matchSteps(tree.nodes, { status: STATUS_SHORT }, NOW, short);
  assert.deepEqual([...matched].map((n) => n.id), ["1.1"]);
  const needs = stepsNeeding(items, bom);
  assert.deepEqual(needs.get("1.1.3"), [{ id: "1.1", name: "A" }], "a Done step no longer needs the part");
  assert.equal(needs.has("1.1.2"), false, "a renamed link isn't claimed for the item until it is accepted");
  assert.equal(stepsNeeding(items, indexBom(ITEMS, false)).size, 0, "an unreadable BOM shows nothing");
});

test("searching the BOM matches number, name, supplier and part number, skips what is linked, and ranks name starts first", () => {
  assert.deepEqual(searchParts(ITEMS, "bat").map((i) => i.id), ["1.2.1"]);
  assert.deepEqual(searchParts(ITEMS, "bp-12").map((i) => i.id), ["1.2.1"]);
  assert.deepEqual(searchParts(ITEMS, "acme").map((i) => i.id), ["1.2.1"]);
  assert.deepEqual(searchParts(ITEMS, "1.1.").map((i) => i.id), ["1.1.1", "1.1.2", "1.1.3"]);
  assert.deepEqual(searchParts(ITEMS, "1.1.", new Set(["1.1.2"])).map((i) => i.id), ["1.1.1", "1.1.3"]);
  assert.deepEqual(searchParts(ITEMS, "  "), []);
  assert.ok(searchParts(ITEMS, "hull").some((i) => !i.leaf), "assemblies can be linked too");
});

test("one definition of late: the tile, the footer and the filter count steps and milestones alike", () => {
  const items = rollUp([
    { id: "0", name: "Milestones", start: "", end: "", status: "", dependsOn: [], kind: "step" },
    { id: "0.1", name: "Kickoff", start: "2027-05-10", end: "2027-05-10", status: "Not started", dependsOn: [], kind: "milestone" },
    { id: "0.2", name: "Review", start: "2027-05-12", end: "2027-05-12", status: "Done", dependsOn: [], kind: "milestone" },
    { id: "1", name: "Phase", start: "", end: "", status: "", dependsOn: [], kind: "step" },
    { id: "1.1", name: "Late step", start: "2027-05-03", end: "2027-05-07", status: "In progress", dependsOn: [], kind: "step" },
    { id: "1.2", name: "No start", start: "", end: "2027-05-07", status: "Not started", dependsOn: [], kind: "step" },
    { id: "1.3", name: "Fine", start: "2027-05-20", end: "2027-05-21", status: "Not started", dependsOn: [], kind: "step" },
  ]);
  const tree = buildTree(items);
  const late = lateItems(tree.nodes.filter((n) => n.leaf), NOW).map((n) => n.id);
  assert.deepEqual(late, ["0.1", "1.1", "1.2"]);
  assert.equal(summarize(items, NOW).overdue, late.length, "the server's total agrees with the page's");
});
