import { Pool, type PoolConfig } from "pg";

export function createPool(config: PoolConfig): Pool {
  const pool = new Pool({ max: 10, ...config });
  // An idle client losing its connection (e.g. Postgres restarting) emits an error on the
  // pool; without a listener that would crash the process. The next query reconnects.
  pool.on("error", (error) => {
    console.error("[tracker] Idle Postgres connection failed:", error.message);
  });
  return pool;
}

export function getDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Start Postgres with `docker compose up -d db` and set " +
        "DATABASE_URL (see .env.example).",
    );
  }

  return url;
}

// Kept on globalThis so Next.js dev reloads reuse one pool instead of leaking a new one
// on every edit.
const globalForPool = globalThis as typeof globalThis & { trackerPool?: Pool };

/** The process-wide pool for DATABASE_URL. */
export function getPool(): Pool {
  globalForPool.trackerPool ??= createPool({ connectionString: getDatabaseUrl() });
  return globalForPool.trackerPool;
}

/** Closes the process-wide pool so short-lived scripts can exit. */
export async function closePool(): Promise<void> {
  const pool = globalForPool.trackerPool;
  globalForPool.trackerPool = undefined;
  await pool?.end();
}
