import { execFile } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { minimalProduct } from "@/lib/repository/contract";
import { PostgresTrackerRepository } from "@/lib/repository/postgres";
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from "@/lib/testing/postgres";

const exec = promisify(execFile);
const projectRoot = fileURLToPath(new URL("../../", import.meta.url));

describe.skipIf(!TEST_DATABASE_URL)("npm scripts against Postgres", () => {
  let database: TestDatabase;
  let workDir: string;

  beforeAll(async () => {
    database = await createTestDatabase(TEST_DATABASE_URL!);
    workDir = await mkdtemp(path.join(await realpath(tmpdir()), "tracker-cli-"));
  });

  beforeEach(async () => {
    await database.reset();
  });

  afterAll(async () => {
    await database?.destroy();
    if (workDir) {
      await rm(workDir, { force: true, recursive: true });
    }
  });

  async function runScript(script: string, args: string[] = []) {
    // DATABASE_URL set in the environment wins over the project's .env files.
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: database.url };

    return exec(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), path.join(projectRoot, "src/scripts", script), ...args],
      { cwd: projectRoot, env, timeout: 20_000 },
    );
  }

  it("db:migrate reports an up-to-date schema", async () => {
    const { stdout } = await runScript("db-migrate.ts");

    expect(stdout.trim()).toBe("Database schema is up to date.");
  });

  it("db:import loads a tracker JSON file", async () => {
    const file = path.join(workDir, "tracker.json");
    await writeFile(
      file,
      JSON.stringify({
        version: 1,
        products: [minimalProduct("p1")],
        priceHistory: [
          {
            id: "h1",
            productId: "p1",
            price: 99,
            currency: "AUD",
            checkedAt: "2026-04-01T00:00:00.000Z",
            source: "initial",
          },
        ],
        notifications: [],
      }),
    );

    const { stdout } = await runScript("db-import.ts", [file]);

    expect(JSON.parse(stdout)).toMatchObject({ file });
    const repository = new PostgresTrackerRepository(database.pool);
    expect((await repository.listProducts()).map((product) => product.id)).toEqual(["p1"]);
    expect(await repository.listPriceHistory()).toHaveLength(1);
  });

  it("check-prices skips paused products and reports the run", async () => {
    const repository = new PostgresTrackerRepository(database.pool);
    const due = "2026-01-01T00:00:00.000Z";
    await repository.insertProduct(
      minimalProduct("paused", {
        consecutiveFailures: 3,
        lastFailureKind: "unavailable",
        nextCheckAt: due,
      }),
    );
    await repository.insertProduct(minimalProduct("later", { nextCheckAt: "2999-01-01T00:00:00.000Z" }));

    const { stdout, stderr } = await runScript("check-prices.ts");

    expect(JSON.parse(stdout)).toEqual({ checked: 0, skipped: 1, failed: [], succeeded: [] });
    expect(stderr).toBe("");
  });
});
