import { beforeEach, describe, expect, it } from "vitest";

import type { CheckFailure, NotificationEvent, PriceHistory, Product } from "@/lib/domain";
import type { TrackerRepository } from "@/lib/repository/types";

/**
 * Behaviour every TrackerRepository must share, run against each implementation so the
 * in-memory one used by unit tests can't drift from Postgres.
 */
export function describeRepositoryContract(
  name: string,
  createRepository: () => Promise<TrackerRepository>,
): void {
  describe(`${name} repository contract`, () => {
    let repository: TrackerRepository;

    beforeEach(async () => {
      repository = await createRepository();
    });

    it("round-trips a product with every field", async () => {
      const product = fullProduct();
      await repository.insertProduct(product);

      await expect(repository.getProduct(product.id)).resolves.toEqual(product);
      await expect(repository.listProducts()).resolves.toEqual([product]);
    });

    it("leaves unset optional fields out instead of returning undefined or null", async () => {
      const product = minimalProduct("p1");
      await repository.insertProduct(product);

      const saved = await repository.getProduct("p1");
      expect(saved).toEqual(product);
      expect(Object.keys(saved!).sort()).toEqual(Object.keys(product).sort());
    });

    it("returns undefined for an unknown product", async () => {
      await expect(repository.getProduct("missing")).resolves.toBeUndefined();
    });

    it("lists products oldest first and filters by site", async () => {
      await repository.insertProduct(
        minimalProduct("newer", { createdAt: "2026-04-02T00:00:00.000Z", site: "jb-hi-fi" }),
      );
      await repository.insertProduct(minimalProduct("older", { createdAt: "2026-04-01T00:00:00.000Z" }));

      expect((await repository.listProducts()).map(({ id }) => id)).toEqual(["older", "newer"]);
      expect((await repository.listProducts({ site: "jb-hi-fi" })).map(({ id }) => id)).toEqual([
        "newer",
      ]);
    });

    it("rejects a second product with the same URL", async () => {
      await repository.insertProduct(minimalProduct("p1"));

      await expect(
        repository.insertProduct({ ...minimalProduct("p2"), url: minimalProduct("p1").url }),
      ).rejects.toThrow();
      expect(await repository.listProducts()).toHaveLength(1);
    });

    it("updates a product and can clear optional fields", async () => {
      const product = fullProduct();
      await repository.insertProduct(product);

      const updated: Product = { ...minimalProduct(product.id), url: product.url, currentPrice: 12.5 };
      await repository.updateProduct(updated);

      await expect(repository.getProduct(product.id)).resolves.toEqual(updated);
      await expect(repository.updateProduct(minimalProduct("missing"))).rejects.toThrow();
    });

    it("hands out copies, so changing a result changes nothing stored", async () => {
      await repository.insertProduct(minimalProduct("p1"));
      const product = await repository.getProduct("p1");
      product!.title = "Changed";

      expect((await repository.getProduct("p1"))?.title).toBe("Product p1");
    });

    it("stores price history oldest first, optionally for some products", async () => {
      await repository.insertProduct(minimalProduct("p1"));
      await repository.insertProduct(minimalProduct("p2"));
      await repository.insertPriceHistory([
        history("h2", "p1", "2026-04-02T00:00:00.000Z", 9.99),
        history("h1", "p1", "2026-04-01T00:00:00.000Z", 10),
        history("h3", "p2", "2026-04-03T00:00:00.000Z", 1234.56),
      ]);

      expect((await repository.listPriceHistory()).map(({ id }) => id)).toEqual(["h1", "h2", "h3"]);
      await expect(repository.listPriceHistory(["p2"])).resolves.toEqual([
        history("h3", "p2", "2026-04-03T00:00:00.000Z", 1234.56),
      ]);
      await expect(repository.listPriceHistory([])).resolves.toEqual([]);
    });

    it("refuses records for a product that does not exist", async () => {
      await expect(
        repository.insertPriceHistory([history("h1", "missing", "2026-04-01T00:00:00.000Z", 1)]),
      ).rejects.toThrow();
      await expect(
        repository.insertNotifications([notification("n1", "missing", "2026-04-01T00:00:00.000Z")]),
      ).rejects.toThrow();
      await expect(repository.insertCheckFailure(failure("f1", "missing", "2026-04-01T00:00:00.000Z"))).rejects.toThrow();
    });

    it("lists notifications newest first, with an optional limit", async () => {
      await repository.insertProduct(minimalProduct("p1"));
      const older = notification("n1", "p1", "2026-04-01T00:00:00.000Z", {
        previousPrice: 20,
        targetPrice: 15,
        readAt: "2026-04-05T00:00:00.000Z",
      });
      const newer = notification("n2", "p1", "2026-04-02T00:00:00.000Z");
      await repository.insertNotifications([older, newer]);

      await expect(repository.listNotifications()).resolves.toEqual([newer, older]);
      await expect(repository.listNotifications(1)).resolves.toEqual([newer]);
      await expect(repository.getNotification("n1")).resolves.toEqual(older);
      await expect(repository.getNotification("missing")).resolves.toBeUndefined();
    });

    it("marks matching unread notifications as read and counts unread per product", async () => {
      await repository.insertProduct(minimalProduct("p1"));
      await repository.insertProduct(minimalProduct("p2"));
      await repository.insertNotifications([
        notification("a1", "p1", "2026-04-01T00:00:00.000Z"),
        notification("a2", "p1", "2026-04-03T00:00:00.000Z"),
        notification("a3", "p1", "2026-04-01T00:00:00.000Z", { readAt: "2026-04-02T00:00:00.000Z" }),
        notification("b1", "p2", "2026-04-01T00:00:00.000Z"),
      ]);
      const readAt = "2026-04-10T00:00:00.000Z";

      expect(await repository.countUnreadNotificationsByProduct()).toEqual(
        new Map([
          ["p1", 2],
          ["p2", 1],
        ]),
      );
      await expect(
        repository.markNotificationsRead({ createdBefore: "2026-04-02T00:00:00.000Z" }, readAt),
      ).resolves.toBe(2);
      await expect(repository.markNotificationsRead({ notificationId: "a3" }, readAt)).resolves.toBe(0);
      expect(await repository.countUnreadNotificationsByProduct()).toEqual(new Map([["p1", 1]]));
      await expect(repository.markNotificationsRead({ productId: "p1" }, readAt)).resolves.toBe(1);

      const readTimes = Object.fromEntries(
        (await repository.listNotifications()).map(({ id, readAt }) => [id, readAt]),
      );
      expect(readTimes).toEqual({
        a1: readAt,
        a2: readAt,
        a3: "2026-04-02T00:00:00.000Z",
        b1: readAt,
      });
    });

    it("lists a product's check failures newest first, with an optional limit", async () => {
      await repository.insertProduct(minimalProduct("p1"));
      await repository.insertProduct(minimalProduct("p2"));
      for (const entry of [
        failure("f1", "p1", "2026-04-01T00:00:00.000Z"),
        failure("f2", "p1", "2026-04-02T00:00:00.000Z", "unavailable"),
        failure("f3", "p2", "2026-04-03T00:00:00.000Z"),
      ]) {
        await repository.insertCheckFailure(entry);
      }

      expect((await repository.listCheckFailures("p1")).map(({ id }) => id)).toEqual(["f2", "f1"]);
      await expect(repository.listCheckFailures("p1", 1)).resolves.toEqual([
        failure("f2", "p1", "2026-04-02T00:00:00.000Z", "unavailable"),
      ]);
    });

    it("deletes a product together with its records", async () => {
      await repository.insertProduct(minimalProduct("p1"));
      await repository.insertProduct(minimalProduct("p2"));
      await repository.insertPriceHistory([
        history("h1", "p1", "2026-04-01T00:00:00.000Z", 1),
        history("h2", "p2", "2026-04-01T00:00:00.000Z", 1),
      ]);
      await repository.insertNotifications([notification("n1", "p1", "2026-04-01T00:00:00.000Z")]);
      await repository.insertCheckFailure(failure("f1", "p1", "2026-04-01T00:00:00.000Z"));

      await repository.deleteProduct("p1");
      await repository.deleteProduct("missing");

      expect((await repository.listProducts()).map(({ id }) => id)).toEqual(["p2"]);
      expect((await repository.listPriceHistory()).map(({ id }) => id)).toEqual(["h2"]);
      await expect(repository.listNotifications()).resolves.toEqual([]);
      await expect(repository.listCheckFailures("p1")).resolves.toEqual([]);
    });

    it("commits a transaction's writes together", async () => {
      await repository.transaction(async (transaction) => {
        await transaction.lock("test-lock");
        await transaction.insertProduct(minimalProduct("p1"));
        await transaction.insertPriceHistory([history("h1", "p1", "2026-04-01T00:00:00.000Z", 1)]);
      });

      expect(await repository.listProducts()).toHaveLength(1);
      expect(await repository.listPriceHistory()).toHaveLength(1);
    });

    it("rolls back every write when a transaction fails", async () => {
      await repository.insertProduct(minimalProduct("p1"));

      await expect(
        repository.transaction(async (transaction) => {
          await transaction.updateProduct({ ...minimalProduct("p1"), title: "Changed" });
          await transaction.insertProduct(minimalProduct("p2"));
          throw new Error("boom");
        }),
      ).rejects.toThrow("boom");

      expect((await repository.getProduct("p1"))?.title).toBe("Product p1");
      expect(await repository.listProducts()).toHaveLength(1);
    });

    it("serializes transactions that update the same product", async () => {
      await repository.insertProduct({ ...minimalProduct("p1"), consecutiveStableChecks: 0 });

      // Read-modify-write increments; any lost update would leave the count short.
      await Promise.all(
        Array.from({ length: 5 }, () =>
          repository.transaction(async (transaction) => {
            const product = await transaction.getProduct("p1", { forUpdate: true });
            await new Promise((resolve) => setTimeout(resolve, 5));
            await transaction.updateProduct({
              ...product!,
              consecutiveStableChecks: product!.consecutiveStableChecks + 1,
            });
          }),
        ),
      );

      expect((await repository.getProduct("p1"))?.consecutiveStableChecks).toBe(5);
    });
  });
}

export function minimalProduct(id: string, overrides: Partial<Product> = {}): Product {
  return {
    id,
    title: `Product ${id}`,
    url: `https://www.bunnings.com.au/product-${id}_p${id}`,
    site: "bunnings",
    currentPrice: 99,
    currency: "AUD",
    checkCadence: "new",
    consecutiveStableChecks: 2,
    lastCheckedAt: "2026-04-01T00:00:00.000Z",
    nextCheckAt: "2026-04-01T06:00:00.000Z",
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
    ...overrides,
  };
}

function fullProduct(): Product {
  return {
    ...minimalProduct("full"),
    imageUrl: "https://cdn.example.com/drill.png",
    sku: "0375784",
    productId: "0375784",
    currentPrice: 1299.95,
    targetPrice: 999.5,
    competitorCheckedAt: "2026-04-01T00:00:00.000Z",
    competitorOffers: [
      {
        checkedAt: "2026-04-01T00:00:00.000Z",
        currency: "AUD",
        price: 1249,
        retailerId: "total-tools",
        retailerLabel: "Total Tools",
        status: "found",
        title: "Drill",
        url: "https://www.totaltools.com.au/drill",
      },
      {
        checkedAt: "2026-04-01T00:00:00.000Z",
        currency: "AUD",
        error: "Fetch failed with 403 Forbidden.",
        retailerId: "sydney-tools",
        retailerLabel: "Sydney Tools",
        status: "error",
      },
    ],
    checkCadence: "watched",
    consecutiveFailures: 2,
    lastError: "Fetch failed with 503 Service Unavailable.",
    lastFailedAt: "2026-04-01T05:00:00.000Z",
    lastFailureKind: "error",
    lastChangeAt: "2026-03-30T00:00:00.000Z",
  };
}

function history(id: string, productId: string, checkedAt: string, price: number): PriceHistory {
  return { id, productId, price, currency: "AUD", checkedAt, source: "scheduled" };
}

function notification(
  id: string,
  productId: string,
  createdAt: string,
  overrides: Partial<NotificationEvent> = {},
): NotificationEvent {
  return {
    id,
    productId,
    type: "price-drop",
    price: 9.5,
    message: `Notification ${id}`,
    createdAt,
    ...overrides,
  };
}

function failure(
  id: string,
  productId: string,
  failedAt: string,
  kind: CheckFailure["kind"] = "error",
): CheckFailure {
  return { id, productId, failedAt, source: "scheduled", kind, error: `Failure ${id}` };
}
