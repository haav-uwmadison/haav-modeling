// Copy the repo's VERSION into lib/versions.json "site" so the site shows the repo version.
// Runs before build and test; a no-op where the repo root isn't present (Vercel builds only this folder).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const root = new URL("../../../VERSION", import.meta.url);
const file = new URL("../lib/versions.json", import.meta.url);
if (existsSync(root)) {
  const v = readFileSync(root, "utf8").trim();
  const j = JSON.parse(readFileSync(file, "utf8"));
  if (j.site !== v) { j.site = v; writeFileSync(file, JSON.stringify(j, null, 2) + "\n"); console.log(`versions.json site -> ${v}`); }
}
