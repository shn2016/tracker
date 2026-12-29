import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runMigrations } from "@/lib/db/migrate";
import { MIGRATIONS } from "@/lib/db/migrations";
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from "@/lib/testing/postgres";

describe.skipIf(!TEST_DATABASE_URL)("runMigrations", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    // Already migrated once by the helper.
    database = await createTestDatabase(TEST_DATABASE_URL!);
  });

  afterAll(async () => {
    await database?.destroy();
  });

  it("records applied migrations and skips them next time", async () => {
    const { rows } = await database.pool.query<{ id: string }>(
      "SELECT id FROM schema_migrations ORDER BY id",
    );
    expect(rows.map(({ id }) => id)).toEqual(MIGRATIONS.map(({ id }) => id));
    await expect(runMigrations(database.pool)).resolves.toEqual([]);
  });

  it("is safe to run from several processes at once", async () => {
    const extra = [...MIGRATIONS, { id: "9999_concurrent", sql: "CREATE TABLE concurrent_probe (id int)" }];

    const results = await Promise.all([
      runMigrations(database.pool, extra),
      runMigrations(database.pool, extra),
      runMigrations(database.pool, extra),
    ]);

    expect(results.flat()).toEqual(["9999_concurrent"]);
  });

  it("rolls back a failing migration and names it", async () => {
    const broken = [
      ...MIGRATIONS,
      { id: "9999_concurrent", sql: "" },
      { id: "9999_zz_broken", sql: "CREATE TABLE half_done (id int); SELECT * FROM no_such_table" },
    ];

    await expect(runMigrations(database.pool, broken)).rejects.toThrow(/Migration 9999_zz_broken failed/);
    const { rows } = await database.pool.query(
      "SELECT to_regclass('half_done') AS half_done, (SELECT count(*) FROM schema_migrations WHERE id = '9999_zz_broken')::int AS recorded",
    );
    expect(rows).toEqual([{ half_done: null, recorded: 0 }]);
  });
});
