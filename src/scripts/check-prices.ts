import { existsSync } from "node:fs";
import path from "node:path";

import { findProjectRoot } from "@/lib/local-store";
import { getTrackerService, getTrackerStore } from "@/lib/runtime";

// Load the same env files Next.js loads for the web app, so TRACKER_DATA_FILE (and the
// rest of the config) matches. Variables already set in the environment win.
const projectRoot = findProjectRoot(process.cwd()) ?? process.cwd();
for (const file of [".env.local", ".env"]) {
  const envPath = path.join(projectRoot, file);
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}

const result = await getTrackerService().refreshDueProducts();

console.log(
  JSON.stringify(
    {
      dataFile: getTrackerStore().path,
      checked: result.checked,
      failed: result.failed,
      succeeded: result.succeeded.map((product) => ({
        id: product.id,
        title: product.title,
        currentPrice: product.currentPrice,
        nextCheckAt: product.nextCheckAt,
      })),
    },
    null,
    2,
  ),
);
