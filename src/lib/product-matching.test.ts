import { describe, expect, it } from "vitest";

import {
  getIdentityKey,
  hasSimilarProductTitle,
  isSameTrackedProduct,
} from "@/lib/product-matching";

describe("getIdentityKey", () => {
  it("normalizes formatting so equivalent identifiers match", () => {
    expect(getIdentityKey({ site: "jb-hi-fi", sku: "ABC-12" })).toBe("jb-hi-fi:abc12");
    expect(getIdentityKey({ site: "jb-hi-fi", sku: " abc 12 " })).toBe("jb-hi-fi:abc12");
  });

  it("keeps the same identifier on different retailers apart", () => {
    expect(getIdentityKey({ site: "bunnings", sku: "123" })).not.toBe(
      getIdentityKey({ site: "jb-hi-fi", sku: "123" }),
    );
  });

  it("has no key without an identifier", () => {
    expect(getIdentityKey({ site: "bunnings" })).toBeUndefined();
    expect(getIdentityKey({ site: "bunnings", sku: "--" })).toBeUndefined();
  });
});

describe("hasSimilarProductTitle", () => {
  it.each([
    ["Apple iPhone 16 128GB Black", "Apple iPhone 16 128GB Black", true],
    ["Apple iPhone 16 128GB", "Apple iPhone 16 128GB Black (2024)", true],
    ["DeWalt 18V XR Brushless Drill", "DEWALT 18V Brushless Drill Driver Kit", true],
    ["Apple iPhone 16 128GB", "Apple iPhone 15 256GB", false],
    ["DeWalt 18V Drill", "Garden hose reel", false],
    ["Drill", "", false],
  ])("%s vs %s: %s", (existing, parsed, similar) => {
    expect(hasSimilarProductTitle(existing, parsed)).toBe(similar);
  });
});

describe("isSameTrackedProduct", () => {
  const tracked = { site: "jb-hi-fi", sku: "810882", title: "Sony WH-1000XM5 Headphones" } as const;

  it("accepts the same product", () => {
    expect(isSameTrackedProduct(tracked, { ...tracked, sku: "810-882" })).toBe(true);
  });

  it("accepts a page without an identifier when the title matches", () => {
    expect(isSameTrackedProduct(tracked, { site: "jb-hi-fi", title: tracked.title })).toBe(true);
  });

  it("rejects a page showing a different identifier", () => {
    expect(isSameTrackedProduct(tracked, { ...tracked, sku: "999999" })).toBe(false);
  });

  it("rejects a different product even when the identifier survived a redirect", () => {
    expect(isSameTrackedProduct(tracked, { ...tracked, title: "Shop all headphones" })).toBe(false);
  });
});
