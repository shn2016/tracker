import { describe, expect, it } from "vitest";

import type { DashboardProduct, PriceHistory } from "@/lib/domain";
import { parseProductTag, productMatchesTag } from "@/lib/product-tags";

describe("parseProductTag", () => {
  it("accepts kebab-case tag names only", () => {
    expect(parseProductTag("price-dropped")).toBe("price-dropped");
    expect(parseProductTag("new-lows")).toBe("new-lows");
    expect(parseProductTag("paused-products")).toBe("paused-products");
    expect(parseProductTag("at-target")).toBe("at-target");
    expect(parseProductTag("Price dropped")).toBeUndefined();
    expect(parseProductTag(undefined)).toBeUndefined();
  });
});

describe("productMatchesTag", () => {
  it("matches price dropped when the latest check is below the one before it", () => {
    expect(productMatchesTag(product([100, 90]), "price-dropped")).toBe(true);
    expect(productMatchesTag(product([90, 100]), "price-dropped")).toBe(false);
    expect(productMatchesTag(product([90, 90]), "price-dropped")).toBe(false);
    expect(productMatchesTag(product([90]), "price-dropped")).toBe(false);
    // Only the last two checks count.
    expect(productMatchesTag(product([100, 80, 80]), "price-dropped")).toBe(false);
  });

  it("matches new lows when the price dropped to the lowest price", () => {
    expect(productMatchesTag(product([80, 100, 90]), "new-lows")).toBe(false);
    expect(productMatchesTag(product([120, 100, 70]), "new-lows")).toBe(true);
    expect(productMatchesTag(product([70, 70]), "new-lows")).toBe(false);
  });

  it("matches paused products that are no longer available or unable to check", () => {
    expect(
      productMatchesTag(
        product([100], { consecutiveFailures: 3, lastFailureKind: "unavailable" }),
        "paused-products",
      ),
    ).toBe(true);
    expect(
      productMatchesTag(
        product([100], { consecutiveFailures: 3, lastFailureKind: "error" }),
        "paused-products",
      ),
    ).toBe(true);
    expect(
      productMatchesTag(
        product([100], { consecutiveFailures: 1, lastFailureKind: "error" }),
        "paused-products",
      ),
    ).toBe(false);
  });

  it("matches at target when the price is at or below the target", () => {
    expect(productMatchesTag(product([100], { targetPrice: 100 }), "at-target")).toBe(true);
    expect(productMatchesTag(product([90], { targetPrice: 100 }), "at-target")).toBe(true);
    expect(productMatchesTag(product([110], { targetPrice: 100 }), "at-target")).toBe(false);
    expect(productMatchesTag(product([110]), "at-target")).toBe(false);
  });

  it("matches everything without a tag", () => {
    expect(productMatchesTag(product([100]), undefined)).toBe(true);
  });
});

function product(prices: number[], overrides: Partial<DashboardProduct> = {}): DashboardProduct {
  const history: PriceHistory[] = prices.map((price, index) => ({
    id: `h${index}`,
    productId: "p1",
    price,
    currency: "AUD",
    checkedAt: `2026-04-0${index + 1}T00:00:00.000Z`,
    source: index ? "scheduled" : "initial",
  }));
  const currentPrice = prices.at(-1) ?? 0;

  return {
    id: "p1",
    title: "Product",
    url: "https://www.bunnings.com.au/product_p1",
    site: "bunnings",
    currentPrice,
    currency: "AUD",
    checkCadence: "new",
    consecutiveStableChecks: 0,
    createdAt: "2026-04-01T00:00:00.000Z",
    lastCheckedAt: "2026-04-01T00:00:00.000Z",
    nextCheckAt: "2026-04-02T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
    history,
    lowestPrice: Math.min(...prices),
    notificationCount: 0,
    ...overrides,
  };
}
