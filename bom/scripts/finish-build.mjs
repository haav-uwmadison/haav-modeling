// Runs after `vite build`. The made-up sample copies in public/ (marked `sample: true`) are for local development and
// previews; this removes them from a production build so the live site can never serve them.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SAMPLE_OK } from "../src/lib/fallback.js";

const FILES = ["bom.json", "plan.json"];

/** Deletes sample fallback files from `dir` unless `env` ("development" | "preview") allows them. Returns the names removed. */
export function stripSamples(dir, env) {
  if (SAMPLE_OK.includes(env)) return [];
  const removed = [];
  for (const name of FILES) {
    const file = `${dir}/${name}`;
    if (!existsSync(file)) continue;
    let sample = false;
    try { sample = JSON.parse(readFileSync(file, "utf8")).sample === true; } catch { sample = true; }  // an unreadable file isn't worth serving either
    if (sample) { rmSync(file); removed.push(name); }
  }
  return removed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const removed = stripSamples(process.argv[2] || new URL("../dist", import.meta.url).pathname, process.env.VERCEL_ENV || "");
  if (removed.length) console.log(`finish-build: removed sample data from the build (${removed.join(", ")}); the live site shows an error instead of made-up data.`);
}
