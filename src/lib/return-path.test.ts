import { describe, expect, it } from "vitest";

import { getSafeInternalPath, resolveProductBackHref } from "@/lib/return-path";

describe("getSafeInternalPath", () => {
  it.each([
    ["/", "/"],
    ["/?site=bunnings", "/?site=bunnings"],
    ["/jb-hi-fi?q=tv&sort=price-asc", "/jb-hi-fi?q=tv&sort=price-asc"],
    ["/products/abc#history", "/products/abc#history"],
  ])("keeps internal path %s", (input, expected) => {
    expect(getSafeInternalPath(input)).toBe(expected);
  });

  it.each([
    undefined,
    "",
    "https://evil.example/x",
    "evil.example",
    "//evil.example/x",
    "/\\evil.example/x",
    "/\\/evil.example/x",
    "/\\\\evil.example/x",
    "/\t/evil.example/x",
  ])("rejects off-site or non-path value %j", (input) => {
    expect(getSafeInternalPath(input)).toBeUndefined();
  });
});

describe("resolveProductBackHref", () => {
  it("returns to the unfiltered home list when opened from home", () => {
    expect(resolveProductBackHref("/", "bunnings")).toBe("/");
  });

  it("keeps the filters of the list the product was opened from", () => {
    expect(resolveProductBackHref("/?site=jb-hi-fi&q=tv", "jb-hi-fi")).toBe(
      "/?site=jb-hi-fi&q=tv",
    );
  });

  it("maps retailer slug paths onto the home list's site filter", () => {
    expect(resolveProductBackHref("/jb-hi-fi?q=tv", "jb-hi-fi")).toBe("/?q=tv&site=jb-hi-fi");
  });

  it("falls back to the product's retailer view when there is no return context", () => {
    expect(resolveProductBackHref(undefined, "bunnings")).toBe("/?site=bunnings");
  });

  it("falls back instead of linking off-site", () => {
    expect(resolveProductBackHref("/\\evil.example/x", "bunnings")).toBe("/?site=bunnings");
  });
});
