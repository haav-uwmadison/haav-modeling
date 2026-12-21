// Run the plan API against a throwaway in-process Postgres (PGlite) instead of Neon:
//   node --import ./dev/register.mjs dev/server.mjs
// It swaps the "@neondatabase/serverless" import for ./neon-shim.mjs, so server/plan.mjs runs unchanged and no
// connection string is ever used. For local development and tests only; nothing in the deployed site imports dev/.
import { register } from "node:module";
register("./neon-hooks.mjs", import.meta.url);
