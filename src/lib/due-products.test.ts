import { describe, expect, it } from "vitest";

import { countDueProducts, isProductDue } from "@/lib/due-products";

const now = new Date("2026-04-30T10:00:00.000Z");

describe("due product helpers", () => {
  it("marks missing, invalid, and past checks as due", () => {
    expect(isProductDue({ nextCheckAt: undefined }, now)).toBe(true);
    expect(isProductDue({ nextCheckAt: "not-a-date" }, now)).toBe(true);
    expect(isProductDue({ nextCheckAt: "2026-04-30T09:59:59.000Z" }, now)).toBe(true);
  });

  it("does not mark future checks as due", () => {
    expect(isProductDue({ nextCheckAt: "2026-04-30T10:00:01.000Z" }, now)).toBe(false);
  });

  it("counts due products", () => {
    expect(
      countDueProducts(
        [
          { nextCheckAt: "2026-04-30T09:00:00.000Z" },
          { nextCheckAt: "2026-04-30T11:00:00.000Z" },
          { nextCheckAt: undefined },
        ],
        now,
      ),
    ).toBe(2);
  });
});
