import { describe, expect, it } from "vitest";

import { getSafeInternalPath } from "@/lib/return-path";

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
