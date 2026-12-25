import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AddProductForm } from "@/components/add-product-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: () => undefined,
    refresh: () => undefined,
  }),
}));

describe("AddProductForm", () => {
  it("defaults identifier tracking to the active retailer view", () => {
    const html = renderToStaticMarkup(<AddProductForm activeSite="jb-hi-fi" />);

    expect(html).toContain('name="site"');
    expect(html).toContain('value="jb-hi-fi"');
    expect(html).toContain("JB Hi-Fi");
    expect(html).toContain("SKU");
    expect(html).toContain("Track SKU");
    expect(html).toContain('placeholder="810882"');
  });

  it("defaults identifier tracking to the selected retailer filter", () => {
    const html = renderToStaticMarkup(<AddProductForm selectedSite="chemist-warehouse" />);

    expect(html).toContain('name="site"');
    expect(html).toContain('value="chemist-warehouse"');
    expect(html).toContain("Chemist Warehouse");
    expect(html).toContain("Product ID");
    expect(html).toContain("Track Product ID");
    expect(html).toContain('placeholder="2674772"');
  });

  it("uses retailer-specific identifier copy and target input", () => {
    const html = renderToStaticMarkup(<AddProductForm activeSite="bunnings" />);

    expect(html).toContain("I/N");
    expect(html).toContain("Track I/N");
    expect(html).toContain("Target");
    expect(html).toContain('name="targetPrice"');
    expect(html).toContain('placeholder="0375784"');
  });

  it("uses retailer-specific URL placeholders", () => {
    const cwHtml = renderToStaticMarkup(<AddProductForm activeSite="chemist-warehouse" />);
    const jbHtml = renderToStaticMarkup(<AddProductForm activeSite="jb-hi-fi" />);
    const filteredJbHtml = renderToStaticMarkup(<AddProductForm selectedSite="jb-hi-fi" />);

    expect(cwHtml).toContain("https://www.chemistwarehouse.com.au/buy/...");
    expect(jbHtml).toContain("https://www.jbhifi.com.au/products/...");
    expect(filteredJbHtml).toContain("https://www.jbhifi.com.au/products/...");
    expect(cwHtml).not.toContain("https://www.bunnings.com.au/...");
    expect(jbHtml).not.toContain("https://www.bunnings.com.au/...");
  });
});
