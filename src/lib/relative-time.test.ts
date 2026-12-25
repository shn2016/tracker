import { describe, expect, it } from "vitest";

import { formatBriefRelativeTime } from "@/lib/relative-time";

describe("formatBriefRelativeTime", () => {
  const now = new Date("2026-04-29T08:00:00.000Z");

  it("formats minute-level future times", () => {
    expect(formatBriefRelativeTime("2026-04-29T08:00:30.000Z", now)).toBe("<1m");
    expect(formatBriefRelativeTime("2026-04-29T08:12:01.000Z", now)).toBe("13m");
  });

  it("formats hour and day level future times", () => {
    expect(formatBriefRelativeTime("2026-04-29T13:01:00.000Z", now)).toBe("6h");
    expect(formatBriefRelativeTime("2026-05-01T08:00:01.000Z", now)).toBe("3d");
  });

  it("marks past or invalid times as due", () => {
    expect(formatBriefRelativeTime("2026-04-29T07:59:59.000Z", now)).toBe("Due");
    expect(formatBriefRelativeTime("not-a-date", now)).toBe("Due");
  });
});
