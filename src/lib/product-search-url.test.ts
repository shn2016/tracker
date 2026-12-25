import { describe, expect, it } from "vitest";

import { buildProductSearchHref } from "@/lib/product-search-url";

describe("buildProductSearchHref", () => {
  it("adds search, site, and non-default sort values to the URL query", () => {
    expect(
      buildProductSearchHref({
        basePath: "/",
        query: "  drill  ",
        site: "bunnings",
        sort: "price-asc",
      }),
    ).toBe("/?site=bunnings&q=drill&sort=price-asc");
  });

  it("omits empty values and default sort", () => {
    expect(
      buildProductSearchHref({
        basePath: "/cw",
        query: " ",
        sort: "checked-desc",
      }),
    ).toBe("/cw");
  });
});
