import type { Pool } from "pg";

import { runMigrations } from "@/lib/db/migrate";
import { createPool } from "@/lib/db/pool";

/**
 * Postgres-backed tests run only when TEST_DATABASE_URL is set (`npm run test:db`, with
 * the Docker database from `npm run db:up`); plain `npm test` skips them.
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim() || undefined;

export type TestDatabase = {
  pool: Pool;
  /** A connection URL that uses this schema, for code that opens its own connections. */
  url: string;
  /** Empties every table, keeping the schema. */
  reset(): Promise<void>;
  /** Drops the schema and closes the pool. */
  destroy(): Promise<void>;
};

/** A freshly migrated, private schema, so test files can run in parallel. */
export async function createTestDatabase(connectionString: string): Promise<TestDatabase> {
  const schema = `test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = createPool({ connectionString, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();

  const url = new URL(connectionString);
  url.searchParams.set("options", `-c search_path=${schema}`);
  const pool = createPool({ connectionString: url.toString() });
  await runMigrations(pool);

  return {
    pool,
    url: url.toString(),
    async reset() {
      await pool.query(
        "TRUNCATE products, price_history, notifications, check_failures RESTART IDENTITY CASCADE",
      );
    },
    async destroy() {
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    },
  };
}
