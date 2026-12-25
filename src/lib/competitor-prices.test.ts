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
          return `<li class="product"><a href="/ffalcon-u65">FFalcon U65 LED Google TV</a><span>$388</span></li>`;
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
