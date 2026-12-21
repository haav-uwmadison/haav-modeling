// Adds what the newer site versions need to the plan database. Prints what it would run and changes nothing unless given --apply.
//   DATABASE_URL=... npm run migrate              (shows the statements and the database host)
//   DATABASE_URL=... npm run migrate -- --apply   (runs them)
// The live site never runs these itself; see "Linking steps to BOM parts" in README.md.
import { neon } from "@neondatabase/serverless";
import { migrationStatements } from "../server/migrations.mjs";

const table = process.env.PLAN_TABLE || "process_items";
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
if (!url) { console.error("Set DATABASE_URL to the plan database's connection string first."); process.exit(1); }
const statements = migrationStatements(table);
let host = "(unreadable address)";
try { host = new URL(url).host; } catch { /* keep the placeholder */ }

console.log(`Database host: ${host}\nTable: ${table}\n`);
for (const statement of statements) console.log(`${statement};`);
if (!process.argv.includes("--apply")) { console.log("\nNothing was run. Add --apply to run the statement above."); process.exit(0); }

const sql = neon(url);
for (const statement of statements) await sql.query(statement);
const found = await sql.query(`SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = 'parts'`, [table]);
console.log(found.length ? `\nDone: ${table}.parts is a ${found[0].data_type} column.` : "\nThe column is still missing; check the output above.");
process.exit(found.length ? 0 : 1);
