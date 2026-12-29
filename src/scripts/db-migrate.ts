import { runMigrations } from "@/lib/db/migrate";
import { closePool, getPool } from "@/lib/db/pool";
import { loadProjectEnv } from "@/scripts/load-env";

loadProjectEnv();

try {
  const applied = await runMigrations(getPool());
  console.log(
    applied.length
      ? `Applied ${applied.length} migration(s): ${applied.join(", ")}`
      : "Database schema is up to date.",
  );
} finally {
  await closePool();
}
