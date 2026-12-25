import { parseProductWithSelectors } from "@/lib/sites/shared";
import { normalizeParsedProductIdentifiers } from "@/lib/product-identifiers";
import type { SiteAdapter } from "@/lib/sites/types";

export const bunningsAdapter: SiteAdapter = {
  site: "bunnings",
  label: "Bunnings",
  match(url) {
    return url.hostname === "bunnings.com.au" || url.hostname.endsWith(".bunnings.com.au");
  },
  parse(html, url) {
    const parsed = parseProductWithSelectors(html, url, {
      title: ["h1", "[data-locator='product-title']", "[data-testid='product-title']"],
      price: [
        "[data-locator='product-price']",
        "[data-testid='product-price']",
        "[data-testid='price']",
        ".price",
      ],
      sku: [
        "[data-locator='product-item-number']",
        "[data-locator='product-sku']",
        "[data-testid='sku']",
        ".product-sku",
      ],
      productId: [
        "meta[property='product:retailer_item_id']",
        "[data-locator='product-id']",
      ],
    });

    return normalizeParsedProductIdentifiers("bunnings", parsed, url, html);
  },
};
