import { describe, expect, it } from "vitest";

import { parseSiteIds } from "@/lib/sites/metadata";

describe("parseSiteIds", () => {
  it("keeps the single ?site=<id> form working", () => {
    expect(parseSiteIds("bunnings")).toEqual(["bunnings"]);
    expect(parseSiteIds("chemist-warehouse")).toEqual(["chemist-warehouse"]);
  });

  it("reads comma-separated and repeated retailers, ignoring unknown values", () => {
    expect(parseSiteIds("jb-hi-fi,bunnings,nope,bunnings")).toEqual(["bunnings", "jb-hi-fi"]);
    expect(parseSiteIds(["cw", "jb-hi-fi"])).toEqual(["chemist-warehouse", "jb-hi-fi"]);
  });

  it("returns no retailers when empty", () => {
    expect(parseSiteIds(undefined)).toEqual([]);
    expect(parseSiteIds("")).toEqual([]);
  });
});
