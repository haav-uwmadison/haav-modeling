// Copy the haav Python package (../../haav) into public/py/haav so the browser can load it, write public/py/manifest.json,
// copy its hull.json to lib/, and export the static data the input panels need to lib/model-data.json.
// Runs before dev, build and test; a no-op where the repo root isn't present (Vercel builds only this folder).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, "..");
const pkg = path.resolve(site, "../haav");
const repo = path.resolve(site, "../..");
if (!existsSync(pkg)) process.exit(0);

const files = [];
function walk(dir, rel = "") {
  for (const name of readdirSync(dir).sort()) {
    if (name === "__pycache__" || name.startsWith(".")) continue;
    const p = path.join(dir, name), r = rel ? `${rel}/${name}` : name;
    if (statSync(p).isDirectory()) walk(p, r);
    else if (/\.(py|csv|json)$/.test(name)) files.push(r);
  }
}
walk(pkg);
const out = path.join(site, "public/py/haav");
rmSync(out, { recursive: true, force: true });
for (const f of files) {
  mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
  copyFileSync(path.join(pkg, f), path.join(out, f));
}
const version = existsSync(path.join(repo, "VERSION")) ? readFileSync(path.join(repo, "VERSION"), "utf8").trim() : "dev";
writeFileSync(path.join(site, "public/py/manifest.json"), JSON.stringify({ version, files }, null, 1) + "\n");
copyFileSync(path.join(pkg, "data/hull.json"), path.join(site, "lib/hull.json"));

const python = ["../../.venv/bin/python", "python3"].map((p) => path.resolve(site, p)).find((p) => existsSync(p)) || "python3";
const r = spawnSync(python, ["-m", "haav.api", "site-data"], { cwd: path.resolve(site, ".."), encoding: "utf8" });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
const target = path.join(site, "lib/model-data.json");
if (!existsSync(target) || readFileSync(target, "utf8") !== r.stdout) { writeFileSync(target, r.stdout); console.log("lib/model-data.json updated"); }
console.log(`public/py/haav: ${files.length} files (haav ${version})`);
