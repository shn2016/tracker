import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { importTrackerData, parseTrackerSnapshot } from "@/lib/db/import-snapshot";
import { minimalProduct } from "@/lib/repository/contract";
import { MemoryTrackerRepository } from "@/lib/repository/memory";

const legacySnapshot = {
  version: 1,
  products: [minimalProduct("p1"), minimalProduct("p2")],
  priceHistory: [
    { id: "h1", productId: "p1", price: 99, currency: "AUD", checkedAt: "2026-04-01T00:00:00.000Z", source: "initial" },
    { id: "h2", productId: "p2", price: 99, currency: "AUD", checkedAt: "2026-04-01T00:00:00.000Z", source: "initial" },
    { id: "orphan", productId: "gone", price: 1, currency: "AUD", checkedAt: "2026-04-01T00:00:00.000Z", source: "manual" },
  ],
  notifications: [
    {
      id: "n1",
      productId: "p1",
      type: "price-drop",
      price: 89,
      previousPrice: 99,
      message: "Dropped.",
      createdAt: "2026-04-02T00:00:00.000Z",
      readAt: "2026-04-03T00:00:00.000Z",
    },
  ],
};

describe("parseTrackerSnapshot", () => {
  it("accepts the legacy JSON file format, which has no check failures", () => {
    expect(parseTrackerSnapshot(legacySnapshot)).toMatchObject({
      version: 1,
      products: [{ id: "p1" }, { id: "p2" }],
      checkFailures: [],
    });
  });

  it("names the invalid field", () => {
    const broken = structuredClone(legacySnapshot);
    (broken.products[0] as { currentPrice: unknown }).currentPrice = "cheap";

    expect(() => parseTrackerSnapshot(broken)).toThrow(/products\[0\]\.currentPrice|currentPrice/);
    expect(() => parseTrackerSnapshot("nope")).toThrow(/Invalid tracker data file/);
  });

  const referenceFile = fileURLToPath(new URL("../../../data/tracker.local.json", import.meta.url));
  it.skipIf(!existsSync(referenceFile))("accepts the reference data file", async () => {
    const data = parseTrackerSnapshot(JSON.parse(await readFile(referenceFile, "utf8")));

    expect(data.products.length).toBeGreaterThan(0);
  });
});

describe("importTrackerData", () => {
  it("imports everything and skips records whose product is missing", async () => {
    const repository = new MemoryTrackerRepository();

    const result = await importTrackerData(repository, parseTrackerSnapshot(legacySnapshot));

    expect(result).toEqual({
      products: 2,
      priceHistory: 2,
      notifications: 1,
      checkFailures: 0,
      skippedProducts: 0,
      skippedOrphans: 1,
    });
    expect(repository.snapshot()).toMatchObject({
      products: [{ id: "p1" }, { id: "p2" }],
      priceHistory: [{ id: "h1" }, { id: "h2" }],
      notifications: [{ id: "n1", readAt: "2026-04-03T00:00:00.000Z" }],
    });
  });

  it("can be re-run without duplicating or overwriting anything", async () => {
    const repository = new MemoryTrackerRepository();
    await importTrackerData(repository, parseTrackerSnapshot(legacySnapshot));
    await repository.mutate((data) => {
      data.products[0].title = "Edited after import";
    });

    const result = await importTrackerData(repository, parseTrackerSnapshot(legacySnapshot));

    expect(result).toMatchObject({ products: 0, priceHistory: 0, notifications: 0, skippedProducts: 2 });
    const data = repository.snapshot();
    expect(data.products[0].title).toBe("Edited after import");
    expect(data.priceHistory).toHaveLength(2);
  });

  it("imports nothing when any record is rejected", async () => {
    const repository = new MemoryTrackerRepository();
    const snapshot = parseTrackerSnapshot(legacySnapshot);
    snapshot.products[1] = { ...snapshot.products[1], url: snapshot.products[0].url };

    await expect(importTrackerData(repository, snapshot)).rejects.toThrow();
    expect(repository.snapshot().products).toEqual([]);
  });
});
