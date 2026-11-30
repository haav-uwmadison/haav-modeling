// Postgres (Neon through the Vercel marketplace). One table: saved setups, shared by everyone who opens the site.
import { neon } from "@neondatabase/serverless";

export const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED || "";

let ready;
export function sql() {
  if (!DB_URL) throw new Error("No database: set DATABASE_URL (Vercel → Storage → Postgres, connected to this project)");
  return neon(DB_URL);
}

// create the table on first use; cheap and idempotent
export async function ensureSchema() {
  if (!ready) {
    const q = sql();
    ready = q`CREATE TABLE IF NOT EXISTS setups (
      id serial PRIMARY KEY,
      name text UNIQUE NOT NULL,
      data jsonb NOT NULL,
      site_version text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
  }
  await ready;
}
