import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ProductDetail } from "@/components/product-detail";
import type { DashboardProduct } from "@/lib/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => undefined,
  }),
}));

describe("ProductDetail", () => {
  it("shows product information, expanded actions, and price trend", () => {
    const html = renderToStaticMarkup(
      <ProductDetail backHref="/jb-hi-fi?q=tv" product={createProduct()} />,
    );

    expect(html).toContain("Back");
    expect(html).toContain('href="/jb-hi-fi?q=tv"');
    expect(html).toContain("Test Product");
    expect(html).toContain("SKU 810882");
    expect(html).toContain("Open product");
    expect(html).toContain("Refresh price");
    expect(html).toContain("Delete product");
    expect(html).toContain("Target price");
    expect(html).toContain("Set target");
    expect(html).toContain("Price trend");
    expect(html).toContain("Need at least 3 checks");
    expect(html).toContain("Competitor prices");
    expect(html).toContain("Refresh competitor prices");
    expect(html).toContain("The Good Guys");
    expect(html).toContain("$399.00");
  });

  it("uses retailer-specific labels for identifiers", () => {
    const product = createProduct();
    product.site = "bunnings";
    product.sku = "0106531";
    product.productId = "0106531";

    const html = renderToStaticMarkup(<ProductDetail product={product} />);

    expect(html).toContain("I/N 0106531");
    expect(html).not.toContain("SKU 0106531");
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
