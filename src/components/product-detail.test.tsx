import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ProductDetail } from "@/components/product-detail";
import type { ProductDetailData } from "@/lib/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => undefined,
  }),
}));

describe("ProductDetail", () => {
  it("shows product information, expanded actions, and price trend", () => {
    const html = renderToStaticMarkup(<ProductDetail product={createProduct()} />);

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

  it("links breadcrumbs to home and the retailer, ending at the product", () => {
    const html = renderToStaticMarkup(<ProductDetail product={createProduct()} />);
    const breadcrumb = html.match(/<nav aria-label="Breadcrumb">.*?<\/nav>/)?.[0] ?? "";

    expect(breadcrumb).toMatch(/href="\/"[^>]*>.*Home/);
    expect(breadcrumb).toMatch(/href="\/\?site=jb-hi-fi"[^>]*>JB Hi-Fi/);
    expect(breadcrumb).toContain('aria-current="page"');
    expect(breadcrumb).toMatch(/aria-current="page"[^>]*>Test Product</);
    expect(html).not.toContain(">Back<");
  });

  it("returns to the retailer view after deleting", () => {
    const html = renderToStaticMarkup(<ProductDetail product={createProduct()} />);

    expect(html).toContain('name="returnTo" value="/?site=jb-hi-fi"');
  });

  it("does not show a check status while checks succeed", () => {
    const html = renderToStaticMarkup(<ProductDetail product={createProduct()} />);

    expect(html).not.toContain('aria-label="Check status"');
  });

  it("warns that checks are failing before they pause", () => {
    const product = { ...createProduct(), consecutiveFailures: 1, lastError: "Timed out" };
    const html = renderToStaticMarkup(<ProductDetail product={product} />);

    expect(html).toContain('data-check-status="failing"');
    expect(html).toContain("Automatic checks pause after 2 more failures in a row.");
    expect(html).toContain("Last error: Timed out");
  });

  it.each([
    ["unavailable", "No longer available", "the retailer no longer shows this product"],
    ["error", "Unable to check", "the retailer page could not be checked"],
  ] as const)(
    "explains a paused %s product and lists its recent failures",
    (lastFailureKind, label, reason) => {
      const product: ProductDetailData = {
        ...createProduct(),
        consecutiveFailures: 3,
        lastError: "Fetch failed with 404 Not Found.",
        lastFailedAt: "2026-04-29T09:00:00.000Z",
        lastFailureKind,
        recentCheckFailures: [
          {
            id: "failure-2",
            productId: "product-1",
            failedAt: "2026-04-29T09:00:00.000Z",
            source: "manual",
            kind: lastFailureKind,
            error: "Fetch failed with 404 Not Found.",
          },
          {
            id: "failure-1",
            productId: "product-1",
            failedAt: "2026-04-29T08:30:00.000Z",
            source: "scheduled",
            kind: "error",
            error: "The request timed out.",
          },
        ],
      };
      const html = renderToStaticMarkup(<ProductDetail product={product} />);

      expect(html).toContain('role="status"');
      expect(html).toContain(`${label}: automatic checks paused`);
      expect(html).toContain(`The last 3 checks failed because ${reason}.`);
      expect(html).toContain("&quot;Check due&quot; now skips this product");
      expect(html).toContain("Recent failed checks (2)");
      expect(html).toContain("Manual refresh");
      expect(html).toContain("Scheduled check");
      expect(html).toContain("The request timed out.");
      // The stale price is still shown, just flagged, and no next check is scheduled.
      expect(html).toContain("$399.00");
      expect(html).toMatch(/Next check<\/[a-z]+><[^>]+>Paused</);
    },
  );

  it("uses retailer-specific labels for identifiers", () => {
    const product = createProduct();
    product.site = "bunnings";
    product.sku = "0106531";
    product.productId = "0106531";

    const html = renderToStaticMarkup(<ProductDetail product={product} />);

    expect(html).toContain("I/N 0106531");
    expect(html).not.toContain("SKU 0106531");
  });

  it("says a searched retailer had no match instead of asking for a refresh", () => {
    const product = createProduct();
    product.competitorCheckedAt = "2026-04-29T08:00:00.000Z";
    product.competitorOffers = [
      {
        checkedAt: "2026-04-29T08:00:00.000Z",
        currency: "AUD",
        retailerId: "the-good-guys",
        retailerLabel: "The Good Guys",
        status: "not-found",
      },
    ];

    const html = renderToStaticMarkup(<ProductDetail product={product} />);

    expect(html).toContain("No matching product found at this retailer.");
    // Bing Lee has no offer at all, so it still gets the refresh hint.
    expect(html).toContain("Refresh this product to search this retailer.");
  });
});

function createProduct(): ProductDetailData {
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
    recentCheckFailures: [],
  };
}
