import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { Product } from "@/lib/domain";
import { getDefaultDataPath, JsonFileTrackerStore } from "@/lib/local-store";

describe("JsonFileTrackerStore", () => {
  it("reads a missing file as empty and creates it on the first save", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "tracker-store-"));
    const filePath = path.join(directory, "tracker.json");
    const store = new JsonFileTrackerStore(filePath);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    try {
      await expect(store.read()).resolves.toEqual({
        version: 1, products: [], priceHistory: [], notifications: [],
      });
      await expect(store.read()).resolves.toMatchObject({ products: [] });
      await expect(access(filePath)).rejects.toMatchObject({ code: "ENOENT" });
      expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(filePath));

      const product = createProduct("saved");
      await store.update((data) => { data.products.push(product); });
      await expect(new JsonFileTrackerStore(filePath).read()).resolves.toMatchObject({
        products: [product],
      });
    } finally {
      warn.mockRestore();
      await rm(directory, { force: true, recursive: true });
    }
  });

  it("preserves saved data after a failed mutation and accepts a subsequent write", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "tracker-store-"));
    const filePath = path.join(directory, "tracker.json");
    const store = new JsonFileTrackerStore(filePath);
    const existing = createProduct("existing");
    const added = createProduct("added");

    try {
      await writeFile(filePath, JSON.stringify({ products: [existing] }));
      await expect(store.update((data) => {
        data.products.length = 0;
        throw new Error("Mutation failed");
      })).rejects.toThrow("Mutation failed");
      await expect(store.read()).resolves.toEqual({
        version: 1, products: [existing], priceHistory: [], notifications: [],
      });

      await store.update((data) => { data.products.push(added); });
      await expect(store.read()).resolves.toMatchObject({ products: [existing, added] });
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  });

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

describe("tracker data path", () => {
  it("resolves default and configured paths consistently from a nested directory", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "tracker-project-"));
    const nested = path.join(root, "src", "scripts");

    try {
      await writeFile(path.join(root, "package.json"), "{}");
      vi.stubEnv("TRACKER_DATA_FILE", undefined);
      expect(getDefaultDataPath(nested)).toBe(path.join(root, "data", "tracker.local.json"));

      vi.stubEnv("TRACKER_DATA_FILE", "custom/prices.json");
      expect(getDefaultDataPath(nested)).toBe(path.join(root, "custom", "prices.json"));

      const absolute = path.join(tmpdir(), "shared-tracker.json");
      vi.stubEnv("TRACKER_DATA_FILE", absolute);
      expect(getDefaultDataPath(nested)).toBe(absolute);
    } finally {
      vi.unstubAllEnvs();
      await rm(root, { force: true, recursive: true });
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
