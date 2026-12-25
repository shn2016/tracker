import { parseProductWithSelectors } from "@/lib/sites/shared";
import { normalizeParsedProductIdentifiers } from "@/lib/product-identifiers";
import type { SiteAdapter } from "@/lib/sites/types";

export const jbHiFiAdapter: SiteAdapter = {
  site: "jb-hi-fi",
  label: "JB Hi-Fi",
  match(url) {
    return url.hostname === "jbhifi.com.au" || url.hostname.endsWith(".jbhifi.com.au");
  },
  parse(html, url) {
    const parsed = parseProductWithSelectors(html, url, {
      title: ["h1", "[data-testid='product-title']", ".product-title"],
      price: [
        "meta[property='og:price:amount']",
        "[data-testid='price']",
        "[data-testid='product-price']",
        ".price",
        ".Price",
      ],
      sku: ["[data-testid='sku']", ".sku", "[itemprop='sku']"],
      productId: ["meta[property='product:retailer_item_id']", "[data-product-id]"],
    });

    return normalizeParsedProductIdentifiers("jb-hi-fi", parsed, url, html);
  },
};
