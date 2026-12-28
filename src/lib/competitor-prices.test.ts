import { describe, expect, it } from "vitest";

import { getCompetitorsForSite, lookupCompetitorOffers } from "@/lib/competitor-prices";

describe("competitor price lookup", () => {
  it("uses Bunnings tool competitors", () => {
    expect(getCompetitorsForSite("bunnings").map((competitor) => competitor.label)).toEqual([
      "Total Tools",
      "Tool Kit Depot",
      "Sydney Tools",
    ]);
  });

  it("uses JB Hi-Fi electronics competitors", () => {
    expect(getCompetitorsForSite("jb-hi-fi").map((competitor) => competitor.label)).toEqual([
      "The Good Guys",
      "Bing Lee",
    ]);
  });

  it("returns found, failed, and not-found competitor results without throwing", async () => {
    const offers = await lookupCompetitorOffers({
      checkedAt: "2026-04-30T00:00:00.000Z",
      fetchHtml: async (url) => {
        if (url.includes("thegoodguys")) {
          // Includes the 50" size: a size-less "U65" listing could be any screen size.
          return `<li class="product"><a href="/ffalcon-u65">FFalcon 50" U65 LED Google TV</a><span>$388</span></li>`;
        }

        if (url.includes("binglee")) {
          throw new Error("Search failed");
        }

        return "";
      },
      site: "jb-hi-fi",
      sku: "810882",
      title: 'FFalcon 50" U65 LED Google TV [2025]',
    });

    expect(offers).toMatchObject([
      {
        retailerId: "the-good-guys",
        status: "found",
        price: 388,
        url: "https://www.thegoodguys.com.au/ffalcon-u65",
      },
      {
        retailerId: "bing-lee",
        status: "error",
      },
    ]);
  });

  it("uses Tool Kit Depot search.php and parses exact JSON-LD product prices", async () => {
    const fetchedUrls: string[] = [];
    const offers = await lookupCompetitorOffers({
      checkedAt: "2026-04-30T00:00:00.000Z",
      fetchHtml: async (url) => {
        fetchedUrls.push(url);
        if (url.includes("toolkitdepot")) {
          return `
            <script type="application/ld+json">
              {
                "@type": "ItemList",
                "itemListElement": [
                  {
                    "@type": "ListItem",
                    "item": {
                      "@type": "Product",
                      "name": "DeWalt 8 Piece BL 18V 5Ah Kit - DCZ801P3-XE",
                      "url": "https://toolkitdepot.com.au/dewalt-8-piece-bl-18v-5ah-kit-dcz801p3-xe/",
                      "offers": { "@type": "Offer", "price": "2158.00" }
                    }
                  }
                ]
              }
            </script>`;
        }

        return `<main>No matching products</main>`;
      },
      site: "bunnings",
      sku: "0636633",
      title: "DeWALT 18V XR 5.0Ah 8 Piece Combo Kit DCZ801P3-XE",
    });

    expect(fetchedUrls).toContain(
      "https://toolkitdepot.com.au/search.php?search_query=DCZ801P3-XE",
    );
    expect(offers.find((offer) => offer.retailerId === "tool-kit-depot")).toMatchObject({
      price: 2158,
      status: "found",
      url: "https://toolkitdepot.com.au/dewalt-8-piece-bl-18v-5ah-kit-dcz801p3-xe/",
    });
  });

  it("falls back to web search results and refreshes the candidate product page", async () => {
    const fetchedUrls: string[] = [];
    const offers = await lookupCompetitorOffers({
      checkedAt: "2026-04-30T00:00:00.000Z",
      fetchHtml: async (url) => {
        fetchedUrls.push(url);
        if (url.includes("totaltools.com.au/catalogsearch")) {
          throw new Error("Retailer search blocked");
        }

        if (url.includes("bing.com")) {
          return `
            <ol>
              <li>
                <a href="https://www.totaltools.com.au/216884-dewalt-18v-xr-brushless-8-piece-3-x-5-0ah-combo-kit-dcz801p3-xe">
                  DEWALT 18V XR Brushless 8 Piece 3 x 5.0Ah Combo Kit DCZ801P3-XE
                </a>
              </li>
            </ol>`;
        }

        if (url.includes("totaltools.com.au/216884")) {
          return `
            <h1>DEWALT 18V XR Brushless 8 Piece 3 x 5.0Ah Combo Kit DCZ801P3-XE</h1>
            <span class="price">$2,116</span>`;
        }

        return `<main>No matching products</main>`;
      },
      site: "bunnings",
      sku: "0636633",
      title: "DeWALT 18V XR 5.0Ah 8 Piece Combo Kit DCZ801P3-XE",
    });

    expect(fetchedUrls.some((url) => url.includes("bing.com"))).toBe(true);
    expect(offers.find((offer) => offer.retailerId === "total-tools")).toMatchObject({
      price: 2116,
      status: "found",
      url: "https://www.totaltools.com.au/216884-dewalt-18v-xr-brushless-8-piece-3-x-5-0ah-combo-kit-dcz801p3-xe",
    });
  });

  // The cases below reproduce wrong results that were stored in real tracker data.
  describe("results that were wrong in real data", () => {
    const noResults = "<main>No matching products</main>";

    it("never treats a Bing results page as the competitor's product (was: Sydney Tools $99)", async () => {
      const title = "DeWALT 18V/54V XR 5.0Ah & 9.0Ah 16 Piece Mixed Voltage Combo";
      const offers = await lookupCompetitorOffers({
        checkedAt: "2026-04-30T00:00:00.000Z",
        fetchHtml: async (url) => {
          if (url.includes("bing.com")) {
            // A Bing page echoes the query in its title and contains unrelated prices.
            return `
              <html><head><title>site:sydneytools.com.au ${title} - Search</title></head>
              <body><h1>site:sydneytools.com.au ${title}</h1>
                <script>{"price":99}</script><p>Ads from $99</p>
              </body></html>`;
          }

          return noResults;
        },
        site: "bunnings",
        title,
        referencePrice: 3599,
      });

      const sydneyTools = offers.find((offer) => offer.retailerId === "sydney-tools");
      expect(sydneyTools).toMatchObject({ status: "not-found" });
      expect(offers.every((offer) => !offer.url?.includes("bing.com"))).toBe(true);
    });

    it("reads the product page instead of a card's Was/Now text (was: Tool Kit Depot $2,999)", async () => {
      const productUrl = "https://toolkitdepot.com.au/dewalt-18v-xr-15-piece-combo-kit-5-0ah-dcz1585p3-xe/";
      const offers = await lookupCompetitorOffers({
        checkedAt: "2026-04-30T00:00:00.000Z",
        fetchHtml: async (url) => {
          if (url.includes("toolkitdepot.com.au/search.php")) {
            return `
              <li class="product">
                <a href="${productUrl}"><img alt="DeWalt 18V XR 15 Piece Combo Kit 5.0Ah DCZ1585P3-XE" src="x.jpg"></a>
                <span>New</span> Was: $2999.00 Now: $2279.00 <span>Sale</span> Login or Sign Up for pricing
              </li>`;
          }

          if (url === productUrl) {
            return `
              <h1>DeWalt 18V XR 15 Piece Combo Kit 5.0Ah DCZ1585P3-XE</h1>
              <meta property="product:price:amount" content="2279.00" />`;
          }

          return noResults;
        },
        site: "bunnings",
        title: "DeWALT 18V XR 15 Piece Combo Kit DCZ1585P3-XE",
        referencePrice: 2279,
      });

      expect(offers.find((offer) => offer.retailerId === "tool-kit-depot")).toMatchObject({
        status: "found",
        price: 2279,
        title: "DeWalt 18V XR 15 Piece Combo Kit 5.0Ah DCZ1585P3-XE",
        url: productUrl,
      });
    });

    it("does not match a different model with a similar name (was: M4 Pro matched M5)", async () => {
      const offers = await lookupCompetitorOffers({
        checkedAt: "2026-04-30T00:00:00.000Z",
        fetchHtml: async (url) =>
          url.includes("thegoodguys.com.au/search")
            ? `<li class="product"><a href="/apple-macbook-pro-14-inches-with-m5-chip-24gb-1tb-silver">Apple MacBook Pro 14" with M5 chip 24GB 1TB - Silver</a><span>$2,999</span></li>`
            : noResults,
        site: "jb-hi-fi",
        title: "Apple MacBook Pro 14-inch with M4 Pro Chip, 1TB/24GB (Silver)",
        referencePrice: 3199,
      });

      expect(offers.find((offer) => offer.retailerId === "the-good-guys")).toMatchObject({
        status: "not-found",
      });
    });

    it("still matches the same model when the retailer words it differently", async () => {
      const offers = await lookupCompetitorOffers({
        checkedAt: "2026-04-30T00:00:00.000Z",
        fetchHtml: async (url) =>
          url.includes("thegoodguys.com.au/search")
            ? `<li class="product"><a href="/apple-macbook-pro-14-m4-pro-24gb-1tb-silver">Apple 14" MacBook Pro M4 Pro chip 24GB 1TB Silver</a><span>$3,099</span></li>`
            : noResults,
        site: "jb-hi-fi",
        title: "Apple MacBook Pro 14-inch with M4 Pro Chip, 1TB/24GB (Silver)",
        referencePrice: 3199,
      });

      expect(offers.find((offer) => offer.retailerId === "the-good-guys")).toMatchObject({
        status: "found",
        price: 3099,
        url: "https://www.thegoodguys.com.au/apple-macbook-pro-14-m4-pro-24gb-1tb-silver",
      });
    });

    it("uses the product link, not the brand logo link, in a product card (was: /brands/apple)", async () => {
      const offers = await lookupCompetitorOffers({
        checkedAt: "2026-04-30T00:00:00.000Z",
        fetchHtml: async (url) =>
          url.includes("binglee.com.au/search")
            ? `<li class="product">
                 <a href="/brands/apple"><img alt="Apple" src="logo.png"></a>
                 <a href="/apple-macbook-pro-14-m4-pro-1tb-silver">Apple MacBook Pro 14-inch M4 Pro 24GB 1TB Silver</a>
                 <span>$3,149</span>
               </li>`
            : noResults,
        site: "jb-hi-fi",
        title: "Apple MacBook Pro 14-inch with M4 Pro Chip, 1TB/24GB (Silver)",
        referencePrice: 3199,
      });

      expect(offers.find((offer) => offer.retailerId === "bing-lee")).toMatchObject({
        status: "found",
        price: 3149,
        url: "https://www.binglee.com.au/apple-macbook-pro-14-m4-pro-1tb-silver",
      });
    });

    it("rejects an implausibly small price for the same product", async () => {
      const offers = await lookupCompetitorOffers({
        checkedAt: "2026-04-30T00:00:00.000Z",
        fetchHtml: async (url) =>
          url.includes("toolkitdepot.com.au/search.php")
            ? `<li class="product"><a href="/dcz801p3-xe-battery-clip">DeWalt DCZ801P3-XE Kit</a><span>$9.95</span></li>`
            : url.includes("toolkitdepot.com.au/dcz801p3-xe-battery-clip")
              ? `<h1>DeWalt DCZ801P3-XE Kit</h1><span class="price">$9.95</span>`
              : noResults,
        site: "bunnings",
        title: "DeWALT 18V XR 5.0Ah 8 Piece Combo Kit DCZ801P3-XE",
        referencePrice: 1519,
      });

      expect(offers.find((offer) => offer.retailerId === "tool-kit-depot")).toMatchObject({
        status: "not-found",
      });
    });

    it("keeps other retailers' results when one retailer is slow", async () => {
      const offers = await lookupCompetitorOffers({
        checkedAt: "2026-04-30T00:00:00.000Z",
        fetchHtml: async (url) => {
          if (url.includes("binglee")) {
            return new Promise<string>(() => undefined);
          }

          return url.includes("thegoodguys.com.au/search")
            ? `<li class="product"><a href="/ffalcon-50-u65">FFalcon 50" U65 LED Google TV</a><span>$429</span></li>`
            : noResults;
        },
        site: "jb-hi-fi",
        title: 'FFalcon 50" U65 LED Google TV [2025]',
        referencePrice: 449,
        timeoutMs: 20,
      });

      expect(offers).toMatchObject([
        { retailerId: "the-good-guys", status: "found", price: 429 },
        { retailerId: "bing-lee", status: "error", error: expect.stringMatching(/timed out/i) },
      ]);
    });
  });

  it("decodes Bing result redirects and reads structured product page prices", async () => {
    const productUrl =
      "https://www.totaltools.com.au/226574-dewalt-18v-15-piece-3-x-5-0ah-xr-combo-kit-dcz1585p3-xe";
    const encodedProductUrl = Buffer.from(productUrl).toString("base64url");
    const fetchedUrls: string[] = [];
    const offers = await lookupCompetitorOffers({
      checkedAt: "2026-04-30T00:00:00.000Z",
      fetchHtml: async (url) => {
        fetchedUrls.push(url);
        if (url.includes("totaltools.com.au/catalogsearch")) {
          return "<main>No local search results</main>";
        }

        if (url.includes("bing.com")) {
          return `
            <ol>
              <li>
                <a href="/ck/a?u=a1${encodedProductUrl}">
                  DEWALT 18V XR 15 Piece 3 x 5.0Ah Combo Kit DCZ1585P3-XE | Total Tools
                </a>
              </li>
            </ol>`;
        }

        if (url === productUrl) {
          return `
            <title>DEWALT 18V XR 15 Piece 3 x 5.0Ah Combo Kit DCZ1585P3-XE | Total Tools</title>
            <link rel="canonical" href="${productUrl}" />
            <meta property="product:price:amount" content="2499" />`;
        }

        return "<main>No matching products</main>";
      },
      site: "bunnings",
      sku: "0775971",
      title: "DeWALT 18V XR 15 Piece Combo Kit DCZ1585P3-XE",
    });

    expect(fetchedUrls).toContain(productUrl);
    expect(offers.find((offer) => offer.retailerId === "total-tools")).toMatchObject({
      price: 2499,
      status: "found",
      url: productUrl,
    });
  });
});
