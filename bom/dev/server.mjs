// A local stand-in for the site's /api/plan: serves the real api/plan.js handler on a throwaway PGlite database,
// loaded with made-up data from ./fixtures.mjs.
//   node --import ./dev/register.mjs dev/server.mjs [--root <dir>] [--port 8791] [--fixture plan|long]
// POST /__reset?fixture=plan|long reloads the fixture (tests use it to start from a known plan). /api/bom serves a made-up BOM (fake-bom.mjs).
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

for (const name of ["DATABASE_URL", "POSTGRES_URL", "PLAN_PREVIEW_DATABASE_URL"]) delete process.env[name];  // belt and braces: this process can't hold a real connection string
process.env.VERCEL_ENV = "development";  // local data: the page labels it, and the plan may start from made-up data
process.env.DATABASE_URL = "pglite://throwaway";  // plan.mjs wants a value; the shim ignores it
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const root = resolve(arg("root", new URL("..", import.meta.url).pathname));
const port = Number(arg("port", 8791));
const { default: handler } = await import(pathToFileURL(`${root}/api/plan.js`).href);
const { ensure } = await import(pathToFileURL(`${root}/server/plan.mjs`).href);
const { pg } = await import("./neon-shim.mjs");
const { FIXTURES } = await import("./fixtures.mjs");
const { bomAnswer, bomChange } = await import("./fake-bom.mjs");

async function load(name) {
  await ensure();  // creates the table (and seeds it) on first use
  await pg.query("DELETE FROM process_items");
  for (const i of (FIXTURES[name] ?? FIXTURES.plan)()) {
    await pg.query(`INSERT INTO process_items (id, name, owner, start_on, end_on, depends_on, status, notes, kind, locked, parts) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
      [i.id, i.name, i.owner, i.start || null, i.end || null, i.dependsOn, i.status, i.notes, i.kind, i.locked, JSON.stringify(i.parts ?? [])]);
  }
}
await load(arg("fixture", "plan"));

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/__reset" && req.method === "POST") { bomChange({ op: "reset" }); await load(url.searchParams.get("fixture") ?? "plan"); res.end("ok"); return; }
  if (url.pathname === "/api/plan") return handler(req, res);
  // A made-up BOM stands in for /api/bom; a test changes it with POST /__bom (see fake-bom.mjs).
  if (url.pathname === "/api/bom") { const [status, body] = bomAnswer(); res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); return; }
  if (url.pathname === "/__bom" && req.method === "POST") {
    const chunks = []; for await (const c of req) chunks.push(c);
    try { bomChange(JSON.parse(Buffer.concat(chunks).toString("utf8"))); res.end("ok"); } catch (e) { res.statusCode = 400; res.end(String(e.message)); }
    return;
  }
  res.statusCode = 404; res.end("not found");
}).listen(port, "127.0.0.1", () => console.log(`plan API (throwaway database) on http://127.0.0.1:${port}`));
