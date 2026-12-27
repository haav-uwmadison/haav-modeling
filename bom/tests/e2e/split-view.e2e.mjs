// The process page's split view, driven in a real browser against a throwaway database with made-up data.
//   npm run test:e2e   (CHROMIUM_PATH=/path/to/chrome if Playwright's browser isn't installed)
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { open, plan, post, start, stop } from "./harness.mjs";

let browser;
before(async () => { browser = await start(); });
after(async () => { await stop(browser); });

const TABLE = "[data-testid=plan-scroll]";
const rowEl = (key) => `${TABLE} tbody tr[data-key="${key}"]`;
const wait = (page, ms = 250) => page.waitForTimeout(ms);
const tops = (page) => page.evaluate((TABLE) => {
  const out = [];
  for (const tr of document.querySelectorAll(`${TABLE} tbody tr[data-key]`)) {
    const g = document.querySelector(`.gantt_task_row[task_id="r${tr.dataset.key}"]`);
    if (g) out.push([tr.dataset.key, Math.round(tr.getBoundingClientRect().top * 10) / 10, Math.round(g.getBoundingClientRect().top * 10) / 10]);
  }
  return out;
}, TABLE);
const gantt = (page, fn, arg) => page.evaluate(fn, arg);
const tableTop = (page) => page.evaluate((T) => document.querySelector(T).scrollTop, TABLE);
const ganttTop = (page) => page.evaluate(() => window.__gantt.getScrollState().y);
const stepOf = async (id) => (await plan()).steps.find((s) => s.id === id);

test("both panes draw the same rows, at the same heights, and stay lined up through a long list", async () => {
  const page = await open(browser, { fixture: "long" });
  const rowCount = await page.locator(`${TABLE} tbody tr[data-key]`).count();
  assert.ok(rowCount > 200, `a long list (${rowCount} rows)`);
  assert.equal(await page.locator(".gantt_task_row").count(), rowCount, "one chart row per table row");
  for (const y of [0, 700, 2500, 99999]) {
    await page.evaluate(([T, y]) => { document.querySelector(T).scrollTop = y; }, [TABLE, y]);
    await wait(page, 300);
    const rows = await tops(page);
    assert.ok(rows.length > 10);
    const worst = Math.max(...rows.map(([, a, b]) => Math.abs(a - b)));
    assert.ok(worst <= 1, `rows line up at scrollTop ${y} (worst offset ${worst}px)`);
  }
  assert.deepEqual(page.errors, []);
});

test("vertical scrolling stays in sync from either side, including with the mouse wheel", async () => {
  const page = await open(browser, { fixture: "long" });
  await page.evaluate(([T]) => { document.querySelector(T).scrollTop = 900; }, [TABLE]);
  await wait(page);
  assert.ok(Math.abs((await ganttTop(page)) - 900) <= 1, "table drives chart");
  await gantt(page, () => window.__gantt.scrollTo(null, 1500));
  await wait(page);
  assert.ok(Math.abs((await tableTop(page)) - 1500) <= 1, "chart drives table");
  await page.mouse.move(1000, 500);
  await page.mouse.wheel(0, 400);
  await wait(page, 400);
  const [a, b] = [await tableTop(page), await ganttTop(page)];
  assert.ok(a > 1500 && Math.abs(a - b) <= 1, `wheel over the chart moves both (${a} vs ${b})`);
  await page.mouse.move(300, 500);
  await page.mouse.wheel(0, -300);
  await wait(page, 400);
  assert.ok(Math.abs((await tableTop(page)) - (await ganttTop(page))) <= 1, "wheel over the table moves both");
});

test("hovering a task highlights it on both sides", async () => {
  const page = await open(browser);
  await page.hover(`${rowEl("1.3")} td:nth-child(2)`);
  await wait(page);
  assert.equal(await page.locator(`${TABLE} tr[data-hot]`).count(), 1);
  const band = await page.evaluate(() => { const b = document.querySelector(".row-band.hot"); const r = document.querySelector('.gantt_task_row[task_id="r1.3"]'); return b && r && Math.abs(b.getBoundingClientRect().top - r.getBoundingClientRect().top) < 1; });
  assert.equal(band, true, "the chart band sits on the same row");
  await page.mouse.move(1100, await page.evaluate(() => document.querySelector('.gantt_task_row[task_id="r1.5"]').getBoundingClientRect().top + 10));
  await wait(page);
  assert.equal(await page.locator(`${TABLE} tr[data-hot]`).getAttribute("data-id"), "1.5", "hover from the chart marks the table row");
  await page.mouse.move(720, 20);
  await wait(page);
  assert.equal(await page.locator(`${TABLE} tr[data-hot]`).count(), 0, "leaving clears it");
});

test("selecting a task, from either side, highlights it on both, and its dependencies show", async () => {
  const page = await open(browser);
  await page.click(`${rowEl("1.5")} td:nth-child(1) span.truncate, ${rowEl("1.5")} td:nth-child(3)`, { position: { x: 4, y: 4 } }).catch(() => {});
  await page.locator(rowEl("1.5")).click({ position: { x: 30, y: 17 } });
  await wait(page);
  assert.equal(await page.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), "1.5");
  assert.equal(await page.locator(".row-band.selected").count(), 1);
  assert.equal(await page.locator(`${TABLE} tr[data-rel=needs]`).getAttribute("data-id"), "1.4", "what it waits on is marked");
  assert.equal(await page.locator(`${TABLE} tr[data-rel=blocks]`).getAttribute("data-id"), "1.6", "what waits on it is marked");
  assert.equal(await page.locator(".row-band.needs").count(), 1);
  assert.ok((await page.locator(".gantt_task_link:not(.link-hidden)").count()) > 0, "its arrows show although arrows are off");
  assert.equal(await page.locator(".gantt_task_link:not(.link-hidden)").count(), 2, "only its own two");
  // from the chart
  const y = await page.evaluate(() => document.querySelector('.gantt_task_row[task_id="r1.3"]').getBoundingClientRect().top + 17);
  const x = await page.evaluate(() => { const b = document.querySelector('.gantt_task_line[task_id="r1.3"]'); const r = b.getBoundingClientRect(); return r.left + r.width / 2; });
  await page.mouse.click(x, y);
  await wait(page);
  assert.equal(await page.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), "1.3");
  await page.keyboard.press("Escape").catch(() => {});
  assert.deepEqual(page.errors, []);
});

test("keyboard: arrows move the selection through the table, Enter opens the editor", async () => {
  const page = await open(browser);
  await page.locator(rowEl("1.2")).click({ position: { x: 30, y: 17 } });
  await page.keyboard.press("ArrowDown");
  await wait(page);
  assert.equal(await page.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), "1.3");
  await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp");
  await wait(page);
  assert.equal(await page.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), "1.1");
  await page.keyboard.press("ArrowLeft"); // 1.1 is a step: nothing to collapse
  await page.keyboard.press("Enter");
  await page.waitForSelector("[role=dialog]");
  assert.ok(await page.locator("[role=dialog]").isVisible());
});

test("an edit in the table shows on the chart straight away and survives a reload", async () => {
  const page = await open(browser);
  const before = await stepOf("1.6");
  const barWidth = () => page.evaluate(() => document.querySelector('.gantt_task_line[task_id="r1.6"]').getBoundingClientRect().width);
  const w0 = await barWidth();
  await page.locator(`${rowEl("1.6")} button[aria-label^="Edit End"]`).click();
  const input = page.locator(`${rowEl("1.6")} input[type=date]`);
  const newEnd = before.end.slice(0, 8) + String(Number(before.end.slice(8)) + 3).padStart(2, "0");
  await input.fill(newEnd);
  await input.press("Enter");
  await wait(page, 120);
  assert.ok((await barWidth()) > w0 + 40, "the bar grew before the server answered");
  await wait(page, 600);
  assert.equal((await stepOf("1.6")).end, newEnd, "saved");
  await page.reload();
  await page.waitForSelector("tbody tr[data-key]");
  await wait(page, 600);
  assert.ok((await barWidth()) > w0 + 40, "still there after a reload");
  assert.match(await page.locator(rowEl("1.6")).innerText(), new RegExp(new Date(newEnd + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })));
});

test("dragging a bar changes the dates in the table and in the database", async () => {
  const page = await open(browser);
  const before = await stepOf("2.6");
  const box = await page.evaluate(() => { const r = document.querySelector('.gantt_task_line[task_id="r2.6"]'); r.scrollIntoView({ block: "center", inline: "center" }); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await wait(page, 300);
  const b2 = await page.evaluate(() => { const b = document.querySelector('.gantt_task_line[task_id="r2.6"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.mouse.move(b2.x, b2.y); await page.mouse.down();
  await page.mouse.move(b2.x + 30, b2.y, { steps: 5 }); await page.mouse.move(b2.x + 64, b2.y, { steps: 5 });
  await page.mouse.up();
  await wait(page, 900);
  const after = await stepOf("2.6");
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const moved = days(before.start, after.start);
  assert.ok(moved >= 3 && moved <= 4, `moved by about the distance dragged, in whole days (${before.start} -> ${after.start})`);
  assert.equal(days(before.end, after.end), moved, "end moved with it (a move, not a resize)");
  assert.match(await page.locator(rowEl("2.6")).innerText(), new RegExp(new Date(after.start + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })));
  void box;
});

test("a locked step doesn't move when dragged", async () => {
  const page = await open(browser);
  await page.click(`${rowEl("0")} button[aria-label^="Open"]`);  // open the milestones group
  await wait(page, 400);
  const locked = (await plan()).steps.find((s) => s.kind === "milestone" && s.locked);
  const b = await page.evaluate((id) => { const r = document.querySelector(`.gantt_task_line[task_id="r${id}"]`); r.scrollIntoView({ block: "center", inline: "center" }); const x = r.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }, locked.id);
  await wait(page, 300);
  const c = await page.evaluate((id) => { const x = document.querySelector(`.gantt_task_line[task_id="r${id}"]`).getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }, locked.id);
  await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 60, c.y, { steps: 6 }); await page.mouse.up();
  await wait(page, 700);
  assert.equal((await stepOf(locked.id)).start, locked.start, "unchanged");
  void b;
});

test("the divider drags, nudges from the keyboard, and either side collapses; the choice is remembered", async () => {
  const page = await open(browser);
  const sep = page.getByRole("separator");
  const leftWidth = () => page.evaluate(() => document.querySelector('section[aria-label="Steps table"]').getBoundingClientRect().width);
  const w0 = await leftWidth();
  const box = await sep.boundingBox();
  await page.mouse.move(box.x + 4, box.y + 40); await page.mouse.down(); await page.mouse.move(box.x + 164, box.y + 40, { steps: 6 }); await page.mouse.up();
  await wait(page, 300);
  const w1 = await leftWidth();
  assert.ok(w1 > w0 + 120, `dragged wider (${w0} -> ${w1})`);
  await sep.focus(); await page.keyboard.press("ArrowLeft"); await page.keyboard.press("ArrowLeft");
  await wait(page, 150);
  assert.ok((await leftWidth()) < w1 - 40, "arrow keys nudge it");
  await page.reload(); await page.waitForSelector("tbody tr[data-key]"); await wait(page, 400);
  assert.ok(Math.abs((await leftWidth()) - (w1 - 48)) < 8, "the position is remembered");
  // collapse the chart
  await page.getByRole("button", { name: "Collapse the chart (table only)" }).click();
  await wait(page, 300);
  assert.equal(await page.locator(".gantt-target").count(), 0, "chart gone");
  assert.ok((await leftWidth()) > 1300, "the table has the full width");
  await page.getByRole("button", { name: "Split" }).click();
  await wait(page, 600);
  assert.equal(await page.locator(".gantt-target").count(), 1);
  await page.getByRole("button", { name: "Collapse the table (chart only)" }).click();
  await wait(page, 500);
  assert.equal(await page.locator('section[aria-label="Steps table"]').count(), 0, "table gone");
  assert.ok((await page.locator(".gantt-target").boundingBox()).width > 1300, "the chart has the full width");
  await page.reload(); await page.waitForSelector(".gantt-target"); await wait(page, 400);
  assert.equal(await page.locator('section[aria-label="Steps table"]').count(), 0, "still chart-only after a reload");
});

test("scroll position carries across when a pane is collapsed and brought back", async () => {
  const page = await open(browser, { fixture: "long" });
  await page.evaluate(([T]) => { document.querySelector(T).scrollTop = 1200; }, [TABLE]);
  await wait(page, 300);
  await page.getByRole("button", { name: "Chart", exact: true }).click();
  await wait(page, 500);
  assert.ok(Math.abs((await ganttTop(page)) - 1200) <= 2, "chart-only keeps the place");
  await page.getByRole("button", { name: "Split" }).click();
  await wait(page, 700);
  assert.ok(Math.abs((await tableTop(page)) - 1200) <= 2 && Math.abs((await ganttTop(page)) - 1200) <= 2, "and so does split");
});

test("on a narrow screen the panes switch instead of sharing the width, and the selection comes along", async () => {
  const page = await open(browser, { width: 390, height: 844 });
  assert.equal(await page.getByRole("separator").count(), 0);
  assert.equal(await page.locator(".gantt-target").count(), 0, "table first");
  await page.locator(rowEl("1.4")).click({ position: { x: 20, y: 17 } });
  await page.getByRole("button", { name: "Chart", exact: true }).click();
  await wait(page, 700);
  assert.equal(await page.locator('section[aria-label="Steps table"]').count(), 0);
  assert.equal(await page.locator(".row-band.selected").count(), 1, "the selected task is marked in the chart");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `the page doesn't scroll sideways (${overflow}px)`);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await wait(page, 400);
  assert.equal(await page.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), "1.4");
});

test("one set of filters and grouping drives both panes", async () => {
  const page = await open(browser);
  const counts = async () => [await page.locator(`${TABLE} tbody tr[data-key]`).count(), await page.locator(".gantt_task_row").count()];
  const [t0, g0] = await counts(); assert.equal(t0, g0);
  await page.getByLabel("Search").fill("valve");
  await wait(page, 400);
  const [t1, g1] = await counts(); assert.ok(t1 < t0 && t1 === g1, `search narrows both (${t1}/${g1})`);
  await page.getByLabel("Search").fill("");
  await page.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: /^Late/ }).click();
  await wait(page, 500);
  const [t2, g2] = await counts();
  assert.ok(t2 === g2 && t2 >= 2 && t2 < 12, `late steps only (${t2}/${g2})`);
  assert.equal(await page.locator(`${TABLE} tr[data-late]`).count(), 2);
  await page.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: "All statuses" }).click();
  await page.getByRole("combobox", { name: "Group by" }).click();
  await page.getByRole("option", { name: "By person" }).click();
  await wait(page, 500);
  const [t3, g3] = await counts();
  assert.equal(t3, g3, "grouped by person: same rows in both");
  assert.ok(await page.locator(`${TABLE} tr[data-key^="@Person A"]`).count() > 1);
  const shared = (await plan()).steps.filter((s) => s.owner.includes(",")).length;
  assert.ok(shared > 0);
  await page.getByRole("button", { name: "Collapse all" }).click();
  await wait(page, 400);
  const [t4, g4] = await counts();
  assert.ok(t4 < t3 && t4 === g4, "collapsing hides the rows in both");
  assert.deepEqual(page.errors, []);
});

test("the 30-second refresh leaves an edit in progress, the selection and both scroll positions alone", async () => {
  const page = await open(browser, { fixture: "long" });
  await page.locator(rowEl("3.4")).click({ position: { x: 30, y: 17 } });
  await page.evaluate(([T]) => { document.querySelector(T).scrollTop = 700; }, [TABLE]);
  await wait(page, 300);
  await page.locator(`${rowEl("3.4")} button[aria-label^="Edit Description"]`).click();
  const input = page.locator(`${rowEl("3.4")} input`);
  await input.fill("half typed name");
  await post({ action: "update", id: "5.2", expectName: (await stepOf("5.2")).name, changes: { notes: "changed by someone else" }, expect: { notes: (await stepOf("5.2")).notes } });
  const before = [await tableTop(page), await ganttTop(page)];
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));  // what the 30-second timer does
  await wait(page, 700);
  assert.equal(await input.inputValue(), "half typed name", "the half-typed edit is still there");
  assert.equal(await page.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), "3.4");
  assert.deepEqual([await tableTop(page), await ganttTop(page)], before);
  await input.press("Escape");
  await wait(page, 200);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await wait(page, 700);
  assert.deepEqual([await tableTop(page), await ganttTop(page)], before, "scroll untouched by a refresh with nothing being edited");
  assert.equal(await page.locator(`${TABLE} tr[data-selected]`).getAttribute("data-id"), "3.4");
});

test("an edit that clashes with someone else's change is refused with a clear message (the edit guard)", async () => {
  const page = await open(browser);
  const s = await stepOf("1.7");
  await page.locator(`${rowEl("1.7")} button[aria-label^="Edit Description"]`).click();
  const input = page.locator(`${rowEl("1.7")} input`);
  await post({ action: "update", id: "1.7", expectName: s.name, changes: { name: "Renamed by someone else" }, expect: { name: s.name } });
  await input.fill("My rename");
  await input.press("Enter");
  await page.waitForSelector("[role=alert]");
  assert.match(await page.locator("[role=alert]").first().innerText(), /changed since the page loaded/i);
  assert.equal((await stepOf("1.7")).name, "Renamed by someone else");
});

test("a step waiting on one that hasn't finished is flagged in both panes", async () => {
  const page = await open(browser);
  const s = await stepOf("1.6"), dep = await stepOf("1.5");
  assert.equal(dep.status, "In progress");
  assert.equal(await page.locator(`${rowEl("1.6")} svg[aria-label^="Starts before"]`).count(), 0, "fine to begin with");
  const early = new Date(Date.parse(dep.end + "T00:00:00Z") - 2 * 86400000).toISOString().slice(0, 10);
  await post({ action: "update", id: "1.6", expectName: s.name, changes: { start: early }, expect: { start: s.start } });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await wait(page, 900);
  assert.equal(await page.locator(`${rowEl("1.6")} svg[aria-label^="Starts before"]`).count(), 1, "flagged in the table");
  assert.equal(await page.locator('.gantt_task_line.has-conflict[task_id="r1.6"]').count(), 1, "and on the bar");
  assert.match(await page.locator(`${rowEl("1.6")} td:nth-child(3)`).getAttribute("title"), /^Starts before 1\.5 .* finishes \(/, "and hovering the date says which step and when it finishes");
  assert.deepEqual(page.errors, []);
});

test("the chart opens at the next work when the plan starts weeks away, instead of on an empty grid", async () => {
  const page = await open(browser);
  const plus = (iso, days) => new Date(Date.parse(iso + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
  for (const s of (await plan()).steps.filter((x) => x.leaf && x.start && x.end && !x.id.startsWith("0"))) {
    await post({ action: "update", id: s.id, expectName: s.name, changes: { start: plus(s.start, 60), end: plus(s.end, 60), status: "Not started", locked: false }, expect: { start: s.start, end: s.end, status: s.status, locked: s.locked } });
  }
  await page.reload();
  await page.waitForSelector("tbody tr[data-key]");
  await wait(page, 900);
  const where = await page.evaluate(() => {
    const g = window.__gantt, starts = g.getTaskByTime().filter((t) => t.kind === "step" && !t.unscheduled && t.status !== "Done").map((t) => t.start_date.getTime());
    return { first: g.posFromDate(new Date(Math.min(...starts))), view: g.getScrollState().x, width: g.$task.offsetWidth };
  });
  assert.ok(where.first >= where.view && where.first < where.view + where.width / 2, `the first bar starts in the left half of the pane (${JSON.stringify(where)})`);
  await page.getByRole("button", { name: "Today" }).click();  // the Today button still goes to today
  await wait(page, 300);
  assert.ok(await page.evaluate(() => { const g = window.__gantt, t = g.posFromDate(new Date()), v = g.getScrollState().x; return t >= v && t <= v + g.$task.offsetWidth; }), "Today scrolls today into view");
  assert.deepEqual(page.errors, []);
});
