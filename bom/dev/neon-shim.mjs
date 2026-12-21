// A stand-in for @neondatabase/serverless's neon(): the same two calls server/plan.mjs makes (query, transaction),
// answered by an in-memory PGlite database. The connection string is ignored on purpose.
import { PGlite } from "@electric-sql/pglite";

export const pg = (globalThis.__planDb ??= new PGlite());  // shared, so dev/server.mjs can reset it

export function neon(url) {
  (globalThis.__neonUrls ??= []).push(url);  // lets a test see which connection string plan.mjs chose
  return {
    query: async (text, params = []) => (await pg.query(text, params)).rows,
    transaction: async (build) => {
      const queries = build({ query: (text, params = []) => ({ text, params }) });
      return pg.transaction(async (tx) => {
        const out = [];
        for (const q of queries) out.push((await tx.query(q.text, q.params)).rows);
        return out;
      });
    },
  };
}
