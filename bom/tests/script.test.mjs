import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeSheet, loadScript } from "./fake-google.mjs";

const item = (id, name, more = {}) => ({ "Item ID": id, Description: "    ".repeat(id.split(".").length - 1) + name, "On boat": true, ...more });
const setup = () => {
  const sheet = fakeSheet([
    item("1", "Boat"), item("1.1", "Hull"), item("1.1.1", "Shell", { "Unit wt (lb)": 30 }),
    item("1.2", "Cooling"), item("1.2.1", "Pump", { Status: "Not ordered" }), item("2", "Tooling", { "On boat": false }),
  ]);
  return { sheet, run: loadScript(sheet) };
};
const snapshot = (sheet) => JSON.stringify(sheet.rows);

test("update writes only the changed typed cells and keeps the indent", () => {
  const { sheet, run } = setup();
  const result = run({ action: "update", id: "1.2.1", expectName: "Pump", changes: { name: "Water pump", status: "Ordered" }, expect: { name: "Pump", status: "Not ordered" } });
  assert.deepEqual(result, { ok: true, id: "1.2.1" });
  assert.equal(sheet.cell("1.2.1", "Description").v, "        Water pump");
  assert.equal(sheet.cell("1.2.1", "Status").v, "Ordered");
  assert.deepEqual(sheet.written, ["Description", "Status"]);
});

test("typed text never becomes a formula", () => {
  const { sheet, run } = setup();
  run({ action: "update", id: "1.2.1", expectName: "Pump", changes: { supplier: '=IMPORTXML("http://x")' }, expect: { supplier: "" } });
  assert.equal(sheet.cell("1.2.1", "Supplier").v, '=IMPORTXML("http://x")');
  assert.equal(sheet.cell("1.2.1", "Supplier").f, undefined);
});

test("a link becomes a HYPERLINK; a quote or non-web address is refused", () => {
  const { sheet, run } = setup();
  const update = (link) => run({ action: "update", id: "1.2.1", expectName: "Pump", changes: { link }, expect: {} });
  assert.equal(update("https://example.com/a").ok, true);
  assert.equal(sheet.cell("1.2.1", "Link").f, '=HYPERLINK("https://example.com/a","LINK")');
  assert.equal(update('https://x.com/","y")&IMPORTXML("').ok, false);
  assert.equal(update("javascript:alert(1)").ok, false);
});

test("a clash with someone else's edit, a bad value, or a formula column changes nothing", () => {
  const { sheet, run } = setup();
  const before = snapshot(sheet);
  for (const request of [
    { action: "update", id: "1.2.1", expectName: "Old name", changes: { status: "Ordered" }, expect: { status: "Not ordered" } },
    { action: "update", id: "1.2.1", expectName: "Pump", changes: { status: "Ordered" }, expect: { status: "Received" } },
    { action: "update", id: "1.2.1", expectName: "Pump", changes: { status: "Ordered", unitWt: -1 }, expect: { status: "Not ordered", unitWt: null } },
    { action: "update", id: "1.2.1", expectName: "Pump", changes: { rolledWt: 5 }, expect: {} },
    { action: "update", id: "1.2.1", expectName: "Pump", changes: { id: "9" }, expect: {} },
    { action: "create", parentId: "1.2", values: { name: "" } },
    { action: "delete", id: "1.2", expectName: "Cooling", count: 1 },
    { action: "delete", id: "1", expectName: "Boat", count: 5 },
    { action: "delete", id: "2", expectName: "Tooling", count: 1 },
    { action: "toString" },
  ]) assert.equal(run(request).ok, false, JSON.stringify(request));
  assert.equal(snapshot(sheet), before);
});

test("create numbers the new item and puts it after its parent's items", () => {
  const { sheet, run } = setup();
  assert.deepEqual(run({ action: "create", parentId: "1.1", values: { name: "Deck", unitWt: 2 } }), { ok: true, id: "1.1.2" });
  assert.deepEqual(sheet.column("Item ID"), ["1", "1.1", "1.1.1", "1.1.2", "1.2", "1.2.1", "2"]);
  assert.equal(sheet.cell("1.1.2", "Description").v, "        Deck");
  assert.equal(sheet.cell("1.1.2", "On boat").v, true);
  assert.equal(sheet.cell("1.1.2", "Qty per parent").v, 1);
  assert.equal(sheet.cell("1.1.2", "Rolled wt (lb)").v, "");  // left for the sheet's formula to fill
  assert.equal(run({ action: "create", parentId: "2", values: { name: "Jig" } }).id, "2.1");
  assert.equal(sheet.cell("2.1", "On boat").v, false);
});

test("delete removes an item and everything under it", () => {
  const { sheet, run } = setup();
  assert.equal(run({ action: "delete", id: "1.2", expectName: "Cooling", count: 2 }).ok, true);
  assert.deepEqual(sheet.column("Item ID"), ["1", "1.1", "1.1.1", "2"]);
});

test("the wrong secret, or none set, is refused", () => {
  const { sheet } = setup();
  assert.equal(loadScript(sheet, "s3cret")({ action: "check", secret: "nope" }).ok, false);
  assert.equal(loadScript(sheet, null)({ action: "check", secret: null }).ok, false);
});
