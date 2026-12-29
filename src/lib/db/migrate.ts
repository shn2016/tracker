import type { Pool } from "pg";

import { MIGRATIONS, type Migration } from "@/lib/db/migrations";

// Any constant works; it only has to be the same for every process running migrations.
const MIGRATION_LOCK_ID = 727_001;

/**
 * Applies pending migrations, each in its own transaction, and returns the ids applied.
 * Safe to run from several processes at once: they queue on an advisory lock, and a
 * migration that another process already applied is skipped.
 */
export async function runMigrations(
  pool: Pool,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const { rows } = await client.query<{ id: string }>("SELECT id FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.id));
    const pending = [...migrations]
      .sort((a, b) => a.id.localeCompare(b.id))
      .filter((migration) => !applied.has(migration.id));

    for (const migration of pending) {
      try {
        await client.query("BEGIN");
        await client.query(migration.sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${migration.id} failed: ${(error as Error).message}`, {
          cause: error,
        });
      }
    }

    return pending.map((migration) => migration.id);
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]).catch(() => undefined);
    client.release();
  }
}
