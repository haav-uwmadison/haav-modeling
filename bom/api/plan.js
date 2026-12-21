// GET /api/plan: the fabrication plan and its key dates. POST /api/plan: one change
// ({ action: create | update | delete | keyDate.create | keyDate.update | keyDate.delete, ... }).
import { PlanError, apply, readPlan } from "../server/plan.mjs";

const MAX_BYTES = 20000;

/** The request body as text; Vercel may have parsed it already. */
async function bodyText(req) {
  if (req.body !== undefined && req.body !== null) return typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export default async function handler(req, res) {
  const reply = (status, data) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    res.end(JSON.stringify(data));
  };
  try {
    if (req.method === "GET") return reply(200, await readPlan());
    if (req.method !== "POST") return reply(405, { ok: false, error: "Method not allowed" });
    if (!String(req.headers["content-type"] || "").startsWith("application/json")) return reply(400, { ok: false, error: "Bad request" });
    const text = await bodyText(req);
    if (text.length > MAX_BYTES) return reply(400, { ok: false, error: "Bad request" });
    return reply(200, await apply(JSON.parse(text)));
  } catch (error) {
    if (error instanceof PlanError) return reply(409, { ok: false, error: error.message });
    console.error("plan:", error);
    return reply(502, { ok: false, error: req.method === "GET" ? "Could not read the plan" : "The change was not saved" });
  }
}
