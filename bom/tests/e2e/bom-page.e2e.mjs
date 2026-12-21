// The BOM page at /: the real api/bom.py and api/edit.py over a made-up in-memory workbook (dev/bom_stub.py).
// Needs a python with openpyxl (set PYTHON to a venv's python); skipped with a message if there isn't one.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { BOM_API, pythonReady, routeBom, start, startBomStub, stop, WEB } from "./harness.mjs";

const ready = pythonReady();
let browser;
before(async () => { if (!ready) return; browser = await start(); await startBomStub(); });
after(async () => { await stop(browser); });
const skip = ready ? false : "python with openpyxl not available (set PYTHON)";

const items = async () => (await (await fetch(`${BOM_API}/api/bom`)).json()).items;
async function open(opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await routeBom(page);
  await page.goto(WEB + "/");
  await page.waitForSelector("tbody tr[data-id]");
  page.errors = errors;
  return page;
}
const row = (page, id) => page.locator(`tbody tr[data-id="${id}"]`);

test("the table shows the sheet's tree and totals, collapse, expand and search work", { skip }, async () => {
  const page = await open();
  assert.equal(await page.locator("tbody tr[data-id]").count(), 4);
  assert.match(await page.locator("main").innerText(), /Boat weight listed/);
  assert.match(await page.locator("main").innerText(), /4\.5 lb/);
  await page.getByRole("button", { name: "Collapse all" }).click();
  assert.ok((await page.locator("tbody tr[data-id]").count()) < 4, "collapse all hides sub-items");
  await page.getByRole("button", { name: "Expand all" }).click();
  await page.getByLabel("Search").fill("motor");
  await page.waitForTimeout(300);
  assert.equal(await row(page, "1.2").count(), 1);
  assert.equal(await row(page, "1.1.1").count(), 0, "the search filters rows");
  assert.deepEqual(page.errors, []);
});

test("vendor links: BOM_LINKS_JSON fills a LINK cell, and a real link in the sheet wins", { skip }, async () => {
  const data = await items();
  assert.equal(data.find((i) => i.id === "1.1.1").link, "https://example.com/cloth");
  assert.equal(data.find((i) => i.id === "1.2").link, "https://example.com/real-motor");
  const page = await open();
  assert.equal(await row(page, "1.1.1").locator("a", { hasText: "open" }).getAttribute("href"), "https://example.com/cloth");
  assert.equal(await row(page, "1.2").locator("a", { hasText: "open" }).getAttribute("href"), "https://example.com/real-motor");
});

test("edit flow: change a value in place, add an item, edit all fields, delete it; each lands in the sheet and survives a reload", { skip }, async () => {
  const page = await open();
  assert.ok(await page.getByRole("button", { name: "Add item" }).isVisible(), "editing is on (script settings present)");

  // in place
  await row(page, "1.2").getByRole("button", { name: "Edit Supplier" }).click();
  await page.getByRole("textbox", { name: "Supplier" }).fill("Another supplier");
  await page.keyboard.press("Enter");
  await page.waitForFunction(async () => (await (await fetch("/api/bom")).json()).items.some((i) => i.supplier === "Another supplier"), null, { timeout: 8000 }).catch(() => {});
  assert.equal((await items()).find((i) => i.id === "1.2").supplier, "Another supplier");
  assert.match(await row(page, "1.2").innerText(), /Another supplier/);

  // add under 1.1
  await page.getByRole("button", { name: "Add item" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Add under").click();
  await page.getByRole("option", { name: /^1\.1 Hull$/ }).click();
  await dialog.getByLabel("Description").fill("Resin");
  await dialog.getByLabel("Supplier").fill("Resin supplier");
  await dialog.getByRole("button", { name: "Add to spreadsheet" }).click();
  await dialog.waitFor({ state: "detached" });
  const made = (await items()).find((i) => i.name === "Resin");
  assert.ok(made, "created in the sheet");
  assert.equal(made.id, "1.1.2");
  await row(page, made.id).waitFor();

  // all fields
  await row(page, made.id).hover();
  await page.getByRole("button", { name: `All fields of ${made.id} Resin` }).click();
  await page.getByRole("dialog").getByLabel("Description").fill("Epoxy resin");
  await page.getByRole("dialog").getByLabel("Part no.").fill("EP-7");
  await page.getByRole("dialog").getByRole("button", { name: "Save to spreadsheet" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  const edited = (await items()).find((i) => i.id === made.id);
  assert.equal(edited.name, "Epoxy resin");
  assert.equal(edited.partNumber, "EP-7");

  // survives a reload
  await page.reload();
  await row(page, made.id).waitFor();
  assert.match(await row(page, made.id).innerText(), /Epoxy resin/);

  // delete
  await page.getByRole("button", { name: `All fields of ${made.id} Epoxy resin` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").waitFor({ state: "detached" });
  assert.equal((await items()).some((i) => i.id === made.id), false);
  await page.reload();
  await page.waitForSelector("tbody tr[data-id]");
  assert.equal(await row(page, made.id).count(), 0);
  assert.deepEqual(page.errors, []);
});

test("an edit that clashes with a change in the sheet is refused with its message", { skip }, async () => {
  const page = await open();
  await row(page, "1.2").getByRole("button", { name: "Edit Supplier" }).click();
  await page.getByRole("textbox", { name: "Supplier" }).fill("Mine");
  // someone else changes the same cell first
  await fetch(`${BOM_API}/script`, { method: "POST", body: JSON.stringify({ secret: "stub-secret", action: "update", id: "1.2", changes: { supplier: "Theirs" } }) });
  await page.keyboard.press("Enter");
  await page.getByRole("alert").filter({ hasText: /changed|reload/i }).first().waitFor({ timeout: 8000 });
  assert.equal((await items()).find((i) => i.id === "1.2").supplier, "Theirs");
});

test("without the edit settings there are no edit controls, and the table is read-only", { skip }, async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await routeBom(page);
  await page.route(/\/api\/edit$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled: false }) }));  // registered last, so it wins
  await page.goto(WEB + "/");
  await page.waitForSelector("tbody tr[data-id]");
  assert.equal(await page.getByRole("button", { name: "Add item" }).count(), 0);
});
