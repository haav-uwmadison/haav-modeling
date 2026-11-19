// Saved setups, stored in Postgres and shared by everyone.
//   GET            → [{ name, data, site_version, updated_at }]
//   PUT  {name, data} → upsert
//   DELETE ?name=  → remove
import { sql, ensureSchema, DB_URL } from "@/lib/db";
import VERSIONS from "@/lib/versions.json";
import { connection } from "next/server";

const bad = (msg, status = 400) => Response.json({ error: msg }, { status });

export async function GET() {
  await connection();                       // never prerender: read the table on every request
  if (!DB_URL) return bad("no database configured", 503);
  await ensureSchema();
  const rows = await sql()`SELECT name, data, site_version, updated_at FROM setups ORDER BY name`;
  return Response.json(rows, { headers: { "cache-control": "no-store" } });
}

export async function PUT(req) {
  if (!DB_URL) return bad("no database configured", 503);
  const body = await req.json().catch(() => null);
  const name = String(body?.name || "").trim();
  if (!name || name.length > 80) return bad("name required (≤ 80 chars)");
  if (!body?.data || typeof body.data !== "object") return bad("data required");
  await ensureSchema();
  const rows = await sql()`INSERT INTO setups (name, data, site_version) VALUES (${name}, ${JSON.stringify(body.data)}::jsonb, ${VERSIONS.site})
    ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, site_version = EXCLUDED.site_version, updated_at = now()
    RETURNING name, data, site_version, updated_at`;
  return Response.json(rows[0]);
}

export async function DELETE(req) {
  if (!DB_URL) return bad("no database configured", 503);
  const name = new URL(req.url).searchParams.get("name") || "";
  if (!name) return bad("name required");
  await ensureSchema();
  await sql()`DELETE FROM setups WHERE name = ${name}`;
  return Response.json({ ok: true });
}
