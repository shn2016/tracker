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

  it("does not take a price from a collection page's product list", () => {
    // Where a removed product can land: Shopify's meta lists *other* products.
    const html = `
      <html><body>
        <h1>Laptops</h1>
        <script>
          var meta = {"products":[{"id":1,"variants":[{"price":149900,"name":"Some Other Laptop","sku":"999"}]}]};
        </script>
      </body></html>
    `;

    expect(() =>
      parseProductPage(html, "https://www.jbhifi.com.au/products/removed-laptop"),
    ).toThrow(/Could not find a product price/);
  });

  it("does not pick an arbitrary variant when JSON-LD offers disagree on price", () => {
    const html = `
      <html><head>
        <script type="application/ld+json">
          {"@type":"Product","name":"Phone Case","offers":[
            {"@type":"Offer","price":"19.00","priceCurrency":"AUD"},
            {"@type":"Offer","price":"29.00","priceCurrency":"AUD"}
          ]}
        </script>
        <meta property="og:price:amount" content="29.00" />
      </head><body><h1>Phone Case</h1></body></html>
    `;

    // The page's own price meta decides instead of whichever offer is listed first.
    expect(parseProductPage(html, "https://www.jbhifi.com.au/products/phone-case").price).toBe(29);
  });

  it("reads superscript cents as cents, not dollars", () => {
    const html = `<html><body><h1>Drill</h1><span data-locator="product-price">$37<sup>99</sup></span></body></html>`;
    expect(parseProductPage(html, "https://www.bunnings.com.au/drill_p1").price).toBe(37.99);

    const withDot = `<html><body><h1>Drill</h1><span data-locator="product-price">$37.<sup>99</sup></span></body></html>`;
    expect(parseProductPage(withDot, "https://www.bunnings.com.au/drill_p1").price).toBe(37.99);
  });

  it("never records a $0 placeholder as the price", () => {
    const html = `<html><body><h1>Drill</h1><span data-locator="product-price">$0.00</span></body></html>`;
    expect(() => parseProductPage(html, "https://www.bunnings.com.au/drill_p1")).toThrow(
      /Could not find a product price/,
    );
  });

  it("falls back to structured data, not a looser selector, when the price element is ambiguous", () => {
    const html = `
      <html><head>
        <script type="application/ld+json">
          {"@type":"Product","name":"Drill","offers":{"@type":"Offer","price":"37.99"}}
        </script>
      </head><body>
        <h1>Drill</h1>
        <span data-locator="product-price">Was $45.99 Now $37.99</span>
        <aside><span class="price">$9.95</span> Drill bit set</aside>
      </body></html>`;

    expect(parseProductPage(html, "https://www.bunnings.com.au/drill_p1").price).toBe(37.99);
  });

  it("prefers Chemist Warehouse's own price element over generic .price matches", () => {
    const html = `
      <html><body>
        <h1>Swisse Mens Multivitamin 65+ 60 Tablets</h1>
        <section class="related"><span class="price">$12.99</span></section>
        <h2 class="display-l">$24.74</h2>
      </body></html>`;

    expect(
      parseProductPage(html, "https://www.chemistwarehouse.com.au/buy/63126-swisse-mens-multivitamin-65-60-tablets")
        .price,
    ).toBe(24.74);
  });

  it("rejects unsupported sites", () => {
    expect(() => getAdapterForUrl("https://example.com/product")).toThrow(/Unsupported site/);
  });
});
