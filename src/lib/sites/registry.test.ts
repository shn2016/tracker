import { describe, expect, it } from "vitest";

import { getAdapterForUrl, parseProductPage } from "@/lib/sites/registry";

describe("site registry", () => {
  it("matches supported retailer URLs", () => {
    expect(getAdapterForUrl("https://www.bunnings.com.au/example").site).toBe("bunnings");
    expect(getAdapterForUrl("https://www.jbhifi.com.au/products/example").site).toBe(
      "jb-hi-fi",
    );
    expect(getAdapterForUrl("https://www.chemistwarehouse.com.au/buy/123").site).toBe(
      "chemist-warehouse",
    );
  });

  it("parses product data from JSON-LD", () => {
    const html = `
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "DeWalt Drill Kit",
              "sku": "DCD796",
              "image": "/drill.jpg",
              "offers": {
                "@type": "Offer",
                "price": "299.00",
                "priceCurrency": "AUD"
              }
            }
          </script>
        </head>
        <body>
          <h1>Fallback</h1>
          <span data-locator="product-sku">I/N: 0375784</span>
        </body>
      </html>
    `;

    const product = parseProductPage(html, "https://www.bunnings.com.au/dewalt_p123");

    expect(product).toMatchObject({
      title: "Fallback",
      price: 299,
      currency: "AUD",
      imageUrl: "https://www.bunnings.com.au/drill.jpg",
      sku: "0375784",
      site: "bunnings",
    });
  });

  it("parses Bunnings I/N from the current product item-number locator", () => {
    const html = `
      <html>
        <head>
          <meta property="og:image" content="https://media.bunnings.com.au/product.jpg" />
        </head>
        <body>
          <h1>DeWALT 18V XR 15 Piece Combo Kit DCZ1585P3-XE</h1>
          <span data-locator="product-price">$2,278</span>
          <p data-locator="product-item-number">I/N: <!-- -->0775971</p>
          <script id="__NEXT_DATA__" type="application/json">
            {"props":{"productRecall":{"description":"Crossray BBQ I/N: 0106531"}}}
          </script>
        </body>
      </html>
    `;

    const product = parseProductPage(
      html,
      "https://www.bunnings.com.au/dewalt-18v-xr-15-piece-combo-kit-dcz1585p3-xe_p0775971",
    );

    expect(product).toMatchObject({
      site: "bunnings",
      sku: "0775971",
      productId: "0775971",
      price: 2278,
    });
  });

  it("parses Chemist Warehouse Product ID from the product page", () => {
    const html = `
      <html>
        <head>
          <meta property="og:image" content="https://static.chemistwarehouse.com.au/product.jpg" />
        </head>
        <body>
          <h1>Mageze Magnesium Oil 250ml</h1>
          <h2 class="display-l">$15.99</h2>
          <span>Product ID: 2674772</span>
        </body>
      </html>
    `;

    const product = parseProductPage(
      html,
      "https://www.chemistwarehouse.com.au/buy/85127/mageze-magnesium-oil-250ml-spray",
    );

    expect(product).toMatchObject({
      site: "chemist-warehouse",
      title: "Mageze Magnesium Oil 250ml",
      price: 15.99,
      productId: "2674772",
    });
  });

  it("parses JB Hi-Fi SKU from Shopify metadata", () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Quill Sketch Book Q532 A2 420x594mm 5 Pack" />
          <meta property="og:price:amount" content="53.00" />
          <meta property="og:price:currency" content="AUD" />
        </head>
        <body>
          <script>
            var meta = {"product":{"id":7335848280265,"handle":"quill-sketch-book-q532-a2-420x594mm-5-pack","variants":[{"price":5300,"name":"Quill Sketch Book Q532 A2 420x594mm 5 Pack - SuperOffice","sku":"10050166"}]}};
          </script>
        </body>
      </html>
    `;

    const product = parseProductPage(
      html,
      "https://www.jbhifi.com.au/products/quill-sketch-book-q532-a2-420x594mm-5-pack",
    );

    expect(product).toMatchObject({
      site: "jb-hi-fi",
      title: "Quill Sketch Book Q532 A2 420x594mm 5 Pack",
      price: 53,
      sku: "10050166",
      productId: "10050166",
    });
  });

  it("rejects unsupported sites", () => {
    expect(() => getAdapterForUrl("https://example.com/product")).toThrow(/Unsupported site/);
  });
});
