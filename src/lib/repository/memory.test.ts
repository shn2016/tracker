import { describe, expect, it } from "vitest";

import { describeRepositoryContract, minimalProduct } from "@/lib/repository/contract";
import { MemoryTrackerRepository } from "@/lib/repository/memory";

describeRepositoryContract("memory", async () => new MemoryTrackerRepository());

describe("MemoryTrackerRepository", () => {
  it("starts from a seed and snapshots copies", async () => {
    const repository = new MemoryTrackerRepository({ products: [minimalProduct("p1")] });
    const snapshot = repository.snapshot();
    snapshot.products[0].title = "Changed";

    expect(repository.snapshot()).toMatchObject({
      version: 1,
      products: [{ id: "p1", title: "Product p1" }],
      priceHistory: [],
      notifications: [],
      checkFailures: [],
    });
  });

  it("edits stored data directly for test setup", async () => {
    const repository = new MemoryTrackerRepository({ products: [minimalProduct("p1")] });

    await repository.mutate((data) => {
      data.products[0].title = "Edited";
    });

    expect((await repository.getProduct("p1"))?.title).toBe("Edited");
  });
});
