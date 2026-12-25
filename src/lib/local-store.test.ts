import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { Product } from "@/lib/domain";
import { JsonFileTrackerStore } from "@/lib/local-store";

describe("JsonFileTrackerStore", () => {
  it("serializes concurrent writes across store instances without losing updates", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "tracker-store-"));
    const filePath = path.join(directory, "tracker.json");

    try {
      const firstStore = new JsonFileTrackerStore(filePath);
      const secondStore = new JsonFileTrackerStore(filePath);

      await Promise.all([
        firstStore.update(async (data) => {
          await sleep(40);
          data.products.push(createProduct("first"));
        }),
        secondStore.update(async (data) => {
          data.products.push(createProduct("second"));
        }),
      ]);

      const data = await firstStore.read();
      expect(data.products.map((product) => product.id).sort()).toEqual([
        "first",
        "second",
      ]);
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  });
});

function createProduct(id: string): Product {
  const now = "2026-04-29T00:00:00.000Z";

  return {
    id,
    title: `Product ${id}`,
    url: `https://www.bunnings.com.au/product-${id}_p123${id.length}`,
    site: "bunnings",
    sku: id,
    productId: id,
    currentPrice: 10,
    currency: "AUD",
    checkCadence: "new",
    consecutiveStableChecks: 0,
    createdAt: now,
    lastCheckedAt: now,
    nextCheckAt: now,
    updatedAt: now,
  };
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
