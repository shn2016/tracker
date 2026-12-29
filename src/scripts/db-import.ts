import { readFile } from "node:fs/promises";
import path from "node:path";

import { importTrackerData, parseTrackerSnapshot } from "@/lib/db/import-snapshot";
import { runMigrations } from "@/lib/db/migrate";
import { closePool, getPool } from "@/lib/db/pool";
import { PostgresTrackerRepository } from "@/lib/repository/postgres";
import { findProjectRoot, loadProjectEnv } from "@/scripts/load-env";

// Usage: npm run db:import [-- path/to/tracker.json]
// Defaults to data/tracker.local.json, the file the tracker used before Postgres.
loadProjectEnv();

const projectRoot = findProjectRoot(process.cwd()) ?? process.cwd();
const filePath = path.resolve(
  process.argv[2] ?? path.join(projectRoot, "data", "tracker.local.json"),
);

try {
  const data = parseTrackerSnapshot(JSON.parse(await readFile(filePath, "utf8")));
  const pool = getPool();
  await runMigrations(pool);
  const result = await importTrackerData(new PostgresTrackerRepository(pool), data);
  console.log(JSON.stringify({ file: filePath, imported: result }, null, 2));
} finally {
  await closePool();
}
