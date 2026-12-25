import { describe, expect, it } from "vitest";

import { resolveProductUrlByIdentifier } from "@/lib/site-resolver";

describe("resolveProductUrlByIdentifier", () => {
  it("resolves Chemist Warehouse Product ID from Algolia search results", async () => {
    const searchJson = JSON.stringify({
      hits: [
        {
          name: { en: "Mageze Magnesium Oil 250ml" },
          sku: "123456",
          slug: { en: "85127-mageze-magnesium-oil-250ml-spray" },
        },
      ],
    });

    await expect(
      resolveProductUrlByIdentifier({
        site: "chemist-warehouse",
        identifier: "Product ID: 123456",
        fetchHtml: async () => searchJson,
      }),
    ).resolves.toBe(
      "https://www.chemistwarehouse.com.au/buy/85127-mageze-magnesium-oil-250ml-spray",
    );
  });

  it("resolves Bunnings I/N from search results", async () => {
    const html = `
      <a href="/ryobi-blower_p0375784">
        Ryobi blower
      </a>
    `;

    await expect(
      resolveProductUrlByIdentifier({
        site: "bunnings",
        identifier: "I/N 0375784",
        fetchHtml: async () => html,
      }),
    ).resolves.toBe("https://www.bunnings.com.au/ryobi-blower_p0375784");
  });

  it("resolves a single JB Hi-Fi product result", async () => {
    const html = `
      <a href="/products/sony-wh-1000xm5-wireless-noise-cancelling-headphones">
        Sony headphones SKU: 650123
      </a>
    `;

    await expect(
      resolveProductUrlByIdentifier({
        site: "jb-hi-fi",
        identifier: "650123",
        fetchHtml: async () => html,
      }),
    ).resolves.toBe(
      "https://www.jbhifi.com.au/products/sony-wh-1000xm5-wireless-noise-cancelling-headphones",
    );
  });

  it("resolves a JB Hi-Fi SKU from Shopify search metadata", async () => {
    const html = `
      <script>
        var meta = {"products":[{"handle":"sony-wh-1000xm5-wireless-noise-cancelling-headphones","variants":[{"sku":"650123"}]}]};
      </script>
    `;

    await expect(
      resolveProductUrlByIdentifier({
        site: "jb-hi-fi",
        identifier: "SKU 650123",
        fetchHtml: async () => html,
      }),
    ).resolves.toBe(
      "https://www.jbhifi.com.au/products/sony-wh-1000xm5-wireless-noise-cancelling-headphones",
    );
  });
});
