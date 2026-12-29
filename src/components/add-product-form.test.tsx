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
  it("tracks products by URL with an optional target", () => {
    const html = renderToStaticMarkup(<AddProductForm />);

    expect(html).toContain('name="url"');
    expect(html).toContain('type="url"');
    expect(html).toContain("Track URL");
    expect(html).toContain('name="targetPrice"');
    expect(html).toContain('name="replaceExisting"');
    expect(html).toContain("https://www.bunnings.com.au/...");
  });

  it("no longer offers tracking by retailer identifier", () => {
    const html = renderToStaticMarkup(<AddProductForm selectedSite="bunnings" />);

    expect(html).not.toContain('name="identifier"');
    expect(html).not.toContain('name="site"');
    expect(html).not.toMatch(/Track (SKU|I\/N|Product ID)/);
  });

  it("uses the selected retailer's URL placeholder", () => {
    const cwHtml = renderToStaticMarkup(<AddProductForm selectedSite="chemist-warehouse" />);
    const jbHtml = renderToStaticMarkup(<AddProductForm selectedSite="jb-hi-fi" />);

    expect(cwHtml).toContain("https://www.chemistwarehouse.com.au/buy/...");
    expect(jbHtml).toContain("https://www.jbhifi.com.au/products/...");
    expect(jbHtml).not.toContain("https://www.bunnings.com.au/...");
  });
});
