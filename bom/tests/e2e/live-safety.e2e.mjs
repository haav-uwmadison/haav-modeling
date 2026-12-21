// The live site must never show the made-up sample data as if it were real. This builds the site the way Vercel does for
// production and for a preview, serves each build with the database and the sheet unreachable, and looks at what a visitor sees.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const builds = {};
let browser, work;

function build(env) {
  const dir = join(work, env);
  execFileSync("npx", ["vite", "build", "--outDir", dir, "--emptyOutDir"], { env: { ...process.env, VERCEL_ENV: env }, stdio: "ignore" });
  execFileSync("node", ["scripts/finish-build.mjs", dir], { env: { ...process.env, VERCEL_ENV: env }, stdio: "ignore" });
  return dir;
}
/** Serves a build like the real site's rewrites do (/process -> its page) and answers every /api call with a failure. */
function serve(dir) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = new URL(req.url, "http://x").pathname;
      if (path.startsWith("/api/")) { res.statusCode = 502; res.setHeader("Content-Type", "application/json"); res.end('{"error":"down"}'); return; }
      let file = join(dir, path === "/process" || path === "/process/" ? "process/index.html" : path === "/" ? "index.html" : path);
      if (!existsSync(file) || statSync(file).isDirectory()) { res.statusCode = 404; res.end("not found"); return; }
      res.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
      res.end(readFileSync(file));
    }).listen(0, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}
async function visit(env, path) {
  const { server, url } = await serve(builds[env]);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.goto(url + path);
  await page.waitForTimeout(1500);
  const text = await page.locator("body").innerText();
  const html = await page.content();
  server.close();
  return { text, html };
}

before(async () => {
  work = mkdtempSync(join(tmpdir(), "bom-live-"));
  for (const env of ["production", "preview"]) builds[env] = build(env);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
});
after(async () => { await browser?.close(); rmSync(work, { recursive: true, force: true }); });

test("the production build carries no sample files", () => {
  assert.ok(!existsSync(join(builds.production, "plan.json")) && !existsSync(join(builds.production, "bom.json")));
  assert.ok(existsSync(join(builds.preview, "plan.json")) && existsSync(join(builds.preview, "bom.json")), "previews keep them");
});

for (const [name, path, what] of [["plan", "/process", /plan/i], ["BOM", "/", /spreadsheet/i]]) {
  test(`live site, ${name} page, database or sheet unreachable: a clear error and none of the made-up data`, async () => {
    const { text } = await visit("production", path);
    assert.match(text, /Can't read/);
    assert.match(text, what);
    assert.match(text, /Try again/);
    assert.doesNotMatch(text, /Sample data|Person A|Sample boat|Fiberglass cloth|Hull shell/);
  });

  test(`preview, ${name} page, database or sheet unreachable: the sample is shown and labelled`, async () => {
    const { text } = await visit("preview", path);
    assert.match(text, /Sample data/);
    assert.match(text, name === "plan" ? /Person A/ : /Sample boat|Hull/);
  });
}
