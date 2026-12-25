import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ProductSearch } from "@/components/product-search";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: () => undefined,
  }),
}));

describe("ProductSearch", () => {
  it("uses retailer-specific identifier copy for retailer searches", () => {
    const html = renderToStaticMarkup(
      <ProductSearch activeSite="bunnings" query="" showReset={false} sort="checked-desc" />,
    );

    expect(html).toContain("I/N");
    expect(html).toContain('placeholder="Name or I/N"');
    expect(html).not.toContain("Product ID");
  });

  it("uses neutral identifier copy on the all-retailer search placeholder", () => {
    const html = renderToStaticMarkup(
      <ProductSearch query="" showReset={false} sort="checked-desc" />,
    );

    expect(html).toContain('placeholder="Name, Identifier, or URL"');
    expect(html).not.toContain("Name, ID, or URL");
  });

  it("uses selected retailer identifier copy in filtered views", () => {
    const html = renderToStaticMarkup(
      <ProductSearch
        query=""
        selectedSite="chemist-warehouse"
        showReset={false}
        sort="checked-desc"
      />,
    );

    expect(html).toContain('placeholder="Name or Product ID"');
  });
});
