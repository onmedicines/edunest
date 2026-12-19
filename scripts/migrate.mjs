// Brings the Supabase database up to date. Runs before `dev` and `build`, so
// nobody has to paste SQL into the dashboard. Needs SUPABASE_DB_URL.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

const root = path.join(import.meta.dirname, "..");
const migrationsDir = path.join(root, "supabase", "migrations");

try {
  process.loadEnvFile(path.join(root, ".env.local"));
} catch {
  // No .env.local (e.g. on a host): the variables come from the environment.
}

const url = process.env.SUPABASE_DB_URL;

if (!url) {
  console.warn("[db] SUPABASE_DB_URL is not set, skipping database setup. Summaries need it at least once.");
} else {
  let sql;
  try {
    const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    sql = postgres(url, {
      max: 1,
      connect_timeout: 15,
      ssl: isLocal ? false : "require",
      onnotice: () => {},
    });

    const [{ exists }] = await sql`select to_regclass('public.rooms') is not null as exists`;
    if (!exists) {
      console.log("[db] Empty database, creating the base tables…");
      await sql.unsafe(await readFile(path.join(root, "supabase-schema.sql"), "utf8"));
    }

    const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      await sql.unsafe(await readFile(path.join(migrationsDir, file), "utf8"));
    }
    // Tell Supabase's API about any new tables or columns.
    await sql`notify pgrst, 'reload schema'`;
    console.log("[db] Database is up to date.");
  } catch (error) {
    // Not fatal: everything except summaries works without these changes.
    console.error(`[db] Database setup failed: ${error.message || error.code}`);
    console.error("[db] Check SUPABASE_DB_URL (use the Session pooler connection string).");
  } finally {
    await sql?.end({ timeout: 5 });
  }
}
