import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  PriceSparkline,
  ProductCard,
  formatProductDateTime,
  formatProductDisplayTime,
} from "@/components/product-card";
import type { DashboardProduct } from "@/lib/domain";

describe("ProductCard", () => {
  it("uses unified SKU language and exposes three icon actions", () => {
    const html = renderToStaticMarkup(<ProductCard product={createProduct()} />);

    expect(html).toContain('aria-label="Open product"');
    expect(html).toContain('aria-label="Refresh price"');
    expect(html).toContain('aria-label="Delete product"');
    expect(html).not.toContain('aria-haspopup="menu"');
    expect(html).toContain('href="/products/product-1"');
    expect(html).toContain("hover:ring-neutral-300");
    expect(html).toContain("hover:bg-surface-muted");
    expect(html).toContain("810882");
    expect(html).not.toContain(">SKU 810882</span>");
    expect(html).not.toContain("Target");
    expect(html).not.toContain("Next check");
    expect(html).not.toContain("Recent price history");
    expect(html).not.toContain("bg-accent-soft/70");
    expect(html).not.toContain("Product ID");
    expect(html).not.toContain("I/N");
  });

  it("links to the product page", () => {
    const html = renderToStaticMarkup(<ProductCard product={createProduct()} />);

    expect(html).toContain('href="/products/product-1"');
  });

  it("flags a product whose checks are paused", () => {
    const html = renderToStaticMarkup(
      <ProductCard
        product={{ ...createProduct(), consecutiveFailures: 3, lastFailureKind: "unavailable" }}
      />,
    );

    expect(html).toContain("No longer available");
  });

  it("explains when there is not enough history for a useful trend", () => {
    const html = renderToStaticMarkup(
      <PriceSparkline currency="AUD" history={createProduct().history} />,
    );

    expect(html).toContain("Need at least 3 checks");
    expect(html).toContain("Stable at $399.00");
    expect(html).toContain("Visual scale");
    expect(html).toContain("First check");
    expect(html).toContain("Latest");
    expect(html).not.toContain("Range $399.00 to $399.00");
  });

  it("uses a compact 24-hour check date", () => {
    expect(formatProductDateTime("2026-04-29T08:05:00.000Z")).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:05$/,
    );
  });

  it("uses relative local time for visible timestamps", () => {
    expect(
      formatProductDisplayTime(
        "2026-04-29T08:05:00.000Z",
        new Date("2026-04-29T09:05:00.000Z"),
      ),
    ).toBe("1h ago");
  });
});

function createProduct(): DashboardProduct {
  const checkedAt = "2026-04-29T08:00:00.000Z";

  return {
    id: "product-1",
    title: "Test Product",
    url: "https://www.jbhifi.com.au/products/test",
    site: "jb-hi-fi",
    sku: "810882",
    productId: "810882",
    currentPrice: 399,
    currency: "AUD",
    checkCadence: "new",
    consecutiveStableChecks: 0,
    lastCheckedAt: checkedAt,
    nextCheckAt: "2026-04-29T14:00:00.000Z",
    createdAt: checkedAt,
    updatedAt: checkedAt,
    history: [
      {
        id: "history-1",
        productId: "product-1",
        price: 399,
        currency: "AUD",
        checkedAt,
        source: "initial",
      },
    ],
    lowestPrice: 399,
    notificationCount: 0,
  };
}
