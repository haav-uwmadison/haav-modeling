// The process page's editing flows (add, edit every field, delete a step and a phase), the sideways-scrolling table,
// touch use on a narrow screen, and the light-only look under a dark OS setting. Throwaway database, made-up data.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { open, plan, reset, start, stop, WEB } from "./harness.mjs";

let browser;
before(async () => { browser = await start(); });
after(async () => { await stop(browser); });

const TABLE = "[data-testid=plan-scroll]";
const rowEl = (key) => `${TABLE} tbody tr[data-key="${key}"]`;
const stepOf = async (id) => (await plan()).steps.find((s) => s.id === id);
const byName = async (name) => (await plan()).steps.find((s) => s.name === name);
const inChart = (page, id) => page.evaluate((id) => window.__gantt.isTaskExists("r" + id), id);
const chartTask = (page, id) => page.evaluate((id) => {
  const t = window.__gantt.getTask("r" + id);
  const iso = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");
  return { text: t.text, start: iso(t.start_date), unscheduled: Boolean(t.unscheduled) };
}, id);
const settle = (page, ms = 500) => page.waitForTimeout(ms);

async function chooseOption(page, dialog, name, option) {
  await dialog.getByRole("combobox", { name, exact: true }).click();
  await page.getByRole("option", { name: option }).click();
}
async function pickMany(page, dialog, label, choices) {
  await dialog.getByRole("button", { name: `Edit ${label}`, exact: true }).click();
  for (const c of choices) await page.getByRole("checkbox", { name: c, exact: true }).click();
  await page.getByRole("button", { name: "Done" }).click();
}

test("add a step: every field is saved, and the table and the chart both show it, also after a reload", async () => {
  const page = await open(browser);
  const before = await page.locator(`${TABLE} tbody tr[data-key]`).count();
  await page.getByRole("button", { name: "Add step" }).click();
  const dialog = page.getByRole("dialog");
  await chooseOption(page, dialog, "Add under", /^5 Controls and lamps$/);
  await dialog.getByLabel("Description").fill("Calibrate the sensor");
  await pickMany(page, dialog, "Owner", ["Person B", "Person C"]);
  await dialog.getByRole("textbox", { name: "Start" }).fill("2026-12-28");
  await dialog.getByRole("textbox", { name: "End" }).fill("2027-01-04");
  await chooseOption(page, dialog, "Status", "In progress");
  await pickMany(page, dialog, "Depends on", ["1.1 Bond gasket"]);
  await dialog.getByLabel("Notes").fill("Needs the rig");
  await dialog.getByLabel(/Lock the dates/).click();
  await dialog.getByRole("button", { name: "Add step", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await settle(page);

  const made = await byName("Calibrate the sensor");
  assert.ok(made, "saved to the database");
  assert.match(made.id, /^5\.\d+$/);
  assert.deepEqual([made.owner, made.start, made.end, made.status, made.dependsOn, made.notes, made.locked],
    ["Person B, Person C", "2026-12-28", "2027-01-04", "In progress", ["1.1"], "Needs the rig", true]);

  assert.equal(await page.locator(`${TABLE} tbody tr[data-key]`).count(), before + 1, "one more table row");
  assert.match(await page.locator(rowEl(made.id)).innerText(), /Calibrate the sensor/);
  assert.equal(await page.locator(".gantt_task_row").count(), before + 1, "one more chart row");
  assert.ok(await inChart(page, made.id));
  assert.deepEqual(await chartTask(page, made.id), { text: await chartTask(page, made.id).then((t) => t.text), start: "2026-12-28", unscheduled: false });
  assert.match((await chartTask(page, made.id)).text, /Calibrate the sensor|Person B/);

  await page.reload();
  await page.waitForSelector("tbody tr[data-key]");
  await settle(page, 700);
  assert.match(await page.locator(rowEl(made.id)).innerText(), /Calibrate the sensor/);
  assert.ok(await inChart(page, made.id), "still in the chart after a reload");
  assert.deepEqual(page.errors, []);
});

test("edit all fields in the editor: every change is saved and shows in both panes, also after a reload", async () => {
  const page = await open(browser);
  const id = "2.3";
  const old = await stepOf(id);
  await page.locator(rowEl(id)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${id} `) }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Description").fill("Print the new cover");
  await pickMany(page, dialog, "Owner", ["Person D"]);
  await dialog.getByRole("textbox", { name: "Start" }).fill("2027-01-12");
  await dialog.getByRole("textbox", { name: "End" }).fill("2027-01-15");
  await chooseOption(page, dialog, "Status", "Blocked");
  await pickMany(page, dialog, "Depends on", ["1.1 Bond gasket"]);
  await dialog.getByLabel("Notes").fill("Waiting on the printer");
  await dialog.getByLabel(/Lock the dates/).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await settle(page);

  const now = await stepOf(id);
  assert.equal(now.name, "Print the new cover");
  assert.equal(now.start, "2027-01-12");
  assert.equal(now.end, "2027-01-15");
  assert.equal(now.status, "Blocked");
  assert.equal(now.notes, "Waiting on the printer");
  assert.equal(now.locked, true);
  assert.ok(now.owner.includes("Person D"));
  assert.ok(now.dependsOn.includes("1.1"));
  assert.notEqual(now.name, old.name);

  const rowText = await page.locator(rowEl(id)).innerText();
  assert.match(rowText, /Print the new cover/);
  assert.match(rowText, /Jan 12/);
  assert.match(rowText, /Jan 15/);
  const task = await chartTask(page, id);
  assert.equal(task.start, "2027-01-12", "the chart bar moved with the dates");

  await page.reload();
  await page.waitForSelector("tbody tr[data-key]");
  await settle(page, 700);
  assert.match(await page.locator(rowEl(id)).innerText(), /Print the new cover/);
  assert.equal((await chartTask(page, id)).start, "2027-01-12");
  assert.deepEqual(page.errors, []);
});

test("delete a step: gone from the database, the table and the chart, also after a reload", async () => {
  const page = await open(browser);
  const id = "4.6";
  const target = await stepOf(id);
  const before = await page.locator(`${TABLE} tbody tr[data-key]`).count();
  await page.locator(rowEl(id)).hover();
  await page.getByRole("button", { name: new RegExp(`^All fields of ${id} `) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  const alert = page.getByRole("alertdialog");
  assert.match(await alert.innerText(), new RegExp(`Delete ${id} ${target.name}`));
  await alert.getByRole("button", { name: "Delete" }).click();
  await alert.waitFor({ state: "detached" });
  await settle(page);

  assert.equal(await stepOf(id), undefined, "removed from the database");
  assert.equal(await page.locator(rowEl(id)).count(), 0);
  assert.equal(await page.locator(`${TABLE} tbody tr[data-key]`).count(), before - 1);
  assert.equal(await page.locator(".gantt_task_row").count(), before - 1);
  assert.equal(await inChart(page, id), false);

  await page.reload();
  await page.waitForSelector("tbody tr[data-key]");
  await settle(page, 700);
  assert.equal(await page.locator(rowEl(id)).count(), 0, "still gone after a reload");
  assert.equal(await inChart(page, id), false);
  assert.deepEqual(page.errors, []);
});

test("delete a phase: it and the steps under it go, links to them are dropped, in both panes and after a reload", async () => {
  const page = await open(browser);
  const before = await page.locator(`${TABLE} tbody tr[data-key]`).count();
  const doomed = (await plan()).steps.filter((s) => s.id === "2" || s.id.startsWith("2."));
  assert.ok(doomed.length > 3);
  const survivors = (await plan()).steps.filter((s) => !doomed.some((d) => d.id === s.id));
  const linked = survivors.filter((s) => s.dependsOn.some((d) => d === "2" || d.startsWith("2.")));
  await page.locator(rowEl("2")).hover();
  await page.getByRole("button", { name: /^All fields of 2 / }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  const alert = page.getByRole("alertdialog");
  assert.match(await alert.innerText(), new RegExp(`${doomed.length - 1} steps under it`));
  if (linked.length) assert.match(await alert.innerText(), /depend on/);
  await alert.getByRole("button", { name: "Delete" }).click();
  await alert.waitFor({ state: "detached" });
  await settle(page, 700);

  const after = (await plan()).steps;
  assert.equal(after.length, survivors.length);
  assert.equal(after.some((s) => s.id === "2" || s.id.startsWith("2.")), false);
  assert.equal(after.some((s) => s.dependsOn.some((d) => d === "2" || d.startsWith("2."))), false, "links to the deleted steps are dropped");
  for (const d of doomed) {
    assert.equal(await page.locator(rowEl(d.id)).count(), 0, `${d.id} left the table`);
    assert.equal(await inChart(page, d.id), false, `${d.id} left the chart`);
  }
  assert.equal(await page.locator(`${TABLE} tbody tr[data-key]`).count(), before - doomed.length);
  assert.equal(await page.locator(".gantt_task_row").count(), before - doomed.length);

  await page.reload();
  await page.waitForSelector("tbody tr[data-key]");
  await settle(page, 700);
  assert.equal(await page.locator(rowEl("2")).count(), 0);
  assert.equal(await page.locator(`${TABLE} tbody tr[data-key]`).count(), before - doomed.length);
  assert.deepEqual(page.errors, []);
});

test("names use the whole column until the row buttons appear, and the full name is on hover", async () => {
  const page = await open(browser);
  const id = "1.4";  // the fixture's long description
  const width = () => page.locator(rowEl(id)).locator("td").first().evaluate((td) => {
    const b = td.querySelector("button[aria-label^='Edit Description']");
    return [Math.round(b.getBoundingClientRect().width), td.querySelector("[title]").getAttribute("title")];
  });
  await page.mouse.move(1000, 600);
  const [idle, title] = await width();
  const actions = page.locator(rowEl(id)).locator(".plan-name-actions");
  assert.equal(await actions.evaluate((el) => getComputedStyle(el).opacity), "0", "buttons are hidden when idle");
  assert.equal(await actions.evaluate((el) => getComputedStyle(el).pointerEvents), "none", "and they don't block the name");
  assert.ok(title.length > 30, "the full name is the hover title");
  assert.ok(title.startsWith("Bond filter"));
  await page.locator(rowEl(id)).hover();
  await settle(page, 300);
  const [hot] = await width();
  assert.equal(hot, idle, "showing the buttons doesn't take width from the name");
  assert.equal(await actions.evaluate((el) => getComputedStyle(el).opacity), "1");
  // the text is cut off by the column, not by reserved button space: the name button spans the cell minus the chevron/id
  const cell = await page.locator(rowEl(id)).locator("td").first().evaluate((td) => td.getBoundingClientRect().width);
  assert.ok(idle > cell * 0.6, `the name gets most of the cell (${idle} of ${cell})`);
});

test("Depends on and Notes are reached by scrolling the table sideways: the name column stays put and a hint says there is more", async () => {
  const page = await open(browser);
  const m = () => page.evaluate((T) => {
    const el = document.querySelector(T);
    const name = el.querySelector("tbody tr[data-key] td:first-child").getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const th = [...el.querySelectorAll("thead th")].map((t) => [t.textContent.trim(), Math.round(t.getBoundingClientRect().left - box.left), Math.round(t.getBoundingClientRect().right - box.left)]);
    return { left: el.scrollLeft, max: el.scrollWidth - el.clientWidth, nameLeft: Math.round(name.left - box.left), th, width: box.width };
  }, TABLE);
  const first = await m();
  assert.ok(first.max > 100, `there is more to the right (${first.max}px)`);
  assert.ok(await page.getByTestId("plan-more").isVisible(), "the hint is visible");
  assert.match(await page.getByTestId("plan-more").innerText(), /Depends on, Notes/);
  const status = first.th.find(([t]) => t === "Status");
  assert.ok(status[2] <= first.width, "Status is in view without scrolling");
  const depends = first.th.find(([t]) => t === "Depends on");
  assert.ok(depends[2] > first.width, "Depends on is off to the right until you scroll");

  await page.getByTestId("plan-more").click();
  await settle(page, 700);
  const mid = await m();
  assert.ok(mid.left > 100, "clicking the hint scrolls sideways");
  assert.equal(mid.nameLeft, first.nameLeft, "the name column stays where it was");
  await page.evaluate((T) => { const el = document.querySelector(T); el.scrollLeft = el.scrollWidth; }, TABLE);
  await settle(page, 400);
  const end = await m();
  const notes = end.th.find(([t]) => t === "Notes"), dep = end.th.find(([t]) => t === "Depends on");
  assert.ok(notes[1] >= 0 && notes[2] <= end.width + 1, "Notes is fully in view at the right end");
  assert.ok(dep[2] <= end.width, "Depends on is in view");
  assert.equal(end.nameLeft, first.nameLeft, "still pinned");
  assert.equal(await page.getByTestId("plan-more").count(), 0, "the hint goes once everything is in view");
  // the text under those headers is real: a step that waits on another shows it; a note shows
  const text = await page.locator(rowEl("1.2")).innerText();
  assert.match(text, /1\.1/);
  // vertical alignment with the chart is untouched by sideways scrolling
  const tops = await page.evaluate((T) => [...document.querySelectorAll(`${T} tbody tr[data-key]`)].slice(0, 12).map((tr) => {
    const g = document.querySelector(`.gantt_task_row[task_id="r${tr.dataset.key}"]`);
    return Math.abs(tr.getBoundingClientRect().top - g.getBoundingClientRect().top);
  }), TABLE);
  assert.ok(Math.max(...tops) <= 1);
});

test("touch, on a 390px phone: row buttons are there without hovering, taps select and edit, swipes scroll, panes switch", async () => {
  await reset();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(WEB + "/process/");
  await page.waitForSelector("tbody tr[data-key]");
  await settle(page, 700);
  assert.equal(await page.evaluate(() => matchMedia("(hover: none)").matches), true, "emulating a touch screen");

  // the pencil is always there; tapping a row brings up its lock and + buttons; targets are big enough for a finger
  await page.evaluate((T) => { document.querySelector(T).scrollLeft = 0; }, TABLE);
  const actions = page.locator(rowEl("1.5")).locator(".plan-name-actions");
  assert.equal(await actions.evaluate((el) => getComputedStyle(el).opacity), "0", "lock and + wait for a tap on the row");
  await page.locator(rowEl("1.5")).locator("td").nth(2).tap();
  await settle(page, 300);
  assert.equal(await actions.evaluate((el) => getComputedStyle(el).opacity), "1");
  const sizes = await page.locator(rowEl("1.5")).locator(".plan-name-actions button, td:last-child button").evaluateAll((bs) => bs.map((b) => [Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]));
  assert.ok(sizes.length >= 3 && sizes.every(([w, h]) => w >= 32 && h >= 32), `touch targets are at least 32px (${JSON.stringify(sizes)})`);
  await page.locator(rowEl("1.5")).locator(".plan-name-actions button[aria-label^='Lock']").tap();
  await settle(page, 600);
  assert.equal((await plan()).steps.find((s) => s.id === "1.5").locked, true, "a tap on the lock button locks the step");

  // tap selects
  await page.locator(rowEl("1.3")).locator("td").nth(2).tap();
  assert.equal(await page.locator(rowEl("1.3")).getAttribute("data-selected"), "1");
  // tap the pencil opens the editor (scroll to it)
  await page.evaluate((T) => { document.querySelector(T).scrollLeft = 9999; }, TABLE);
  await settle(page, 300);
  await page.locator(rowEl("1.3")).getByRole("button", { name: /^All fields of 1.3/ }).tap();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  assert.ok((await dialog.boundingBox()).width <= 390, "the editor fits the screen");
  await dialog.getByRole("button", { name: "Cancel" }).tap();
  await dialog.waitFor({ state: "detached" });

  // swipe: a real touch scroll (CDP gesture) moves the table
  const cdp = await context.newCDPSession(page);
  const box = await page.locator(TABLE).boundingBox();
  await cdp.send("Input.synthesizeScrollGesture", { x: Math.round(box.x + 150), y: Math.round(box.y + 300), yDistance: -500, gestureSourceType: "touch", speed: 1200 });
  await settle(page, 600);
  const top = await page.evaluate((T) => document.querySelector(T).scrollTop, TABLE);
  assert.ok(top > 200, `swiping moved the table (${top}px)`);
  await cdp.send("Input.synthesizeScrollGesture", { x: Math.round(box.x + 300), y: Math.round(box.y + 200), xDistance: 200, gestureSourceType: "touch", speed: 1200 });
  await settle(page, 600);
  assert.ok((await page.evaluate((T) => document.querySelector(T).scrollLeft, TABLE)) < 9999, "swiping sideways moves the table");

  // switch to the chart by tap: it opens at the same row position
  await page.getByRole("button", { name: "Chart", exact: true }).tap();
  await settle(page, 700);
  const chartTop = await page.evaluate(() => window.__gantt.getScrollState().y);
  assert.ok(Math.abs(chartTop - top) <= 2, `the chart is at the row the table was (${chartTop} vs ${top})`);
  // a touch swipe on the chart scrolls it
  const cbox = await page.locator("[aria-label='Schedule chart']").first().boundingBox();
  const fx = Math.round(cbox.x + 150), fy = Math.round(cbox.y + Math.min(cbox.height - 20, 160));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fx, y: fy }] });
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fx, y: fy + 12 * i }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await settle(page, 600);
  const moved = await page.evaluate(() => window.__gantt.getScrollState().y);
  assert.ok(moved < chartTop, `swiping the chart scrolls it (${chartTop} -> ${moved})`);
  // taps on the controls
  await page.getByRole("button", { name: "Table", exact: true }).tap();
  await settle(page, 400);
  assert.ok(await page.locator(TABLE).isVisible());
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no sideways page scroll");
  assert.deepEqual(errors, []);
  await page.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/after2-touch-narrow-390x844.png` : "/dev/null" }).catch(() => {});
  await context.close();
});

test("the page is light-only: a dark operating-system setting leaves it readable", async () => {
  await reset();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto(WEB + "/process/");
  await page.waitForSelector("tbody tr[data-key]");
  await settle(page, 800);
  const look = await page.evaluate(() => {
    const lum = (c) => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
    const cs = (el) => getComputedStyle(el);
    return {
      scheme: cs(document.documentElement).colorScheme,
      page: lum(cs(document.body).backgroundColor), text: lum(cs(document.body).color),
      table: lum(cs(document.querySelector("tbody tr[data-key] td")).color),
      dark: document.documentElement.classList.contains("dark"),
    };
  });
  assert.equal(look.dark, false, "nothing switches the dark class on");
  assert.ok(look.scheme.startsWith("light"), "colour-scheme is light");
  assert.ok(look.page > 0.9, "background stays light");
  assert.ok(look.text < 0.4 && look.table < 0.4, "text stays dark");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/after2-dark-setting-1440x900.png` });
  await context.close();
});
