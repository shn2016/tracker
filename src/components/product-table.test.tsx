import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProductTable } from "@/components/product-table";
import type { DashboardProduct } from "@/lib/domain";

describe("ProductTable", () => {
  it("renders a dense desktop table with detail links", () => {
    const html = renderToStaticMarkup(<ProductTable products={[createProduct()]} />);

    expect(html).toContain("<table");
    expect(html).toContain("Identifier");
    expect(html).toContain("810882");
    expect(html).toContain("JB Hi-Fi");
    expect(html).toContain("Current");
    expect(html).toContain('aria-label="Open product"');
    expect(html).toContain('aria-label="Refresh price"');
    expect(html).toContain('aria-label="Delete product"');
    expect(html).toContain('href="/products/product-1"');
    expect(html).not.toContain('aria-haspopup="menu"');
    expect(html).not.toContain('title="https://www.jbhifi.com.au/products/test"');
  });

  it.each([
    [undefined, undefined, undefined],
    [1, "error", "Check failed"],
    [3, "error", "Unable to check"],
    [3, "unavailable", "No longer available"],
  ] as const)(
    "shows the check status for %s failures of kind %s",
    (consecutiveFailures, lastFailureKind, label) => {
      const product = { ...createProduct(), consecutiveFailures, lastFailureKind };
      const html = renderToStaticMarkup(<ProductTable products={[product]} />);

      if (label) {
        expect(html).toContain(label);
      } else {
        expect(html).not.toContain("data-check-status");
      }
    },
  );

  it("uses retailer-specific identifier labels when provided", () => {
    const html = renderToStaticMarkup(
      <ProductTable identifierLabel="SKU" products={[createProduct()]} />,
    );

    expect(html).toContain("SKU");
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
