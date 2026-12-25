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
      price: [
        "[data-testid='product-price']",
        ".product-price",
        ".Price",
        ".price",
        "h2.display-l",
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
