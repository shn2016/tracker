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
});
