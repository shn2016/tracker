import { describe, expect, it } from "vitest";

import {
  DEFAULT_PRODUCT_SORT,
  compareDashboardProducts,
  parseProductSort,
} from "@/lib/product-sort";
import type { DashboardProduct } from "@/lib/domain";

describe("parseProductSort", () => {
  it("accepts known sort values and falls back to the default", () => {
    expect(parseProductSort("price-asc")).toBe("price-asc");
    expect(parseProductSort("not-real")).toBe(DEFAULT_PRODUCT_SORT);
    expect(parseProductSort(undefined)).toBe(DEFAULT_PRODUCT_SORT);
  });
});

describe("compareDashboardProducts", () => {
  it("sorts by last checked, creation date, and price", () => {
    const products = [
      createProduct({
        id: "middle",
        createdAt: "2026-04-29T08:00:00.000Z",
        currentPrice: 20,
        lastCheckedAt: "2026-04-29T10:00:00.000Z",
      }),
      createProduct({
        id: "latest",
        createdAt: "2026-04-29T07:00:00.000Z",
        currentPrice: 30,
        lastCheckedAt: "2026-04-29T12:00:00.000Z",
      }),
      createProduct({
        id: "cheapest",
        createdAt: "2026-04-29T09:00:00.000Z",
        currentPrice: 10,
        lastCheckedAt: "2026-04-29T09:00:00.000Z",
      }),
    ];

    expect(sortIds(products, "checked-desc"))
      .toEqual(["latest", "middle", "cheapest"]);
    expect(sortIds(products, "created-desc"))
      .toEqual(["cheapest", "middle", "latest"]);
    expect(sortIds(products, "price-asc"))
      .toEqual(["cheapest", "middle", "latest"]);
    expect(sortIds(products, "price-desc"))
      .toEqual(["latest", "middle", "cheapest"]);
  });
});

function sortIds(
  products: DashboardProduct[],
  sort: Parameters<typeof compareDashboardProducts>[0],
): string[] {
  return [...products].sort(compareDashboardProducts(sort)).map((product) => product.id);
}

function createProduct({
  createdAt,
  currentPrice,
  id,
  lastCheckedAt,
}: {
  createdAt: string;
  currentPrice: number;
  id: string;
  lastCheckedAt: string;
}): DashboardProduct {
  return {
    id,
    title: `Product ${id}`,
    url: `https://www.jbhifi.com.au/products/${id}`,
    site: "jb-hi-fi",
    sku: id,
    productId: id,
    currentPrice,
    currency: "AUD",
    checkCadence: "new",
    consecutiveStableChecks: 0,
    createdAt,
    lastCheckedAt,
    nextCheckAt: "2026-04-29T18:00:00.000Z",
    updatedAt: lastCheckedAt,
    history: [],
    lowestPrice: currentPrice,
    notificationCount: 0,
  };
}
