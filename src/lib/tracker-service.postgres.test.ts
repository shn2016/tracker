import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PAUSE_CHECKS_AFTER_FAILURES } from "@/lib/domain";
import { PostgresTrackerRepository } from "@/lib/repository/postgres";
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from "@/lib/testing/postgres";
import { PriceTrackerService } from "@/lib/tracker-service";

const productUrl = "https://www.bunnings.com.au/dewalt-dcd796_p0375784";

function bunningsHtml(price: number): string {
  return `
    <html><body>
      <h1>DeWalt DCD796 Drill</h1>
      <span data-locator="product-price">$${price}</span>
      <span data-locator="product-sku">I/N: 0375784</span>
    </body></html>
  `;
}

/** The service against a real database: the flows that rely on transactions and locks. */
describe.skipIf(!TEST_DATABASE_URL)("PriceTrackerService on Postgres", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase(TEST_DATABASE_URL!);
  });

  beforeEach(async () => {
    await database.reset();
  });

  afterAll(async () => {
    await database?.destroy();
  });

  function createService(fetchHtml: (url: string) => Promise<string>, now = () => new Date()) {
    // A new repository per service, like separate processes sharing one database.
    return new PriceTrackerService(new PostgresTrackerRepository(database.pool), fetchHtml, now);
  }

  const noCompetitors = "<main>No matching products</main>";

  it("adds, refreshes, notifies, and deletes a product", async () => {
    let price = 299;
    const service = createService(async (url) => (url === productUrl ? bunningsHtml(price) : noCompetitors));

    const product = await service.addProductByUrl({ url: productUrl, targetPrice: 250 });
    price = 239;
    await service.refreshProduct(product.id);

    const [dashboard] = await service.listDashboardProducts();
    expect(dashboard).toMatchObject({
      id: product.id,
      currentPrice: 239,
      lowestPrice: 239,
      notificationCount: 2,
    });
    expect(dashboard.history.map(({ price: entry }) => entry)).toEqual([299, 239]);

    const summary = await service.getNotificationSummary();
    expect(summary.unreadCount).toBe(2);
    await expect(service.markAllNotificationsRead()).resolves.toBe(2);
    await expect(service.getNotificationSummary()).resolves.toMatchObject({ unreadCount: 0 });

    await service.deleteProduct(product.id);
    await expect(service.listDashboardProducts()).resolves.toEqual([]);
    await expect(service.getNotificationSummary()).resolves.toEqual({ items: [], unreadCount: 0 });
  });

  it("keeps one product when two processes add the same URL at once", async () => {
    const fetchHtml = async (url: string) => (url === productUrl ? bunningsHtml(299) : noCompetitors);

    const [first, second] = await Promise.all([
      createService(fetchHtml).addProductByUrl({ url: productUrl }),
      createService(fetchHtml).addProductByUrl({ url: productUrl }),
    ]);

    expect(second.id).toBe(first.id);
    await expect(createService(fetchHtml).listDashboardProducts()).resolves.toHaveLength(1);
  });

  it("pauses a product after repeated failures and records each one", async () => {
    let failing = false;
    let now = new Date("2026-04-29T00:00:00.000Z");
    const service = createService(
      async (url) => {
        if (url !== productUrl) return noCompetitors;
        if (failing) throw new Error("Fetch failed with 503 Service Unavailable.");
        return bunningsHtml(299);
      },
      () => now,
    );
    const product = await service.addProductByUrl({ url: productUrl });

    failing = true;
    for (let attempt = 0; attempt < PAUSE_CHECKS_AFTER_FAILURES; attempt += 1) {
      now = new Date(now.getTime() + 25 * 3_600_000);
      await service.refreshDueProducts();
    }
    now = new Date(now.getTime() + 30 * 24 * 3_600_000);

    await expect(service.refreshDueProducts()).resolves.toMatchObject({ checked: 0, skipped: 1 });
    const detail = await service.getProductDetail(product.id);
    expect(detail).toMatchObject({
      consecutiveFailures: PAUSE_CHECKS_AFTER_FAILURES,
      lastFailureKind: "error",
    });
    expect(detail?.recentCheckFailures).toHaveLength(PAUSE_CHECKS_AFTER_FAILURES);
  });
});
