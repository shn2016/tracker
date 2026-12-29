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

  it("joins several retailers with commas in navigation order and adds the tag", () => {
    expect(
      buildProductSearchHref({
        basePath: "/",
        sites: ["jb-hi-fi", "bunnings"],
        tag: "new-lows",
        sort: "price-desc",
      }),
    ).toBe("/?site=bunnings,jb-hi-fi&tag=new-lows&sort=price-desc");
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
