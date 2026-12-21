// Database changes made by hand with `npm run migrate`, never by the live site. Each is additive and safe to run twice, and the
// code before and after it keeps working against both the old and the new table, so the order of release does not matter.
//
// 001: process_items.parts, the BOM parts each step needs, as a JSON list of { id, name }. Adding a column with a constant
// default is instant in Postgres 11 and later (no table rewrite), and the older versions of the site ignore the column.

/** The statements for one migration, for the table named `table` (a plain name, checked by the caller). */
export function migrationStatements(table) {
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error("The table must have a plain name");
  return [`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS parts jsonb NOT NULL DEFAULT '[]'::jsonb`];
}
