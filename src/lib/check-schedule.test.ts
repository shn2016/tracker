import { describe, expect, it } from "vitest";

import {
  addHours,
  getCadenceHours,
  getFailureBackoffHours,
  getNextCadence,
} from "@/lib/check-schedule";

describe("getNextCadence", () => {
  it("watches products with a target price closely", () => {
    expect(getNextCadence({ consecutiveStableChecks: 10, targetPrice: 50 }, false)).toBe("watched");
  });

  it("resets to the new cadence when the price changed", () => {
    expect(getNextCadence({ consecutiveStableChecks: 10 }, true)).toBe("new");
  });

  it("relaxes to the stable cadence after four unchanged checks", () => {
    expect(getNextCadence({ consecutiveStableChecks: 3 }, false)).toBe("new");
    expect(getNextCadence({ consecutiveStableChecks: 4 }, false)).toBe("stable");
  });
});

describe("getCadenceHours", () => {
  it.each([
    ["new", 6],
    ["watched", 6],
    ["stable", 24],
  ] as const)("checks %s products every %s hours", (cadence, hours) => {
    expect(getCadenceHours(cadence)).toBe(hours);
  });
});

describe("getFailureBackoffHours", () => {
  it("doubles the retry delay per failure, up to a day", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(getFailureBackoffHours)).toEqual([
      1, 1, 2, 4, 8, 16, 24, 24,
    ]);
  });
});

describe("addHours", () => {
  it("adds hours to an ISO timestamp", () => {
    expect(addHours("2026-04-29T22:00:00.000Z", 3)).toBe("2026-04-30T01:00:00.000Z");
    expect(addHours("2026-04-29T22:00:00.000Z", 0.5)).toBe("2026-04-29T22:30:00.000Z");
  });
});
