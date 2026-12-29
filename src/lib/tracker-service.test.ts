import { describe, expect, it } from "vitest";

import {
  EMPTY_TRACKER_DATA,
  getProductCheckStatus,
  PAUSE_CHECKS_AFTER_FAILURES,
} from "@/lib/domain";
import { HttpStatusError, ProductNotFoundError, ProductUnavailableError } from "@/lib/errors";
import { MemoryTrackerRepository } from "@/lib/repository/memory";
import { PriceTrackerService } from "@/lib/tracker-service";

function bunningsHtml(price: number, itemNumber = "0375784"): string {
  return `
    <html>
      <head>
        <meta property="og:image" content="https://cdn.example.com/drill.png" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Product",
            "name": "DeWalt DCD796 Drill",
            "sku": "DCD796",
            "offers": {
              "@type": "Offer",
              "price": "${price}",
              "priceCurrency": "AUD"
            }
          }
        </script>
      </head>
      <body>
        <h1>DeWalt DCD796 Drill</h1>
        <span data-locator="product-price">$${price}</span>
        <span data-locator="product-sku">I/N: ${itemNumber}</span>
      </body>
    </html>
  `;
}

function bunningsHtmlWithoutSku({
  price,
  relatedItemNumber,
  title,
}: {
  price: number;
  relatedItemNumber: string;
  title: string;
}): string {
  return `
    <html>
      <head>
        <meta property="og:image" content="https://cdn.example.com/bbq.png" />
      </head>
      <body>
        <h1>${title}</h1>
        <span data-locator="product-price">$${price}</span>
        <aside>Related item I/N: ${relatedItemNumber}</aside>
      </body>
    </html>
  `;
}

describe("PriceTrackerService", () => {
  it("adds URL-backed products into local storage", async () => {
    const store = new MemoryTrackerRepository();
    const fetchedUrls: string[] = [];
    const service = new PriceTrackerService(store, async (url) => {
      fetchedUrls.push(url);
      return bunningsHtml(299);
    });

    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123?utm_source=test#details",
      targetPrice: 250,
    });
    const dashboard = await service.listDashboardProducts();

    expect(product.url).toBe("https://www.bunnings.com.au/dewalt-dcd796_p123");
    expect(fetchedUrls[0]).toBe("https://www.bunnings.com.au/dewalt-dcd796_p123");
    expect(product.currentPrice).toBe(299);
    expect(product.sku).toBe("0375784");
    expect(product.checkCadence).toBe("watched");
    expect(dashboard).toHaveLength(1);
    expect(dashboard[0].history).toHaveLength(1);
    await expect(service.getProductDetail(product.id)).resolves.toMatchObject({
      id: product.id,
      lowestPrice: 299,
      notificationCount: 0,
    });
  });

  it("stores best-effort competitor offers when adding Bunnings products", async () => {
    const store = new MemoryTrackerRepository();
    const checkedAt = new Date("2026-04-30T00:00:00.000Z");
    const service = new PriceTrackerService(
      store,
      async (url) => {
        if (url.includes("totaltools")) {
          return `<article><a href="/dewalt-dcd796-drill">DeWalt DCD796 Drill</a><strong>$289</strong></article>`;
        }

        if (url.includes("toolkitdepot")) {
          throw new Error("competitor unavailable");
        }

        if (url.includes("sydneytools")) {
          return `<main>No matching products</main>`;
        }

        return bunningsHtml(299);
      },
      () => checkedAt,
    );

    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
    });
    const dashboard = await service.getProductDetail(product.id);

    expect(product.competitorCheckedAt).toBe("2026-04-30T00:00:00.000Z");
    expect(product.competitorOffers).toMatchObject([
      {
        retailerId: "total-tools",
        status: "found",
        price: 289,
        url: "https://www.totaltools.com.au/dewalt-dcd796-drill",
      },
      {
        retailerId: "tool-kit-depot",
        status: "error",
      },
      {
        retailerId: "sydney-tools",
        status: "not-found",
      },
    ]);
    expect(dashboard?.competitorOffers).toHaveLength(3);
  });

  it("rejects unsupported and internal URLs before fetch", async () => {
    const store = new MemoryTrackerRepository();
    let fetchCalls = 0;
    const service = new PriceTrackerService(store, async () => {
      fetchCalls += 1;
      return bunningsHtml(299);
    });

    await expect(
      service.addProductByUrl({ url: "https://example.com/not-a-retailer" }),
    ).rejects.toThrow(/Unsupported site/);
    await expect(
      service.addProductByUrl({ url: "http://127.0.0.1:3000/dewalt-dcd796_p123" }),
    ).rejects.toThrow(/Internal product URLs/);
    await expect(
      service.addProductByUrl({ url: "https://www.bunnings.com.au/search?q=drill" }),
    ).rejects.toThrow(/direct Bunnings/);
    await expect(
      service.addProductByUrl({ url: "https://internal.bunnings.com.au/dewalt_p123" }),
    ).rejects.toThrow(/Unsupported site/);

    expect(fetchCalls).toBe(0);
  });

  it("filters dashboard products by site and identifier query", async () => {
    const store = new MemoryTrackerRepository();
    const service = new PriceTrackerService(store, async () => bunningsHtml(299));

    await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
    });

    await expect(
      service.listDashboardProducts({ site: "bunnings", query: "I/N 0375784" }),
    ).resolves.toHaveLength(1);
    await expect(
      service.listDashboardProducts({ site: "jb-hi-fi", query: "0375784" }),
    ).resolves.toHaveLength(0);
  });

  it("filters dashboard products by several retailers combined with a tag", async () => {
    const seedProduct = (id: string, site: "bunnings" | "jb-hi-fi" | "chemist-warehouse", currentPrice: number) => ({
      id,
      title: `Product ${id}`,
      url: `https://example.com/${id}`,
      site,
      currentPrice,
      currency: "AUD",
      checkCadence: "new" as const,
      consecutiveStableChecks: 0,
      createdAt: "2026-04-01T00:00:00.000Z",
      lastCheckedAt: "2026-04-02T00:00:00.000Z",
      nextCheckAt: "2026-04-03T00:00:00.000Z",
      updatedAt: "2026-04-02T00:00:00.000Z",
    });
    const seedHistory = (productId: string, prices: [number, number]) =>
      prices.map((price, index) => ({
        id: `${productId}-${index}`,
        productId,
        price,
        currency: "AUD",
        checkedAt: `2026-04-0${index + 1}T00:00:00.000Z`,
        source: index ? ("scheduled" as const) : ("initial" as const),
      }));
    const store = new MemoryTrackerRepository({
      products: [
        seedProduct("bunnings-drop", "bunnings", 90),
        seedProduct("jb-drop", "jb-hi-fi", 40),
        seedProduct("jb-rise", "jb-hi-fi", 60),
        seedProduct("cw-drop", "chemist-warehouse", 10),
      ],
      priceHistory: [
        ...seedHistory("bunnings-drop", [100, 90]),
        ...seedHistory("jb-drop", [50, 40]),
        ...seedHistory("jb-rise", [50, 60]),
        ...seedHistory("cw-drop", [20, 10]),
      ],
    });
    const service = new PriceTrackerService(store, async () => bunningsHtml(299));
    const ids = async (filter: Parameters<typeof service.listDashboardProducts>[0]) =>
      (await service.listDashboardProducts({ ...filter, sort: "price-asc" })).map(({ id }) => id);

    await expect(ids({ sites: ["bunnings", "jb-hi-fi"] })).resolves.toEqual([
      "jb-drop",
      "jb-rise",
      "bunnings-drop",
    ]);
    await expect(ids({ sites: ["bunnings", "jb-hi-fi"], tag: "price-dropped" })).resolves.toEqual([
      "jb-drop",
      "bunnings-drop",
    ]);
    await expect(ids({ tag: "price-dropped" })).resolves.toEqual([
      "cw-drop",
      "jb-drop",
      "bunnings-drop",
    ]);
    await expect(ids({ sites: [] })).resolves.toHaveLength(4);
  });

  it("sorts dashboard products by price", async () => {
    const store = new MemoryTrackerRepository();
    const service = new PriceTrackerService(store, async (url) => {
      return url.includes("high-price")
        ? bunningsHtml(299, "0375784")
        : bunningsHtml(99, "0375785");
    });

    await service.addProductByUrl({
      url: "https://www.bunnings.com.au/high-price_p0375784",
    });
    await service.addProductByUrl({
      url: "https://www.bunnings.com.au/low-price_p0375784",
    });

    const dashboard = await service.listDashboardProducts({ sort: "price-asc" });

    expect(dashboard.map((product) => product.currentPrice)).toEqual([99, 299]);
  });

  it("updates an existing product when the same retailer identifier appears on a new URL", async () => {
    const store = new MemoryTrackerRepository();
    let price = 299;
    const service = new PriceTrackerService(store, async () => bunningsHtml(price, "0375784"));

    const first = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/old-slug_p0375784",
    });
    price = 279;
    const second = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/new-slug_p0375784",
    });
    const data = store.snapshot();

    expect(second.id).toBe(first.id);
    expect(data.products).toHaveLength(1);
    expect(data.products[0]).toMatchObject({
      id: first.id,
      currentPrice: 279,
      url: "https://www.bunnings.com.au/new-slug_p0375784",
    });
    expect(data.priceHistory).toHaveLength(2);
    expect(data.priceHistory.map((entry) => entry.productId)).toEqual([first.id, first.id]);
  });

  it("does not overwrite an unrelated Bunnings product when a page contains another product's I/N", async () => {
    const store = new MemoryTrackerRepository();
    const service = new PriceTrackerService(store, async (url) => {
      if (url.includes("jumbuck")) {
        return bunningsHtmlWithoutSku({
          title: "Jumbuck 4 Burner Delta Flat BBQ",
          price: 195,
          relatedItemNumber: "0106531",
        });
      }

      return bunningsHtml(640, "0106531");
    });

    const dewalt = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-combo-kit_p0106531",
    });
    const jumbuck = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/jumbuck-4-burner-delta-flat-bbq_p0666666",
    });
    const data = store.snapshot();

    expect(jumbuck.id).not.toBe(dewalt.id);
    expect(data.products).toHaveLength(2);
    expect(data.products.find((product) => product.id === dewalt.id)).toMatchObject({
      title: "DeWalt DCD796 Drill",
      sku: "0106531",
      currentPrice: 640,
    });
    const savedJumbuck = data.products.find((product) => product.id === jumbuck.id);
    expect(savedJumbuck).toMatchObject({
      title: "Jumbuck 4 Burner Delta Flat BBQ",
      currentPrice: 195,
    });
    expect(savedJumbuck?.sku).toBeUndefined();
    expect(data.priceHistory.filter((entry) => entry.productId === dewalt.id)).toHaveLength(1);
    expect(data.priceHistory.filter((entry) => entry.productId === jumbuck.id)).toHaveLength(1);
  });

  it("records price drops and target notifications on refresh", async () => {
    const store = new MemoryTrackerRepository();
    let price = 299;
    const service = new PriceTrackerService(store, async () => bunningsHtml(price));

    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
      targetPrice: 250,
    });

    price = 239;
    const refreshed = await service.refreshProduct(product.id);
    const data = store.snapshot();

    expect(refreshed.currentPrice).toBe(239);
    expect(data.priceHistory).toHaveLength(2);
    expect(data.notifications.map((entry) => entry.type)).toEqual([
      "price-drop",
      "target-reached",
    ]);
  });

  it("updates target prices and creates target-reached notifications", async () => {
    const store = new MemoryTrackerRepository();
    const service = new PriceTrackerService(store, async () => bunningsHtml(299));

    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
    });
    const updated = await service.updateTargetPrice(product.id, 350);
    const { items: notifications } = await service.getNotificationSummary();

    expect(updated.targetPrice).toBe(350);
    expect(updated.checkCadence).toBe("watched");
    expect(notifications).toMatchObject([
      {
        productId: product.id,
        productTitle: "DeWalt DCD796 Drill",
        type: "target-reached",
        targetPrice: 350,
      },
    ]);

    const removed = await service.updateTargetPrice(product.id, undefined);
    expect(removed.targetPrice).toBeUndefined();
    expect(removed.checkCadence).toBe("new");
  });

  it("marks notifications as read", async () => {
    const store = new MemoryTrackerRepository();
    const service = new PriceTrackerService(store, async () => bunningsHtml(299));

    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
      targetPrice: 350,
    });
    const before = await service.getNotificationSummary();
    expect(before.unreadCount).toBe(1);
    const [notification] = before.items;

    await expect(service.markNotificationRead(notification.id)).resolves.toMatchObject({
      id: notification.id,
      readAt: expect.any(String),
    });
    const after = await service.getNotificationSummary();

    expect(after.unreadCount).toBe(0);
    expect(after.items).toMatchObject([
      { id: notification.id, productId: product.id, readAt: expect.any(String) },
    ]);
    await expect(service.markNotificationRead("missing")).rejects.toThrow(/not found/);
  });

  it("limits the notification list but counts every unread notification", async () => {
    const store = new MemoryTrackerRepository();
    let price = 300;
    let clock = new Date("2026-04-29T00:00:00.000Z");
    const service = new PriceTrackerService(store, async () => bunningsHtml(price), () => clock);
    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
    });

    for (let drop = 0; drop < 3; drop += 1) {
      price -= 10;
      clock = new Date(clock.getTime() + 60_000);
      await service.refreshProduct(product.id);
    }

    const summary = await service.getNotificationSummary(2);
    expect(summary.unreadCount).toBe(3);
    expect(summary.items.map((item) => item.price)).toEqual([270, 280]);
    expect(summary.items[0]).toMatchObject({
      currency: "AUD",
      productSite: "bunnings",
      productTitle: "DeWalt DCD796 Drill",
    });
  });

  it("refreshes competitor offers when refreshing product prices", async () => {
    const store = new MemoryTrackerRepository();
    let productPrice = 299;
    let competitorPrice = 289;
    const service = new PriceTrackerService(store, async (url) => {
      if (url.includes("totaltools")) {
        return `<article><a href="/dewalt-dcd796-drill">DeWalt DCD796 Drill</a><strong>$${competitorPrice}</strong></article>`;
      }

      if (url.includes("toolkitdepot") || url.includes("sydneytools") || url.includes("bing.com")) {
        return `<main>No matching products</main>`;
      }

      return bunningsHtml(productPrice);
    });

    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
    });

    competitorPrice = 249;
    productPrice = 279;
    const refreshed = await service.refreshProduct(product.id);

    expect(refreshed.currentPrice).toBe(279);
    expect(refreshed.competitorOffers?.find((offer) => offer.retailerId === "total-tools"))
      .toMatchObject({
        price: 249,
        status: "found",
      });
  });

  it("does not block adding products when competitor lookup times out", async () => {
    const store = new MemoryTrackerRepository();
    const service = new PriceTrackerService(
      store,
      async (url) => {
        if (url.includes("totaltools")) {
          return new Promise<string>(() => undefined);
        }

        if (url.includes("toolkitdepot") || url.includes("sydneytools") || url.includes("bing.com")) {
          return `<main>No matching products</main>`;
        }

        return bunningsHtml(299);
      },
      () => new Date("2026-04-30T00:00:00.000Z"),
      5,
    );

    const startedAt = Date.now();
    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
    });

    expect(Date.now() - startedAt).toBeLessThan(500);
    expect(product.currentPrice).toBe(299);
    // Only the slow retailer times out; the others' results are still kept.
    expect(product.competitorOffers).toMatchObject([
      { retailerId: "total-tools", status: "error", error: expect.stringMatching(/timed out/i) },
      { retailerId: "tool-kit-depot", status: "not-found" },
      { retailerId: "sydney-tools", status: "not-found" },
    ]);
  });

  it("does not block refreshing product prices when competitor lookup times out", async () => {
    const store = new MemoryTrackerRepository();
    let productPrice = 299;
    const service = new PriceTrackerService(
      store,
      async (url) => {
        if (url.includes("totaltools")) {
          return new Promise<string>(() => undefined);
        }

        if (url.includes("toolkitdepot") || url.includes("sydneytools") || url.includes("bing.com")) {
          return `<main>No matching products</main>`;
        }

        return bunningsHtml(productPrice);
      },
      () => new Date("2026-04-30T00:00:00.000Z"),
      5,
    );

    const product = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/dewalt-dcd796_p123",
    });
    productPrice = 279;

    const startedAt = Date.now();
    const refreshed = await service.refreshProduct(product.id);

    expect(Date.now() - startedAt).toBeLessThan(500);
    expect(refreshed.currentPrice).toBe(279);
  });

  it("isolates scheduled refresh failures and still refreshes later due products", async () => {
    const store = new MemoryTrackerRepository();
    const now = new Date("2026-04-29T00:00:00.000Z");
    let refreshing = false;
    const service = new PriceTrackerService(
      store,
      async (url) => {
        if (url.includes("bad") && refreshing) {
          throw new Error("source failed");
        }

        if (url.includes("bad")) {
          return bunningsHtml(200, "0375786");
        }

        return bunningsHtml(refreshing ? 90 : 100, "0375787");
      },
      () => now,
    );

    const bad = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/bad-product_p0375786",
    });
    const good = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/good-product_p0375787",
    });
    await store.mutate((data) => {
      for (const product of data.products) {
        product.nextCheckAt = "2026-04-28T00:00:00.000Z";
      }
    });

    refreshing = true;
    const result = await service.refreshDueProducts();
    const data = store.snapshot();

    expect(result.checked).toBe(2);
    expect(result.failed).toMatchObject([
      {
        productId: bad.id,
        title: bad.title,
        error: "source failed",
        nextCheckAt: "2026-04-29T01:00:00.000Z",
      },
    ]);
    expect(result.succeeded).toHaveLength(1);
    expect(result.succeeded[0].id).toBe(good.id);
    expect(data.products.find((product) => product.id === good.id)?.currentPrice).toBe(90);
    expect(data.products.find((product) => product.id === bad.id)?.nextCheckAt).toBe(
      "2026-04-29T01:00:00.000Z",
    );
  });

  describe("repeated check failures", () => {
    const url = "https://www.bunnings.com.au/dewalt-dcd796_p0375784";

    /** A product whose retailer page fails with `failure` while `failing` is set. */
    async function setup(failure: () => Error = () => new Error("Retailer unavailable")) {
      const store = new MemoryTrackerRepository();
      const state = { now: new Date("2026-04-29T00:00:00.000Z"), failing: false, fetches: 0 };
      const service = new PriceTrackerService(
        store,
        async (requestedUrl) => {
          if (requestedUrl !== url) return "<main>No matching products</main>";
          state.fetches += 1;
          if (state.failing) throw failure();
          return bunningsHtml(299);
        },
        () => state.now,
        undefined,
        { random: () => 0.5 },
      );
      const product = await service.addProductByUrl({ url });
      state.now = new Date(product.nextCheckAt);
      state.failing = true;
      return { product, service, state, store };
    }

    it("records each failure, backs off, and pauses after three in a row", async () => {
      const { product, service, state, store } = await setup();

      for (const [index, hours] of [1, 2, 4].entries()) {
        const failures = index + 1;
        const nextCheckAt = new Date(state.now.getTime() + hours * 3_600_000).toISOString();
        const result = await service.refreshDueProducts();

        expect(result.checked).toBe(1);
        expect(result.failed).toMatchObject([
          { productId: product.id, nextCheckAt, paused: failures === PAUSE_CHECKS_AFTER_FAILURES },
        ]);
        const [failedProduct] = store.snapshot().products;
        expect(failedProduct).toMatchObject({
          consecutiveFailures: failures,
          currentPrice: 299,
          lastCheckedAt: product.lastCheckedAt,
          lastError: "Retailer unavailable",
          lastFailedAt: state.now.toISOString(),
          lastFailureKind: "error",
        });
        expect(getProductCheckStatus(failedProduct)).toBe(
          failures < PAUSE_CHECKS_AFTER_FAILURES ? "failing" : "unreachable",
        );
        expect(store.snapshot().checkFailures).toHaveLength(failures);
        // Not due again until the backoff has passed.
        expect((await service.refreshDueProducts()).checked).toBe(0);
        state.now = new Date(nextCheckAt);
      }

      expect(store.snapshot().checkFailures[0]).toMatchObject({
        productId: product.id,
        source: "scheduled",
        kind: "error",
        error: "Retailer unavailable",
      });
    });

    it("leaves a paused product out of later due runs, even long after it was due", async () => {
      const { service, state, store } = await setup();
      for (let attempt = 0; attempt < PAUSE_CHECKS_AFTER_FAILURES; attempt += 1) {
        await service.refreshDueProducts();
        state.now = new Date(store.snapshot().products[0].nextCheckAt);
      }
      const fetchesWhenPaused = state.fetches;

      state.now = new Date(state.now.getTime() + 30 * 24 * 3_600_000);
      const result = await service.refreshDueProducts();

      expect(result).toMatchObject({ checked: 0, skipped: 1, failed: [], succeeded: [] });
      expect(state.fetches).toBe(fetchesWhenPaused);
      expect(store.snapshot().products[0].consecutiveFailures).toBe(PAUSE_CHECKS_AFTER_FAILURES);
    });

    it("resumes a paused product when a manual refresh succeeds", async () => {
      const { product, service, state, store } = await setup();
      for (let attempt = 0; attempt < PAUSE_CHECKS_AFTER_FAILURES; attempt += 1) {
        await service.refreshDueProducts();
        state.now = new Date(store.snapshot().products[0].nextCheckAt);
      }

      // A manual refresh that fails again keeps it paused and is recorded too.
      await expect(service.refreshProduct(product.id)).rejects.toThrow("Retailer unavailable");
      expect(store.snapshot().products[0].consecutiveFailures).toBe(4);
      expect(store.snapshot().checkFailures.map(({ source }) => source)).toContain("manual");

      state.failing = false;
      await expect(service.refreshProduct(product.id)).resolves.toMatchObject({ currentPrice: 299 });
      const [resumed] = store.snapshot().products;
      expect(getProductCheckStatus(resumed)).toBe("ok");
      expect(resumed).not.toHaveProperty("consecutiveFailures");
      expect(resumed).not.toHaveProperty("lastError");
      expect(resumed).not.toHaveProperty("lastFailedAt");
      expect(resumed).not.toHaveProperty("lastFailureKind");
      // The failure log is kept as a record.
      expect(store.snapshot().checkFailures).toHaveLength(4);

      state.now = new Date(resumed.nextCheckAt);
      await expect(service.refreshDueProducts()).resolves.toMatchObject({ checked: 1, skipped: 0 });
    });

    it("resets the streak when a scheduled check succeeds before the pause", async () => {
      const { service, state, store } = await setup();
      await service.refreshDueProducts();
      state.now = new Date(store.snapshot().products[0].nextCheckAt);
      state.failing = false;

      const result = await service.refreshDueProducts();

      expect(result.failed).toEqual([]);
      const data = store.snapshot();
      expect(getProductCheckStatus(data.products[0])).toBe("ok");
      expect(data.priceHistory.map(({ source }) => source)).toEqual(["initial", "scheduled"]);
      expect(data.notifications).toEqual([]);
    });

    it.each([
      ["a removed page (404)", () => new HttpStatusError(404, "Not Found"), "unavailable"],
      ["a page gone for good (410)", () => new HttpStatusError(410, "Gone"), "unavailable"],
      ["a redirect away from the product", () => new ProductUnavailableError("gone"), "unavailable"],
      ["a blocked request (403)", () => new HttpStatusError(403, "Forbidden"), "unreachable"],
      ["a timeout", () => new Error("The request timed out."), "unreachable"],
    ] as const)("pauses %s as %s", async (_label, failure, status) => {
      const { service, state, store } = await setup(failure);
      for (let attempt = 0; attempt < PAUSE_CHECKS_AFTER_FAILURES; attempt += 1) {
        await service.refreshDueProducts();
        state.now = new Date(store.snapshot().products[0].nextCheckAt);
      }

      expect(getProductCheckStatus(store.snapshot().products[0])).toBe(status);
    });

    it("shows recent failures, newest first, on the product detail", async () => {
      const { product, service, state, store } = await setup();
      for (let attempt = 0; attempt < 7; attempt += 1) {
        await service.refreshProduct(product.id).catch(() => undefined);
        state.now = new Date(state.now.getTime() + 60_000);
      }

      const detail = await service.getProductDetail(product.id);

      expect(store.snapshot().checkFailures).toHaveLength(7);
      expect(detail?.recentCheckFailures).toHaveLength(5);
      const failedAt = detail!.recentCheckFailures.map((failure) => failure.failedAt);
      expect(failedAt).toEqual([...failedAt].sort().reverse());
    });

    it("does not record a failure for a product deleted mid-check", async () => {
      const store = new MemoryTrackerRepository();
      let deleting = false;
      const service = new PriceTrackerService(store, async (requestedUrl) => {
        if (requestedUrl !== url) return "<main>No matching products</main>";
        if (deleting) {
          await service.deleteProduct(store.snapshot().products[0].id);
          throw new Error("Retailer unavailable");
        }
        return bunningsHtml(299);
      });
      const product = await service.addProductByUrl({ url });

      deleting = true;
      await expect(service.refreshProduct(product.id)).rejects.toThrow("Retailer unavailable");
      expect(store.snapshot()).toEqual(EMPTY_TRACKER_DATA);
      await expect(service.refreshProduct(product.id)).rejects.toThrow(ProductNotFoundError);
    });
  });

  it("requires opt-in to replace a different product at the same URL", async () => {
    const store = new MemoryTrackerRepository();
    const url = "https://www.bunnings.com.au/dewalt-dcd796_p0375784";
    let html = bunningsHtml(299);
    const service = new PriceTrackerService(store, async (requestedUrl) =>
      requestedUrl === url ? html : "<main>No matching products</main>",
    );
    const original = await service.addProductByUrl({ url });
    html = bunningsHtml(279);
    await service.refreshProduct(original.id);
    const before = store.snapshot();
    expect(before.notifications).toHaveLength(1);
    html = bunningsHtml(199, "0123456").replaceAll("DeWalt DCD796 Drill", "Ryobi Circular Saw");

    await expect(service.addProductByUrl({ url })).rejects.toThrow(/Tick "Replace"/);
    expect(store.snapshot()).toEqual(before);

    const replacement = await service.addProductByUrl({ url, replaceExisting: true });
    expect(replacement.id).toBe(original.id);
    expect(replacement).toMatchObject({ title: "Ryobi Circular Saw", currentPrice: 199 });
    expect(store.snapshot()).toMatchObject({
      products: [replacement],
      priceHistory: [{ productId: replacement.id, price: 199, source: "initial" }],
      notifications: [],
    });

    await service.deleteProduct(replacement.id);
    expect(store.snapshot()).toEqual(EMPTY_TRACKER_DATA);
  });

  it("treats invalid nextCheckAt values as due during scheduled refreshes", async () => {
    const store = new MemoryTrackerRepository();
    const now = new Date("2026-04-29T00:00:00.000Z");
    let refreshing = false;
    const service = new PriceTrackerService(
      store,
      async (url) => {
        if (url.includes("bad") && refreshing) {
          throw new Error("source failed");
        }

        if (url.includes("bad")) {
          return bunningsHtml(200, "0375786");
        }

        return bunningsHtml(refreshing ? 90 : 100, "0375787");
      },
      () => now,
    );

    const bad = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/bad-product_p0375786",
    });
    const good = await service.addProductByUrl({
      url: "https://www.bunnings.com.au/good-product_p0375787",
    });
    await store.mutate((data) => {
      for (const product of data.products) {
        product.nextCheckAt = "not-a-date";
      }
    });

    refreshing = true;
    const result = await service.refreshDueProducts();
    const data = store.snapshot();

    expect(result.checked).toBe(2);
    expect(result.succeeded.map((product) => product.id)).toEqual([good.id]);
    expect(result.failed).toMatchObject([
      {
        productId: bad.id,
        nextCheckAt: "2026-04-29T01:00:00.000Z",
      },
    ]);
    expect(data.products.find((product) => product.id === good.id)?.currentPrice).toBe(90);
    expect(data.products.find((product) => product.id === bad.id)?.nextCheckAt).toBe(
      "2026-04-29T01:00:00.000Z",
    );
  });

  describe("refusing to record a different product's price", () => {
    const productUrl = "https://www.bunnings.com.au/dewalt-dcd796_p123";

    it("rejects a refresh when the page now shows another product", async () => {
      const store = new MemoryTrackerRepository();
      let html = bunningsHtml(299, "0375784");
      const service = new PriceTrackerService(store, async (url) =>
        url === productUrl ? html : "<main>No matching products</main>",
      );
      const product = await service.addProductByUrl({ url: productUrl });

      // Same URL now serves a different item (different I/N, different title, cheaper).
      html = bunningsHtmlWithoutSku({
        price: 49,
        relatedItemNumber: "0999999",
        title: "Ozito 18V Cordless Glue Gun",
      }).replace("Related item I/N", "<span data-locator=\"product-sku\">I/N</span>");

      await expect(service.refreshProduct(product.id)).rejects.toThrow(
        /no longer shows "DeWalt DCD796 Drill"/,
      );
      const data = store.snapshot();
      expect(data.products[0]).toMatchObject({ currentPrice: 299, title: "DeWalt DCD796 Drill" });
      expect(data.priceHistory).toHaveLength(1);
      expect(data.notifications).toHaveLength(0);
      // A page showing another product means ours is gone, not that checking failed.
      expect(data.products[0]).toMatchObject({ consecutiveFailures: 1, lastFailureKind: "unavailable" });
      expect(data.checkFailures).toMatchObject([{ kind: "unavailable", source: "manual" }]);
    });

    it("rejects a page with an unrelated title even when no identifier is available", async () => {
      const store = new MemoryTrackerRepository();
      let html = bunningsHtml(299);
      const service = new PriceTrackerService(store, async (url) =>
        url === productUrl ? html : "<main>No matching products</main>",
      );
      const product = await service.addProductByUrl({ url: productUrl });
      await store.mutate((data) => {
        delete data.products[0].sku;
        delete data.products[0].productId;
      });

      html = `<html><body><h1>Power Tools</h1><span data-locator="product-price">$19</span></body></html>`;

      await expect(service.refreshProduct(product.id)).rejects.toThrow(/no longer shows/);
      expect(store.snapshot().products[0].currentPrice).toBe(299);
    });

    it("still accepts the same product with a lightly edited title", async () => {
      const store = new MemoryTrackerRepository();
      let html = bunningsHtml(299);
      const service = new PriceTrackerService(store, async (url) =>
        url === productUrl ? html : "<main>No matching products</main>",
      );
      const product = await service.addProductByUrl({ url: productUrl });

      html = bunningsHtml(279).replaceAll("DeWalt DCD796 Drill", "DeWalt DCD796 18V Drill Driver");

      await expect(service.refreshProduct(product.id)).resolves.toMatchObject({
        currentPrice: 279,
        title: "DeWalt DCD796 18V Drill Driver",
      });
    });

    it("defers a scheduled refresh of a replaced product like any other failure", async () => {
      const store = new MemoryTrackerRepository();
      const now = new Date("2026-04-29T00:00:00.000Z");
      let html = bunningsHtml(299);
      const service = new PriceTrackerService(
        store,
        async (url) => (url === productUrl ? html : "<main>No matching products</main>"),
        () => now,
      );
      await service.addProductByUrl({ url: productUrl });
      await store.mutate((data) => {
        data.products[0].nextCheckAt = "2026-04-28T00:00:00.000Z";
      });

      html = `<html><body><h1>Power Tools</h1><span data-locator="product-price">$19</span></body></html>`;
      const result = await service.refreshDueProducts();

      expect(result.failed).toMatchObject([
        { error: expect.stringMatching(/no longer shows/), nextCheckAt: "2026-04-29T01:00:00.000Z" },
      ]);
      expect(store.snapshot().products[0].currentPrice).toBe(299);
    });
  });

  describe("bulk notification reads", () => {
    function seededStore(): MemoryTrackerRepository {
      const notification = (id: string, productId: string, readAt?: string) => ({
        id,
        productId,
        type: "price-drop" as const,
        price: 90,
        message: "Price dropped.",
        createdAt: "2026-04-29T00:00:00.000Z",
        readAt,
      });

      return new MemoryTrackerRepository({
        version: 1,
        products: [],
        priceHistory: [],
        notifications: [
          notification("a1", "product-a"),
          notification("a2", "product-a"),
          notification("a3", "product-a", "2026-04-28T00:00:00.000Z"),
          notification("b1", "product-b"),
        ],
      });
    }

    const readAtById = async (store: MemoryTrackerRepository) =>
      Object.fromEntries(
        store.snapshot().notifications.map((entry) => [entry.id, entry.readAt]),
      );

    it("marks a single notification as read and keeps an earlier read time", async () => {
      const store = seededStore();
      const now = new Date("2026-04-30T00:00:00.000Z");
      const service = new PriceTrackerService(store, async () => "", () => now);

      await service.markNotificationRead("a1");
      await service.markNotificationRead("a3");

      expect(await readAtById(store)).toEqual({
        a1: "2026-04-30T00:00:00.000Z",
        a2: undefined,
        a3: "2026-04-28T00:00:00.000Z",
        b1: undefined,
      });
    });

    it("keeps notifications that arrived after the list was opened unread", async () => {
      const store = seededStore();
      const openedAt = "2026-04-29T00:00:00.000Z";
      const readAt = "2026-04-30T00:00:00.000Z";
      await store.mutate((data) => {
        data.notifications.find(({ id }) => id === "a2")!.createdAt =
          "2026-04-29T00:00:00.001Z";
      });
      const service = new PriceTrackerService(store, async () => "", () => new Date(readAt));

      await expect(service.markAllNotificationsRead(openedAt)).resolves.toBe(2);
      expect(await readAtById(store)).toEqual({
        a1: readAt,
        a2: undefined,
        a3: "2026-04-28T00:00:00.000Z",
        b1: readAt,
      });
    });

    it("marks every unread notification as read without touching read ones", async () => {
      const store = seededStore();
      const now = new Date("2026-04-30T00:00:00.000Z");
      const service = new PriceTrackerService(store, async () => "", () => now);

      await expect(service.markAllNotificationsRead()).resolves.toBe(3);

      expect(await readAtById(store)).toEqual({
        a1: "2026-04-30T00:00:00.000Z",
        a2: "2026-04-30T00:00:00.000Z",
        a3: "2026-04-28T00:00:00.000Z",
        b1: "2026-04-30T00:00:00.000Z",
      });
    });
  });

  describe("concurrent refreshes of the same product", () => {
    const productUrl = "https://www.bunnings.com.au/dewalt-dcd796_p123";
    const isProductPage = (url: string) => url.startsWith("https://www.bunnings.com.au/");
    const noCompetitorMatch = "<main>No matching products</main>";

    it("shares one fetch and one saved check across simultaneous requests", async () => {
      const store = new MemoryTrackerRepository();
      let productFetches = 0;
      let price = 299;
      const service = new PriceTrackerService(store, async (url) => {
        if (!isProductPage(url)) {
          return noCompetitorMatch;
        }

        productFetches += 1;
        return bunningsHtml(price);
      });
      const product = await service.addProductByUrl({ url: productUrl });
      productFetches = 0;
      price = 279;

      const tabs = await Promise.all([
        service.refreshProduct(product.id),
        service.refreshProduct(product.id),
        service.refreshProduct(product.id),
      ]);
      const data = store.snapshot();

      expect(productFetches).toBe(1);
      expect(tabs.map((entry) => entry.currentPrice)).toEqual([279, 279, 279]);
      expect(data.priceHistory.filter((entry) => entry.productId === product.id)).toHaveLength(2);
      expect(data.notifications.filter((entry) => entry.type === "price-drop")).toHaveLength(1);
    });

    it("makes only one product fetch when every request uses the same store", async () => {
      const store = new MemoryTrackerRepository();
      let productFetches = 0;
      const fetchHtml = async (url: string) => {
        if (!isProductPage(url)) {
          return noCompetitorMatch;
        }

        productFetches += 1;
        return bunningsHtml(299);
      };
      const product = await new PriceTrackerService(store, fetchHtml).addProductByUrl({
        url: productUrl,
      });
      productFetches = 0;

      await Promise.all(
        Array.from({ length: 4 }, () =>
          new PriceTrackerService(store, fetchHtml).refreshProduct(product.id),
        ),
      );
      const saved = store.snapshot().products.find((entry) => entry.id === product.id);

      expect(productFetches).toBe(1);
      // Four clicks are one observation, so they must not fast-track the stable cadence.
      expect(saved?.consecutiveStableChecks).toBe(1);
    });

    it("keeps a check saved by another process during the fetch instead of overwriting it", async () => {
      const store = new MemoryTrackerRepository();
      let clock = new Date("2026-04-29T00:00:00.000Z");
      let refreshing = false;
      const service = new PriceTrackerService(
        store,
        async (url) => {
          if (!isProductPage(url)) {
            return noCompetitorMatch;
          }

          if (refreshing) {
            // While this fetch is in flight, another process saves a newer check.
            await store.mutate((data) => {
              const other = data.products[0];
              other.currentPrice = 249;
              other.lastCheckedAt = "2026-04-29T06:00:05.000Z";
            });
            clock = new Date("2026-04-29T06:00:03.000Z");
            return bunningsHtml(299);
          }

          return bunningsHtml(299);
        },
        () => clock,
      );
      const product = await service.addProductByUrl({ url: productUrl });
      const historyBefore = store.snapshot().priceHistory.length;

      clock = new Date("2026-04-29T06:00:00.000Z");
      refreshing = true;
      const refreshed = await service.refreshProduct(product.id);
      const data = store.snapshot();

      expect(refreshed.currentPrice).toBe(249);
      expect(refreshed.lastCheckedAt).toBe("2026-04-29T06:00:05.000Z");
      expect(data.products[0].currentPrice).toBe(249);
      expect(data.priceHistory).toHaveLength(historyBefore);
    });

    it("still applies a refresh that starts after the previous check was saved", async () => {
      const store = new MemoryTrackerRepository();
      let clock = new Date("2026-04-29T00:00:00.000Z");
      let price = 299;
      const service = new PriceTrackerService(
        store,
        async (url) => (isProductPage(url) ? bunningsHtml(price) : noCompetitorMatch),
        () => clock,
      );
      const product = await service.addProductByUrl({ url: productUrl });

      clock = new Date("2026-04-29T00:00:01.000Z");
      price = 279;
      await service.refreshProduct(product.id);
      clock = new Date("2026-04-29T00:00:02.000Z");
      price = 269;
      const refreshed = await service.refreshProduct(product.id);

      expect(refreshed.currentPrice).toBe(269);
      expect(store.snapshot().priceHistory).toHaveLength(3);
    });

    it("lets a new refresh run after a shared one fails", async () => {
      const store = new MemoryTrackerRepository();
      let failing = false;
      const service = new PriceTrackerService(store, async (url) => {
        if (!isProductPage(url)) {
          return noCompetitorMatch;
        }

        if (failing) {
          throw new Error("source failed");
        }

        return bunningsHtml(279);
      });
      const product = await service.addProductByUrl({ url: productUrl });

      failing = true;
      const results = await Promise.allSettled([
        service.refreshProduct(product.id),
        service.refreshProduct(product.id),
      ]);
      expect(results.map((result) => result.status)).toEqual(["rejected", "rejected"]);

      failing = false;
      await expect(service.refreshProduct(product.id)).resolves.toMatchObject({
        currentPrice: 279,
      });
    });
  });
});
