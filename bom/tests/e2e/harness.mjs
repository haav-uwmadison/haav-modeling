// Starts the plan API on a throwaway in-memory database and the Vite dev server in front of it, and opens browser pages.
// Needs playwright-core and a Chromium (set CHROMIUM_PATH if Playwright's own download isn't installed).
import { spawn, spawnSync } from "node:child_process";
import { chromium } from "playwright-core";

export const API_PORT = 8792, WEB_PORT = 5174;
export const API = `http://127.0.0.1:${API_PORT}`, WEB = `http://localhost:${WEB_PORT}`;
const children = [];

async function waitFor(url, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if ((await fetch(url)).status < 500) return; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`${url} did not come up`);
}

export async function start() {
  const env = { ...process.env, PLAN_API: API };
  for (const name of ["DATABASE_URL", "POSTGRES_URL", "PLAN_PREVIEW_DATABASE_URL"]) delete env[name];  // nothing here may hold a real connection string
  children.push(spawn("node", ["--import", "./dev/register.mjs", "dev/server.mjs", "--port", String(API_PORT)], { env, stdio: "ignore" }));
  children.push(spawn("npx", ["vite", "--port", String(WEB_PORT), "--strictPort", "--bypass-lock"], { env, stdio: "ignore" }));
  await waitFor(`${API}/api/plan`);
  await waitFor(`${WEB}/process/`);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  return browser;
}
export async function stop(browser) {
  await browser?.close();
  for (const c of children) c.kill();
}
export const reset = (fixture = "plan") => fetch(`${API}/__reset?fixture=${fixture}`, { method: "POST" });
/** Change the made-up BOM the dev API serves at /api/bom (see dev/fake-bom.mjs): { op: "set" | "delete" | "renumber" | "unreadable" | "reset", ... }. */
export const bom = (change) => fetch(`${API}/__bom`, { method: "POST", body: JSON.stringify(change) });
export const plan = async () => (await fetch(`${API}/api/plan`)).json();
export const post = async (body) => (await fetch(`${API}/api/plan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();

/** A fresh page on the process page, loaded and settled. */
export async function open(browser, { width = 1440, height = 900, fixture = "plan", path = "/process/" } = {}) {
  await reset(fixture);
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: false });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(WEB + path);
  await page.waitForSelector("tbody tr[data-key]");
  await page.waitForTimeout(700);
  page.errors = errors;
  return page;
}

// ---- The BOM page: the real api/bom.py and api/edit.py behind a made-up in-memory workbook (dev/bom_stub.py) ----
export const BOM_PORT = 8793;
export const BOM_API = `http://127.0.0.1:${BOM_PORT}`;
const python = process.env.PYTHON || "python3";

/** True if the python in use has openpyxl (the BOM api needs it). */
export function pythonReady() {
  return spawnSync(python, ["-c", "import openpyxl"], { stdio: "ignore" }).status === 0;
}

export async function startBomStub() {
  const env = { ...process.env };
  for (const name of ["BOM_SHEET_ID", "BOM_SCRIPT_URL", "BOM_SCRIPT_SECRET", "DATABASE_URL"]) delete env[name];
  env.BOM_LINKS_JSON = JSON.stringify({ "Fiberglass Cloth": "https://example.com/cloth" });
  children.push(spawn(python, ["dev/bom_stub.py", "--port", String(BOM_PORT)], { env, stdio: "ignore" }));
  await waitFor(`${BOM_API}/api/edit`);
}

/** Send the page's /api/bom and /api/edit calls to the stub (the dev server only proxies /api to the plan API). */
export async function routeBom(page) {
  await page.route(/\/api\/(bom|edit)(\?.*)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = await fetch(BOM_API + url.pathname, { method: request.method(), headers: request.headers()["content-type"] ? { "Content-Type": request.headers()["content-type"] } : {}, body: request.method() === "POST" ? request.postData() : undefined });
    await route.fulfill({ status: reply.status, headers: { "content-type": "application/json" }, body: await reply.text() });
  });
}
