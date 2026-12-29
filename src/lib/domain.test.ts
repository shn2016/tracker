import { describe, expect, it } from "vitest";

import {
  getProductCheckStatus,
  isProductCheckPaused,
  PAUSE_CHECKS_AFTER_FAILURES,
  type Product,
} from "@/lib/domain";

type Fields = Pick<Product, "consecutiveFailures" | "lastFailureKind">;

describe("getProductCheckStatus", () => {
  it.each([
    [{}, "ok"],
    [{ consecutiveFailures: 0, lastFailureKind: "unavailable" }, "ok"],
    [{ consecutiveFailures: 1, lastFailureKind: "unavailable" }, "failing"],
    [{ consecutiveFailures: 2, lastFailureKind: "error" }, "failing"],
    [{ consecutiveFailures: 3, lastFailureKind: "unavailable" }, "unavailable"],
    [{ consecutiveFailures: 3, lastFailureKind: "error" }, "unreachable"],
    [{ consecutiveFailures: 7 }, "unreachable"],
  ] satisfies Array<[Fields, string]>)("%j is %s", (product, status) => {
    expect(getProductCheckStatus(product)).toBe(status);
  });
});

describe("isProductCheckPaused", () => {
  it("pauses checks after three failures in a row", () => {
    expect(PAUSE_CHECKS_AFTER_FAILURES).toBe(3);
    expect(isProductCheckPaused({})).toBe(false);
    expect(isProductCheckPaused({ consecutiveFailures: 2 })).toBe(false);
    expect(isProductCheckPaused({ consecutiveFailures: 3 })).toBe(true);
    expect(isProductCheckPaused({ consecutiveFailures: 10 })).toBe(true);
  });
});
