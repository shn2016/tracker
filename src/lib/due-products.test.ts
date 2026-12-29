import { describe, expect, it } from "vitest";

import { PAUSE_CHECKS_AFTER_FAILURES } from "@/lib/domain";
import { countDueProducts, isProductDue } from "@/lib/due-products";

const now = new Date("2026-04-30T10:00:00.000Z");
const past = "2026-04-30T09:59:59.000Z";

describe("due product helpers", () => {
  it("marks missing, invalid, and past checks as due", () => {
    expect(isProductDue({ nextCheckAt: undefined }, now)).toBe(true);
    expect(isProductDue({ nextCheckAt: "not-a-date" }, now)).toBe(true);
    expect(isProductDue({ nextCheckAt: past }, now)).toBe(true);
  });

  it("does not mark future checks as due", () => {
    expect(isProductDue({ nextCheckAt: "2026-04-30T10:00:01.000Z" }, now)).toBe(false);
  });

  it("keeps products with a few failed checks due", () => {
    expect(
      isProductDue({ nextCheckAt: past, consecutiveFailures: PAUSE_CHECKS_AFTER_FAILURES - 1 }, now),
    ).toBe(true);
  });

  it.each(["unavailable", "error"] as const)(
    "never marks a paused product as due (last failure %s)",
    (lastFailureKind) => {
      expect(
        isProductDue(
          { nextCheckAt: past, consecutiveFailures: PAUSE_CHECKS_AFTER_FAILURES, lastFailureKind },
          now,
        ),
      ).toBe(false);
      expect(isProductDue({ nextCheckAt: undefined, consecutiveFailures: 7 }, now)).toBe(false);
    },
  );

  it("counts due products, skipping paused ones", () => {
    expect(
      countDueProducts(
        [
          { nextCheckAt: "2026-04-30T09:00:00.000Z" },
          { nextCheckAt: "2026-04-30T11:00:00.000Z" },
          { nextCheckAt: undefined },
          { nextCheckAt: past, consecutiveFailures: PAUSE_CHECKS_AFTER_FAILURES },
        ],
        now,
      ),
    ).toBe(2);
  });
});
