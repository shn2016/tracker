import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { describeRepositoryContract, minimalProduct } from "@/lib/repository/contract";
import { PostgresTrackerRepository } from "@/lib/repository/postgres";
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from "@/lib/testing/postgres";

describe.skipIf(!TEST_DATABASE_URL)("PostgresTrackerRepository", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase(TEST_DATABASE_URL!);
  });

  beforeEach(async () => {
    await database.reset();
  });

  afterAll(async () => {
    await database?.destroy();
  });

  describeRepositoryContract("postgres", async () => new PostgresTrackerRepository(database.pool));

  it("requires a transaction for advisory locks", async () => {
    await expect(new PostgresTrackerRepository(database.pool).lock("key")).rejects.toThrow(
      /inside a transaction/,
    );
  });

  it("stores prices exactly, as numeric rather than floating point", async () => {
    const repository = new PostgresTrackerRepository(database.pool);
    await repository.insertProduct({ ...minimalProduct("p1"), currentPrice: 0.1 + 0.2 });

    const { rows } = await database.pool.query("SELECT current_price::text AS price FROM products");
    expect(rows).toEqual([{ price: "0.30" }]);
    expect((await repository.getProduct("p1"))?.currentPrice).toBe(0.3);
  });

  it("enforces the schema's value checks", async () => {
    const repository = new PostgresTrackerRepository(database.pool);

    await expect(
      repository.insertProduct({ ...minimalProduct("p1"), site: "not-a-site" as never }),
    ).rejects.toThrow(/check constraint/);
    await expect(
      repository.insertProduct({ ...minimalProduct("p2"), targetPrice: -1 }),
    ).rejects.toThrow(/check constraint/);
  });

  it("makes a second transaction wait for a held advisory lock", async () => {
    const repository = new PostgresTrackerRepository(database.pool);
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstHoldsLock = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstLocked!: () => void;
    const locked = new Promise<void>((resolve) => {
      firstLocked = resolve;
    });

    const first = repository.transaction(async (transaction) => {
      await transaction.lock("shared");
      events.push("first locked");
      firstLocked();
      await firstHoldsLock;
      events.push("first done");
    });
    await locked;
    const second = repository.transaction(async (transaction) => {
      await transaction.lock("shared");
      events.push("second locked");
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(events).toEqual(["first locked"]);
    releaseFirst();
    await Promise.all([first, second]);
    expect(events).toEqual(["first locked", "first done", "second locked"]);
  });
});
