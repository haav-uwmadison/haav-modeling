// Linking steps to BOM parts on the process page: signs in the table and the chart, the parts list, picking and removing parts,
// renamed and deleted parts, an unreadable BOM, the 30-second refresh, touch, and the BOM page's "needed by". Throwaway database
// and a made-up BOM (dev/fake-bom.mjs); the BOM page's tests use the python stub and skip themselves without openpyxl.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { bom, open, plan, post, pythonReady, reset, routeBom, start, startBomStub, stop, WEB } from "./harness.mjs";

let browser;
const ready = pythonReady();
before(async () => { browser = await start(); if (ready) await startBomStub(); });
after(async () => { await stop(browser); });

const TABLE = "[data-testid=plan-scroll]";
const rowOf = (id) => `${TABLE} tbody tr[data-id="${id}"]`;
const chipOf = (id) => `${rowOf(id)} [data-testid=parts-chip]`;
const L = (id, name) => ({ id, name });
const FOAM = L("1.1.3", "Core foam"), CLOTH = L("1.1.1", "Fiberglass cloth"), RESIN = L("1.1.2", "Epoxy resin"), HARNESS = L("1.2.3", "Wiring harness"), MOTOR = L("1.2.2", "Motor");
const stepOf = async (id) => (await plan()).steps.find((s) => s.id === id);
const setParts = async (id, parts) => { const s = await stepOf(id); const r = await post({ action: "update", id, expectName: s.name, changes: { parts }, expect: { parts: s.parts } }); assert.equal(r.ok, true, JSON.stringify(r)); };
const refresh = async (page) => { await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await page.waitForTimeout(700); };
const today = () => new Date().toISOString().slice(0, 10);

/** Clear the fixture's own links, then link what a test needs: { id: parts }. Steps are picked from the plan, so dates are always right relative to today. */
async function scenario(links) {
  for (const s of (await plan()).steps.filter((s) => s.parts?.length)) await setParts(s.id, []);
  for (const [id, parts] of Object.entries(links)) await setParts(id, parts);
}
/** Open steps (not Done) in date order, as ids: [0] is the earliest. */
const upcoming = async () => (await plan()).steps.filter((s) => s.leaf && s.kind === "step" && s.status !== "Done" && s.start).sort((a, b) => a.start.localeCompare(b.start)).map((s) => s.id);
const farOff = async () => (await plan()).steps.filter((s) => s.leaf && s.kind === "step" && s.status !== "Done" && s.start > new Date(Date.now() + 16 * 86400000).toISOString().slice(0, 10)).map((s) => s.id);
const lateStep = async () => (await plan()).steps.find((s) => s.leaf && s.kind === "step" && s.status !== "Done" && s.end && s.end < today()).id;
const pick = async (page, label) => { await page.getByRole("button", { name: new RegExp(`^${label}`) }).first().click(); };

async function openPage(opts = {}) {
  await bom({ op: "reset" });
  const page = await open(browser, opts);
  return page;
}

test("a step with linked parts shows 'here / needed' in the table and the chart; steps with none show nothing; the sign is red only when it matters", async () => {
  const page = await openPage();
  const [soon] = await upcoming(), late = await lateStep(), [far] = await farOff(), calm = (await upcoming()).at(1);
  await scenario({ [late]: [FOAM, CLOTH], [far]: [MOTOR, FOAM], [calm]: [CLOTH, HARNESS] });
  await refresh(page);
  const total = (await plan()).steps.filter((s) => s.parts.length).length;
  assert.equal(total, 3);
  assert.equal(await page.locator(`${TABLE} [data-testid=parts-chip]`).count(), 3, "one sign per step with parts and none anywhere else");
  assert.equal(await page.locator(`${TABLE} tbody tr[data-id="${(await plan()).steps.find((s) => s.leaf && !s.parts.length && s.kind === "step").id}"] [data-testid=parts-chip]`).count(), 0, "no clutter on a step without parts");

  assert.match(await page.locator(chipOf(late)).innerText(), /1\/2/);
  assert.equal(await page.locator(chipOf(late)).getAttribute("data-alert"), "1", "late with a part not ordered: the red alert");
  assert.equal(await page.locator(chipOf(far)).getAttribute("data-alert"), null, "far off: not an alert yet");
  assert.equal(await page.locator(chipOf(far)).getAttribute("data-level"), "short");
  assert.equal(await page.locator(chipOf(calm)).getAttribute("data-level"), "ready");
  assert.match(await page.locator(chipOf(calm)).getAttribute("aria-label"), /2 of 2 here/);

  // the chart says the same beside the bar
  const note = (id) => page.locator(`.gantt_task_line[task_id="r${id}"] .parts-note, .gantt_task_row [task_id="r${id}"] .parts-note`).first();
  await page.waitForSelector(".parts-note");
  assert.equal(await page.locator(".parts-note").count(), 3);
  assert.match(await page.locator(`[task_id="r${late}"] .parts-note`).first().innerText(), /1 of 2 parts here/);
  assert.match(await page.locator(`[task_id="r${calm}"] .parts-note`).first().innerText(), /2 of 2 parts here/);
  assert.ok(soon);
  assert.deepEqual(page.errors, []);
});

test("click a sign: each part with its status and a link to it in the BOM, in a popover that also works from the keyboard", async () => {
  const page = await openPage();
  const late = await lateStep();
  await scenario({ [late]: [FOAM, CLOTH, L("1.3", "Steering"), L("1.2", "Power")] });
  await refresh(page);
  await page.locator(chipOf(late)).focus();
  await page.keyboard.press("Enter");
  const pop = page.getByRole("dialog", { name: /^Parts for/ });
  await pop.waitFor();
  const lines = pop.locator("li[data-part]");
  assert.equal(await lines.count(), 4);
  assert.match(await lines.nth(0).innerText(), /Not ordered[\s\S]*1\.1\.3[\s\S]*Core foam/);
  assert.match(await lines.nth(1).innerText(), /Received[\s\S]*Fiberglass cloth/);
  assert.match(await lines.nth(2).innerText(), /2 of 2 parts here/, "an assembly whose parts are all here shows how many");
  assert.match(await lines.nth(3).innerText(), /Power/);
  assert.equal(await lines.nth(3).getAttribute("data-state"), "todo", "an assembly with a part not ordered is not ready");
  const open = pop.getByRole("link", { name: /Open 1\.1\.3 Core foam in the BOM/ });
  assert.equal(await open.getAttribute("href"), "/?part=1.1.3");
  assert.equal(await open.getAttribute("target"), "_blank");
  assert.match(await pop.innerText(), /late, and a part isn't ordered/);
  await page.keyboard.press("Escape");
  await pop.waitFor({ state: "detached" });
});

test("'Parts short' lists the steps that need attention, and the footer counts them", async () => {
  const page = await openPage();
  const [a, b] = (await upcoming()).slice(0, 2);
  const [far] = await farOff();
  await scenario({ [a]: [FOAM], [b]: [CLOTH], [far]: [FOAM] });
  await refresh(page);
  assert.match(await page.locator("main").innerText(), /1 step needs parts ordered/);
  await page.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: /^Parts short \(1\)/ }).click();
  await page.waitForTimeout(400);
  const ids = await page.locator(`${TABLE} tbody tr[data-key]`).evaluateAll((rows) => rows.filter((r) => !r.dataset.id.includes(".") === false).map((r) => r.dataset.id));
  assert.deepEqual(ids, [a], "only the step starting soon with a part not ordered (and its phase above it)");
  assert.equal(await page.locator(`.gantt_task_row`).count(), await page.locator(`${TABLE} tbody tr[data-key]`).count(), "the chart shows the same rows");
});

test("when the sheet changes the signs follow: ordered, received, renamed, renumbered and deleted parts", async () => {
  const page = await openPage();
  const late = await lateStep();
  await scenario({ [late]: [FOAM, CLOTH] });
  await refresh(page);
  const chip = page.locator(chipOf(late));
  const state = async () => [await chip.getAttribute("data-level"), await chip.getAttribute("data-alert"), (await chip.innerText()).trim()];
  assert.deepEqual(await state(), ["short", "1", "1/2"]);

  await bom({ op: "set", id: "1.1.3", changes: { status: "Ordered" } }); await refresh(page);
  assert.deepEqual(await state(), ["waiting", null, "1/2"], "ordered: on the way, no alert");
  await bom({ op: "set", id: "1.1.3", changes: { status: "Received" } }); await refresh(page);
  assert.deepEqual(await state(), ["ready", null, "2/2"]);

  await bom({ op: "set", id: "1.1.3", changes: { name: "Structural foam" } }); await refresh(page);
  assert.deepEqual(await state(), ["unknown", null, "1/2"], "renamed in the sheet: not counted until someone checks it");
  await chip.click();
  assert.match(await page.getByRole("dialog", { name: /^Parts for/ }).innerText(), /Now called “Structural foam” in the BOM/);
  await page.keyboard.press("Escape");

  await bom({ op: "set", id: "1.1.3", changes: { name: "Core foam" } });
  await bom({ op: "renumber", id: "1.1.3", to: "1.1.9" }); await refresh(page);
  assert.deepEqual(await state(), ["ready", null, "2/2"], "renumbered: found again by its name");
  await chip.click();
  assert.match(await page.getByRole("dialog", { name: /^Parts for/ }).innerText(), /Now item 1\.1\.9 in the BOM/);
  assert.equal(await page.getByRole("link", { name: /Open 1\.1\.9 Core foam/ }).getAttribute("href"), "/?part=1.1.9");
  await page.keyboard.press("Escape");

  await bom({ op: "delete", id: "1.1.9" }); await refresh(page);
  assert.deepEqual(await state(), ["short", "1", "1/2"], "deleted from the sheet: a problem on a step that is late");
  await chip.click();
  assert.match(await page.getByRole("dialog", { name: /^Parts for/ }).innerText(), /Not found[\s\S]*No longer in the BOM/);
});

test("when the sheet can't be read every sign says unknown: nothing is shown as ready, nothing alerts, and it recovers", async () => {
  const page = await openPage();
  const [a, b] = (await upcoming()).slice(0, 2);
  await scenario({ [a]: [CLOTH, HARNESS], [b]: [FOAM] });
  await refresh(page);
  assert.equal(await page.locator(chipOf(a)).getAttribute("data-level"), "ready");
  await bom({ op: "unreadable", on: true }); await refresh(page);
  for (const id of [a, b]) {
    assert.equal(await page.locator(chipOf(id)).getAttribute("data-level"), "unknown");
    assert.equal(await page.locator(chipOf(id)).getAttribute("data-alert"), null);
    assert.equal((await page.locator(chipOf(id)).innerText()).trim(), "?");
    assert.match(await page.locator(chipOf(id)).getAttribute("aria-label"), /Status unknown/);
  }
  assert.equal(await page.locator("[data-testid=parts-chip][data-level=ready]").count(), 0, "no green sign anywhere");
  assert.equal(await page.getByRole("status").filter({ hasText: /BOM can't be read: part statuses are unknown/ }).count(), 1);
  assert.match(await page.locator(`.gantt_task_line[task_id="r${a}"] .parts-note, [task_id="r${a}"] .parts-note`).first().innerText(), /status unknown/);
  await page.locator(chipOf(a)).click();
  assert.match(await page.getByRole("dialog", { name: /^Parts for/ }).innerText(), /BOM can't be read right now/);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("[role=alert]").filter({ hasText: /./ }).count(), 0, "the page itself is fine: only the part statuses are unknown");
  await bom({ op: "unreadable", on: false }); await refresh(page);
  assert.equal(await page.locator(chipOf(a)).getAttribute("data-level"), "ready", "back as soon as the sheet can be read");
  assert.equal(await page.getByRole("status").filter({ hasText: /BOM can't be read/ }).count(), 0, "and the notice goes");
});

test("the editor: search the BOM, add parts, remove one, save; it lands in the database and survives a reload", async () => {
  const page = await openPage();
  const [id] = await upcoming();
  await scenario({ [id]: [CLOTH] });
  await refresh(page);
  await page.locator(rowOf(id)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${id} `) }).click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("combobox", { name: /Search the BOM/ });
  assert.match(await dialog.getByRole("list", { name: "Parts this step needs" }).innerText(), /Fiberglass cloth/);
  await search.fill("mot");
  await dialog.getByRole("option", { name: /Motor/ }).click();
  await search.fill("BP-12");  // by part number
  await dialog.getByRole("option", { name: /Battery pack/ }).click();
  await search.fill("hull");
  assert.match(await dialog.getByRole("listbox").innerText(), /\(assembly\)/, "assemblies can be picked");
  await search.fill("zzz");
  assert.match(await dialog.getByRole("listbox").innerText(), /No BOM item matches/);
  await search.fill("");
  await dialog.getByRole("button", { name: /^Remove 1\.1\.1 Fiberglass cloth/ }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await dialog.waitFor({ state: "detached" });
  await page.waitForTimeout(500);
  assert.deepEqual((await stepOf(id)).parts, [L("1.2.2", "Motor"), L("1.2.1", "Battery pack")]);
  await page.reload();
  await page.waitForSelector("tbody tr[data-key]");
  await page.waitForTimeout(700);
  assert.match(await page.locator(chipOf(id)).getAttribute("aria-label"), /0 of 2 here/);
  assert.deepEqual(page.errors, []);
});

test("a new step can be created with parts, and a step can have them all removed", async () => {
  const page = await openPage();
  await scenario({});
  await page.getByRole("button", { name: "Add step" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Add under", exact: true }).click();
  await page.getByRole("option", { name: /^1 / }).first().click();
  await dialog.getByLabel("Description").fill("Lay up the hull");
  await dialog.getByRole("combobox", { name: /Search the BOM/ }).fill("resin");
  await dialog.getByRole("option", { name: /Epoxy resin/ }).click();
  await dialog.getByRole("button", { name: "Add step", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await page.waitForTimeout(500);
  const made = (await plan()).steps.find((s) => s.name === "Lay up the hull");
  assert.deepEqual(made.parts, [RESIN]);
  await page.locator(rowOf(made.id)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${made.id} `) }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Remove 1\.1\.2/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.waitForTimeout(500);
  assert.deepEqual((await stepOf(made.id)).parts, []);
  assert.equal(await page.locator(chipOf(made.id)).count(), 0, "a step with no parts shows no sign again");
});

test("a renamed part can be accepted in the editor; a deleted one can only be removed; while the BOM is unreadable adding is off but removing works", async () => {
  const page = await openPage();
  const [id] = await upcoming();
  await scenario({ [id]: [CLOTH, FOAM] });
  await bom({ op: "set", id: "1.1.1", changes: { name: "Glass cloth" } });
  await bom({ op: "delete", id: "1.1.3" });
  await refresh(page);
  await page.locator(rowOf(id)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${id} `) }).click();
  const dialog = page.getByRole("dialog");
  const lines = dialog.locator("li[data-part]");
  assert.match(await lines.nth(0).innerText(), /Check[\s\S]*Now called “Glass cloth”/);
  assert.match(await lines.nth(1).innerText(), /Not found[\s\S]*No longer in the BOM/);
  assert.equal(await lines.nth(1).getByRole("button", { name: /^Use/ }).count(), 0);
  await dialog.getByRole("button", { name: /^Use the BOM's name for 1\.1\.1/ }).click();
  assert.match(await lines.nth(0).innerText(), /Received[\s\S]*Glass cloth/);
  await bom({ op: "unreadable", on: true });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await refresh(page);
  await page.locator(rowOf(id)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${id} `) }).click();
  const again = page.getByRole("dialog");
  assert.equal(await again.getByRole("combobox", { name: /Search the BOM/ }).isDisabled(), true);
  assert.match(await again.innerText(), /BOM, which can't be read right now/);
  await again.getByRole("button", { name: /^Remove 1\.1\.3/ }).click();
  await again.getByRole("button", { name: "Save" }).click();
  await again.waitFor({ state: "detached" });
  await page.waitForTimeout(400);
  assert.deepEqual((await stepOf(id)).parts, [CLOTH]);
});

test("the edit guard: someone else changing a step's parts while the editor is open makes the save fail with a clear message", async () => {
  const page = await openPage();
  const [id] = await upcoming();
  await scenario({ [id]: [CLOTH] });
  await refresh(page);
  await page.locator(rowOf(id)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${id} `) }).click();
  const dialog = page.getByRole("dialog");
  await setParts(id, [CLOTH, HARNESS]);  // someone else
  await dialog.getByRole("combobox", { name: /Search the BOM/ }).fill("motor");
  await dialog.getByRole("option", { name: /Motor/ }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await dialog.getByRole("alert").filter({ hasText: /changed since the page loaded/i }).waitFor();
  assert.deepEqual((await stepOf(id)).parts, [CLOTH, HARNESS], "their change stands");
});

test("the 30-second refresh updates the signs from the sheet, and waits while a parts list or an editor is open", async () => {
  await bom({ op: "reset" });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.clock.install();
  await reset();
  const late = await lateStep();
  await scenario({ [late]: [FOAM, CLOTH] });
  await page.goto(WEB + "/process/");
  await page.waitForSelector("tbody tr[data-key]");
  await page.waitForTimeout(700);
  const level = () => page.locator(chipOf(late)).getAttribute("data-level");
  assert.equal(await level(), "short");

  await bom({ op: "set", id: "1.1.3", changes: { status: "Received" } });
  await page.clock.fastForward(30000);  // the page's own timer
  await page.waitForFunction(([sel]) => document.querySelector(sel)?.dataset.level === "ready", [chipOf(late)], { timeout: 5000 });

  // an open parts list is left alone...
  await bom({ op: "set", id: "1.1.3", changes: { status: "Not ordered" } });
  await page.locator(chipOf(late)).click();
  await page.getByRole("dialog", { name: /^Parts for/ }).waitFor();
  await page.clock.fastForward(30000);
  await page.waitForTimeout(600);
  assert.equal(await level(), "ready", "unchanged while the list is open");
  assert.match(await page.getByRole("dialog", { name: /^Parts for/ }).innerText(), /Received/);
  await page.keyboard.press("Escape");
  // ...and so is an open editor
  await page.locator(rowOf(late)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${late} `) }).click();
  await page.clock.fastForward(30000);
  await page.waitForTimeout(600);
  assert.equal(await level(), "ready", "unchanged while the editor is open");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await page.clock.fastForward(30000);
  await page.waitForFunction(([sel]) => document.querySelector(sel)?.dataset.level === "short", [chipOf(late)], { timeout: 5000 });
  await context.close();
});

test("on a phone: the sign is big enough to tap, the parts list opens on tap and fits the screen, and the panes still switch", async () => {
  await bom({ op: "reset" });
  await reset();
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  const late = await lateStep();
  await scenario({ [late]: [FOAM, CLOTH] });
  await phone.goto(WEB + "/process/");
  await phone.waitForSelector("tbody tr[data-key]");
  await phone.waitForTimeout(800);
  const chip = phone.locator(chipOf(late));
  await chip.scrollIntoViewIfNeeded();
  const box = await chip.boundingBox();
  assert.ok(box.height >= 28 && box.width >= 36, `a fingertip-sized sign (${box.width}x${box.height})`);
  await chip.tap();
  const pop = phone.getByRole("dialog", { name: /^Parts for/ });
  await pop.waitFor();
  const at = await pop.boundingBox();
  assert.ok(at.x >= 0 && at.x + at.width <= 390, "inside the screen");
  assert.match(await pop.innerText(), /Core foam/);
  await phone.keyboard.press("Escape");
  await phone.getByRole("button", { name: "Chart", exact: true }).tap();
  await phone.waitForSelector(`[task_id="r${late}"] .parts-note`, { state: "attached" });
  assert.match(await phone.locator(`[task_id="r${late}"] .parts-note`).first().textContent(), /parts here/);
  await context.close();
});

test("on the BOM page an item shows which open steps need it, linking to them; a link from the process page opens at the part", { skip: ready ? false : "python with openpyxl not available (set PYTHON)" }, async () => {
  await bom({ op: "reset" });
  const [a, b] = (await upcoming()).slice(0, 2);
  const [done] = (await plan()).steps.filter((s) => s.leaf && s.status === "Done").map((s) => s.id);
  await scenario({ [a]: [L("1.2", "Motor")], [b]: [L("1.2", "Motor"), L("1.1.1", "Fiberglass cloth")], [done]: [L("1.1", "Hull")] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await routeBom(page);
  await page.goto(WEB + "/?part=1.2");
  await page.waitForSelector("tbody tr[data-id]");
  await page.waitForTimeout(800);
  const needed = (id) => page.locator(`tbody tr[data-id="${id}"] [data-testid=needed-by]`);
  assert.match(await needed("1.2").innerText(), new RegExp(`Needed by ${a.replace(".", "\\.")}, ${b.replace(".", "\\.")}`));
  assert.match(await needed("1.1.1").innerText(), new RegExp(`Needed by ${b.replace(".", "\\.")}`));
  assert.equal(await needed("1.1").count(), 0, "a step that is Done no longer needs it");
  assert.equal(await page.locator("[data-testid=needed-by]").count(), 2, "no clutter on the rest");
  assert.match(await page.locator('tbody tr[data-id="1.2"]').getAttribute("class"), /emerald/, "?part= marks the part");
  const href = await needed("1.2").getByRole("link", { name: a }).getAttribute("href");
  assert.equal(href, `/process?step=${a}`);
  // following it lands on the process page with that step selected
  const process = await context.newPage();
  await process.goto(WEB + href.replace("/process?", "/process/?"));  // the dev server has no /process rewrite (vercel.json adds it in production)
  await process.waitForSelector("tbody tr[data-key]");
  await process.waitForTimeout(900);
  assert.equal(await process.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), a);
  await context.close();
});
