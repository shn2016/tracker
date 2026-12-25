import { getTrackerService } from "@/lib/runtime";

const result = await getTrackerService().refreshDueProducts();

console.log(
  JSON.stringify(
    {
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
