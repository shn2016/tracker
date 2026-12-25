import { describe, expect, it } from "vitest";

import {
  normalizeParsedProductIdentifiers,
  productMatchesQuery,
} from "@/lib/product-identifiers";
import type { Product } from "@/lib/domain";

const baseProduct: Product = {
  id: "product-1",
  title: "Tracked product",
  url: "https://example.com/product",
  site: "bunnings",
  sku: "0375784",
  productId: "p123",
  currentPrice: 10,
  currency: "AUD",
  checkCadence: "new",
  consecutiveStableChecks: 0,
  lastCheckedAt: "2026-04-29T00:00:00.000Z",
  nextCheckAt: "2026-04-29T06:00:00.000Z",
  createdAt: "2026-04-29T00:00:00.000Z",
  updatedAt: "2026-04-29T00:00:00.000Z",
};

describe("productMatchesQuery", () => {
  it("matches site identifiers without punctuation", () => {
    expect(productMatchesQuery(baseProduct, "I/N 0375784")).toBe(true);
    expect(productMatchesQuery(baseProduct, "0375784")).toBe(true);
    expect(productMatchesQuery(baseProduct, "missing")).toBe(false);
  });

  it("matches Chemist Warehouse Product ID as the primary lookup value", () => {
    const product = {
      ...baseProduct,
      site: "chemist-warehouse",
      sku: undefined,
      productId: "123456",
    } satisfies Product;

    expect(productMatchesQuery(product, "Product ID: 123456")).toBe(true);
  });
});

describe("normalizeParsedProductIdentifiers", () => {
  it("does not infer a Bunnings I/N from unrelated page body text", () => {
    const parsed = normalizeParsedProductIdentifiers(
      "bunnings",
      {
        title: "Jumbuck 4 Burner Delta Flat BBQ",
        price: 195,
        currency: "AUD",
      },
      new URL("https://www.bunnings.com.au/jumbuck-4-burner-delta-flat-bbq_p0666666"),
      "<aside>Related item I/N: 0106531</aside>",
    );

    expect(parsed.sku).toBeUndefined();
    expect(parsed.productId).toBeUndefined();
  });

  it("keeps a Bunnings I/N when it comes from the product-level parsed fields", () => {
    const parsed = normalizeParsedProductIdentifiers(
      "bunnings",
      {
        title: "DeWALT Combo Kit",
        price: 640,
        currency: "AUD",
        sku: "I/N: 0106531",
      },
      new URL("https://www.bunnings.com.au/dewalt-combo-kit_p0106531"),
      "",
    );

    expect(parsed.sku).toBe("0106531");
    expect(parsed.productId).toBe("0106531");
  });
});
