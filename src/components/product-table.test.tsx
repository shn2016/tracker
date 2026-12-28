import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProductTable } from "@/components/product-table";
import type { DashboardProduct } from "@/lib/domain";

describe("ProductTable", () => {
  it("renders a dense desktop table with contextual detail links", () => {
    const html = renderToStaticMarkup(
      <ProductTable products={[createProduct()]} returnHref="/?site=jb-hi-fi" />,
    );

    expect(html).toContain("<table");
    expect(html).toContain("Identifier");
    expect(html).toContain("810882");
    expect(html).toContain("JB Hi-Fi");
    expect(html).toContain("Current");
    expect(html).toContain('aria-label="Open product"');
    expect(html).toContain('aria-label="Refresh price"');
    expect(html).toContain('aria-label="Delete product"');
    expect(html).toContain("%2F%3Fsite%3Djb-hi-fi");
    expect(html).not.toContain('aria-haspopup="menu"');
    expect(html).not.toContain('title="https://www.jbhifi.com.au/products/test"');
  });

  it.each([[undefined, false], [4, false], [5, true]] as const)(
    "renders the unavailable badge for failure count %s when expected",
    (consecutiveFailures, unavailable) => {
      const product = { ...createProduct(), consecutiveFailures };
      const html = renderToStaticMarkup(<ProductTable products={[product]} />);

      expect(html.includes("Unavailable")).toBe(unavailable);
    },
  );

  it("uses retailer-specific identifier labels when provided", () => {
    const html = renderToStaticMarkup(
      <ProductTable
        identifierLabel="SKU"
        products={[createProduct()]}
        returnHref="/?site=jb-hi-fi"
      />,
    );

    expect(html).toContain("SKU");
  });

  it("does not add an empty return context", () => {
    const html = renderToStaticMarkup(<ProductTable products={[createProduct()]} />);

    expect(html).toContain('href="/products/product-1"');
    expect(html).not.toContain("from=%2F");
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
