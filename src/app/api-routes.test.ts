import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Product } from "@/lib/domain";

const service = {
  addProductByUrl: vi.fn(),
  listDashboardProducts: vi.fn(),
  refreshDueProducts: vi.fn(),
  refreshProduct: vi.fn(),
};

vi.mock("@/lib/runtime", () => ({
  getTrackerService: () => service,
}));

describe("API routes", () => {
  const originalToken = process.env.TRACKER_API_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.TRACKER_API_TOKEN;
  });

  afterEach(() => {
    if (originalToken === undefined) {
      delete process.env.TRACKER_API_TOKEN;
    } else {
      process.env.TRACKER_API_TOKEN = originalToken;
    }
  });

  it("GET /api/products returns filtered dashboard products", async () => {
    const { GET } = await import("@/app/api/products/route");
    service.listDashboardProducts.mockResolvedValueOnce([createProduct("product-1")]);

    const response = await GET(
      new Request("http://localhost/api/products?site=jb-hi-fi&q=tv&sort=price-asc"),
    );

    await expect(response.json()).resolves.toEqual({
      products: [createProduct("product-1")],
    });
    expect(service.listDashboardProducts).toHaveBeenCalledWith({
      site: "jb-hi-fi",
      query: "tv",
      sort: "price-asc",
    });
  });

  it("POST /api/products adds by URL when local API token is not configured", async () => {
    const { POST } = await import("@/app/api/products/route");
    service.addProductByUrl.mockResolvedValueOnce(createProduct("product-1"));

    const response = await POST(
      new Request("http://localhost/api/products", {
        body: JSON.stringify({
          url: "https://www.jbhifi.com.au/products/test",
        }),
        method: "POST",
      }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      product: createProduct("product-1"),
    });
    expect(service.addProductByUrl).toHaveBeenCalledWith({
      replaceExisting: false,
      targetPrice: undefined,
      url: "https://www.jbhifi.com.au/products/test",
    });
  });

  it.each([
    ["a retailer identifier", { site: "jb-hi-fi", identifier: "810882" }],
    ["an empty URL", { url: "  " }],
    ["a non-string URL", { url: 42 }],
  ])("POST /api/products rejects %s: only URLs can be tracked", async (_label, body) => {
    const { POST } = await import("@/app/api/products/route");

    const response = await POST(
      new Request("http://localhost/api/products", { body: JSON.stringify(body), method: "POST" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Provide the product URL to track." });
    expect(service.addProductByUrl).not.toHaveBeenCalled();
  });

  it("POST /api/products forwards an explicit replacement and target price", async () => {
    const { POST } = await import("@/app/api/products/route");
    const url = "https://www.jbhifi.com.au/products/test";
    service.addProductByUrl.mockResolvedValueOnce(createProduct("product-1"));

    const response = await POST(new Request("http://localhost/api/products", {
      method: "POST",
      body: JSON.stringify({ url, replaceExisting: true, targetPrice: 350 }),
    }));

    expect(response.status).toBe(201);
    expect(service.addProductByUrl).toHaveBeenCalledExactlyOnceWith({
      url, replaceExisting: true, targetPrice: 350,
    });
  });

  it("rejects mutation routes when TRACKER_API_TOKEN is configured and missing", async () => {
    process.env.TRACKER_API_TOKEN = "secret-token";
    const { POST } = await import("@/app/api/products/route");

    const response = await POST(
      new Request("http://localhost/api/products", {
        body: JSON.stringify({
          url: "https://www.jbhifi.com.au/products/test",
        }),
        method: "POST",
      }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Missing API token.",
    });
    expect(service.addProductByUrl).not.toHaveBeenCalled();
  });

  it("POST /api/products/[id]/refresh refreshes a product with a valid token", async () => {
    process.env.TRACKER_API_TOKEN = "secret-token";
    const { POST } = await import("@/app/api/products/[id]/refresh/route");
    service.refreshProduct.mockResolvedValueOnce(createProduct("product-1"));

    const response = await POST(
      new Request("http://localhost/api/products/product-1/refresh", {
        headers: {
          authorization: "Bearer secret-token",
        },
        method: "POST",
      }),
      {
        params: Promise.resolve({ id: "product-1" }),
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      product: createProduct("product-1"),
    });
    expect(service.refreshProduct).toHaveBeenCalledWith("product-1", "manual");
  });

  it("POST /api/check-prices returns checked, succeeded, failed, and skipped counts", async () => {
    const { POST } = await import("@/app/api/check-prices/route");
    const product = createProduct("product-1");
    service.refreshDueProducts.mockResolvedValueOnce({
      checked: 2,
      failed: [
        {
          error: "Fetch failed",
          paused: true,
          productId: "product-2",
          title: "Broken product",
          url: "https://www.jbhifi.com.au/products/broken",
        },
      ],
      skipped: 1,
      succeeded: [product],
    });

    const response = await POST(
      new Request("http://localhost/api/check-prices", { method: "POST" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      checked: 2,
      failed: [
        {
          error: "Fetch failed",
          paused: true,
          productId: "product-2",
          title: "Broken product",
          url: "https://www.jbhifi.com.au/products/broken",
        },
      ],
      skipped: 1,
      succeeded: [product],
    });
  });
});

function createProduct(id: string): Product {
  const now = "2026-04-29T00:00:00.000Z";

  return {
    id,
    title: `Product ${id}`,
    url: `https://www.jbhifi.com.au/products/${id}`,
    site: "jb-hi-fi",
    sku: id,
    productId: id,
    currentPrice: 399,
    currency: "AUD",
    checkCadence: "new",
    consecutiveStableChecks: 0,
    createdAt: now,
    lastCheckedAt: now,
    nextCheckAt: "2026-04-29T06:00:00.000Z",
    updatedAt: now,
  };
}
