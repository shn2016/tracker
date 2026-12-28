import { describe, expect, it } from "vitest";

import { parseMoney } from "@/lib/money";

describe("parseMoney", () => {
  it("parses Australian currency formats", () => {
    expect(parseMoney("$1,299.95")).toBe(1299.95);
    expect(parseMoney("AUD 42")).toBe(42);
    expect(parseMoney("42 dollars")).toBe(42);
    expect(parseMoney("99c")).toBe(0.99);
  });

  it("returns null for non-price text", () => {
    expect(parseMoney("price unavailable")).toBeNull();
    expect(parseMoney(null)).toBeNull();
  });

  it("parses machine-formatted values from structured data", () => {
    expect(parseMoney("449.00")).toBe(449);
    expect(parseMoney("3599")).toBe(3599);
    expect(parseMoney("1299.990")).toBe(1299.99);
    expect(parseMoney(24.74)).toBe(24.74);
  });

  it("never merges a price with a following number", () => {
    expect(parseMoney("$2,278 18V XR")).toBe(2278);
    expect(parseMoney("$1,519 2 for")).toBe(1519);
    expect(parseMoney("$37.99 60 Tablets")).toBe(37.99);
  });

  it("does not read a cents fragment next to the price as the price", () => {
    expect(parseMoney("$37.99 60c per tablet")).toBeNull();
    expect(parseMoney("$24.74 Save 50c")).toBeNull();
  });

  it("refuses to guess between several different amounts", () => {
    expect(parseMoney("Was $45.99 Now $37.99")).toBeNull();
    expect(parseMoney("Now $1,519 Was $2,299")).toBeNull();
    expect(parseMoney("$45.99 $45.99")).toBe(45.99);
  });

  it("reads a price split across elements by line breaks", () => {
    expect(parseMoney("$2,278\n.99")).toBe(2278.99);
    expect(parseMoney("$2,\n278")).toBe(2278);
    expect(parseMoney("$2,278 18V XR")).toBe(2278);
  });

  it("rejects malformed amounts instead of truncating them", () => {
    expect(parseMoney("$37.999")).toBeNull();
    expect(parseMoney("$1,51")).toBeNull();
  });
});
