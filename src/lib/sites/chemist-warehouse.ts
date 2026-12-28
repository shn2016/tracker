import { parseProductWithSelectors } from "@/lib/sites/shared";
import { normalizeParsedProductIdentifiers } from "@/lib/product-identifiers";
import type { SiteAdapter } from "@/lib/sites/types";

export const chemistWarehouseAdapter: SiteAdapter = {
  site: "chemist-warehouse",
  label: "Chemist Warehouse",
  match(url) {
    return (
      url.hostname === "chemistwarehouse.com.au" ||
      url.hostname.endsWith(".chemistwarehouse.com.au")
    );
  },
  parse(html, url) {
    const parsed = parseProductWithSelectors(html, url, {
      title: ["h1", ".product-title", "[data-testid='product-title']"],
      // h2.display-l is the product's own price on current pages (checked against the
      // live site). It must come before the generic selectors, which can match a
      // related product's price elsewhere on the page.
      price: [
        "h2.display-l",
        "[data-testid='product-price']",
        ".product-price",
        ".Price",
        ".price",
      ],
      sku: ["[data-testid='sku']", ".sku", "[itemprop='sku']"],
      productId: [
        "meta[property='product:retailer_item_id']",
        "[data-product-id]",
        "span:contains('Product ID')",
      ],
    });

    return normalizeParsedProductIdentifiers("chemist-warehouse", parsed, url, html);
  },
};
