import assert from "node:assert/strict";
import { test } from "node:test";
import { clean, cleanParts, compareIds, nextChildId, peopleIn, rollUp, summarize } from "../server/plan.mjs";
import { seedItems } from "../server/seed.mjs";

test("the seed is five phases with steps numbered like the MBOM", () => {
  const items = seedItems();
  assert.deepEqual(items.filter((i) => !i.id.includes(".")).map((i) => i.id), ["0", "1", "2", "3", "4", "5"]);  // 0 holds the milestones
  assert.equal(items.find((i) => i.id === "2.1").name, "Axle bores");
  assert.deepEqual(items.find((i) => i.id === "2.5").dependsOn, ["2.2", "2.3", "2.4"]);  // after the three parallel steps
  assert.deepEqual(items.find((i) => i.id === "1.1").name, "Trial cuts on scrap");
  assert.deepEqual([items.find((i) => i.id === "1.7").start, items.find((i) => i.id === "1.7").end], ["2027-09-16", "2027-09-17"]);  // fixed dates
  assert.deepEqual(items.find((i) => i.id === "1.6").dependsOn, ["1.2", "1.5"]);
  assert.deepEqual([items.find((i) => i.id === "1.2").start, items.find((i) => i.id === "1.2").notes], ["", "Date to be set"]);
  assert.deepEqual(items.find((i) => i.id === "1.8").dependsOn, ["1.7"]);  // the braces wait for the assembly
  assert.deepEqual([items.find((i) => i.id === "1.8").start, items.find((i) => i.id === "1.8").end], ["2027-09-20", "2027-09-23"]);  // the first placeholder week
  assert.equal(items.find((i) => i.id === "1.9").start, "2027-09-27");
  const milestones = items.filter((i) => i.kind === "milestone");
  assert.equal(milestones.length, 8);
  assert.ok(milestones.every((m) => m.id.startsWith("0.") && m.start === m.end && m.locked));
  assert.deepEqual(milestones.map((m) => m.start), [...milestones.map((m) => m.start)].sort());  // in date order
  assert.deepEqual(peopleIn(items), ["Person A", "Person B", "Person C", "Person D"]);
  assert.equal(items.find((i) => i.id === "2.1").dependsOn[0], "1.10");
});

test("ids sort as a tree, and a new child gets the next number", () => {
  assert.deepEqual(["2", "1.10", "1.2", "1", "1.2.1"].sort(compareIds), ["1", "1.2", "1.2.1", "1.10", "2"]);
  const items = [{ id: "1" }, { id: "1.1" }, { id: "1.3" }, { id: "1.3.2" }, { id: "2" }];
  assert.equal(nextChildId(items, "1"), "1.4");
  assert.equal(nextChildId(items, "1.3"), "1.3.3");
  assert.equal(nextChildId(items, "2"), "2.1");
});

test("phases roll up dates and status from the steps under them", () => {
  const items = rollUp([
    { id: "1", name: "Frame", start: "", end: "", status: "", dependsOn: [] },
    { id: "1.1", name: "Cut panels", start: "2027-05-03", end: "2027-05-07", status: "Done", dependsOn: [] },
    { id: "1.2", name: "Fit panels", start: "2027-05-10", end: "2027-05-14", status: "In progress", dependsOn: ["1.1"] },
    { id: "2", name: "Finishing", start: "", end: "", status: "", dependsOn: [] },
    { id: "2.1", name: "Label parts", start: "", end: "", status: "Not started", dependsOn: [] },
  ]);
  const phase = items.find((i) => i.id === "1");
  assert.deepEqual([phase.leaf, phase.rolledStart, phase.rolledEnd, phase.rolledStatus, phase.stepsBelow, phase.doneBelow], [false, "2027-05-03", "2027-05-14", "In progress", 2, 1]);
  assert.equal(items.find((i) => i.id === "2").rolledStatus, "Not started");
  const totals = summarize(items, "2027-05-19");
  assert.deepEqual(totals, { steps: 3, milestones: 0, done: 1, inProgress: 1, blocked: 0, unscheduled: 1, unassigned: 2, overdue: 1, finish: "2027-05-14", nextUp: "1.2", currentPhase: "1" });
});

test("values are checked before anything is written", () => {
  const all = [{ id: "1" }, { id: "1.1" }, { id: "1.2" }];
  assert.equal(clean("name", "  Deck ", all, "1.3"), "Deck");
  assert.deepEqual(clean("dependsOn", "1.1, 1.2, 1.1", all, "1.3"), ["1.1", "1.2"]);
  assert.throws(() => clean("dependsOn", ["1.3"], all, "1.3"), /itself/);
  assert.throws(() => clean("dependsOn", "9.9", all, "1.3"), /No step/);
  assert.throws(() => clean("start", "Monday", all, "1.3"), /look like/);
  assert.throws(() => clean("start", "2027-02-30", all, "1.3"), /look like/);
  assert.throws(() => clean("name", "", all, "1.3"), /required/);
  assert.throws(() => clean("id", "2", all, "1.3"), /cannot be edited/);
});

test("kind and locked are checked, and a milestone rolls up as one date", () => {
  const all = [{ id: "1" }];
  assert.equal(clean("kind", "milestone", all, "1.1"), "milestone");
  assert.throws(() => clean("kind", "event", all, "1.1"), /Kind must be/);
  assert.equal(clean("locked", "true", all, "1.1"), true);
  assert.equal(clean("locked", false, all, "1.1"), false);
  const items = rollUp([
    { id: "1", name: "Frame", start: "", end: "", status: "", dependsOn: [], kind: "step" },
    { id: "1.1", name: "Trial run", start: "2027-05-17", end: "2027-05-17", status: "Not started", dependsOn: [], kind: "milestone" },
    { id: "1.2", name: "Cut panels", start: "2027-05-03", end: "2027-05-07", status: "Done", dependsOn: [], kind: "step" },
  ]);
  assert.deepEqual([items[0].rolledStart, items[0].rolledEnd], ["2027-05-03", "2027-05-17"]);
  const totals = summarize(items, "2027-05-09");
  assert.deepEqual([totals.steps, totals.milestones, totals.done], [1, 1, 1]);  // milestones are counted apart from steps
});

test("parts are a list of { id, name }: trimmed, de-duplicated, limited, and a stored value that isn't valid reads as none", () => {
  const all = [{ id: "1" }];
  assert.deepEqual(clean("parts", [{ id: " 1.2.3 ", name: " Motor " }, { id: "1.2.3", name: "again" }], all, "1.1"), [{ id: "1.2.3", name: "Motor" }]);
  assert.deepEqual(clean("parts", "", all, "1.1"), []);
  assert.deepEqual(clean("parts", JSON.stringify([{ id: "4", name: "Hull" }]), all, "1.1"), [{ id: "4", name: "Hull" }], "a JSON string is accepted too");
  assert.throws(() => clean("parts", "nonsense", all, "1.1"), /Parts must be a list/);
  assert.throws(() => clean("parts", [{ id: "1.x", name: "Motor" }], all, "1.1"), /BOM item number/);
  assert.throws(() => clean("parts", [{ id: "1", name: "x".repeat(501) }], all, "1.1"), /BOM item number/);
  assert.equal(clean("parts", Array.from({ length: 30 }, (_, i) => ({ id: `${i + 1}`, name: "P" })), all, "1.1").length, 30);
  assert.throws(() => clean("parts", Array.from({ length: 31 }, (_, i) => ({ id: `${i + 1}`, name: "P" })), all, "1.1"), /at most 30/);
  assert.deepEqual(cleanParts("garbage"), []);
  assert.deepEqual(cleanParts([{ id: "1", name: "Ok" }, { id: "bad", name: "Dropped" }]), [{ id: "1", name: "Ok" }]);
  assert.deepEqual(cleanParts(null), []);
});

test("the migration is one additive statement for a plain table name, and refuses anything else", async () => {
  const { migrationStatements } = await import("../server/migrations.mjs");
  assert.deepEqual(migrationStatements("process_items"), ["ALTER TABLE process_items ADD COLUMN IF NOT EXISTS parts jsonb NOT NULL DEFAULT '[]'::jsonb"]);
  assert.throws(() => migrationStatements("x; DROP TABLE y"), /plain name/);
});
