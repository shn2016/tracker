import { closePool } from "@/lib/db/pool";
import { getTrackerService } from "@/lib/runtime";
import { loadProjectEnv } from "@/scripts/load-env";

loadProjectEnv();

try {
  const result = await getTrackerService().refreshDueProducts();

  console.log(
    JSON.stringify(
      {
        checked: result.checked,
        skipped: result.skipped,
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
} finally {
  await closePool();
}
