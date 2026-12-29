import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { loadSiteHeaderData, SiteHeader } from "@/components/site-header";
import type { PriceTrackerService } from "@/lib/tracker-service";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));

describe("SiteHeader", () => {
  it("links home and holds the due check and the notification bell", () => {
    const html = renderToStaticMarkup(
      <SiteHeader
        dueCount={2}
        loadedAt="2026-04-29T10:00:00.000Z"
        notifications={{ items: [], unreadCount: 4 }}
      />,
    );

    expect(html).toMatch(/^<header/);
    expect(html).not.toMatch(/^<header[^>]*\bsticky\b/);
    expect(html).toMatch(/href="\/"[^>]*>.*Price Tracker<\/span><\/a>/);
    expect(html).toContain("Check due");
    expect(html).toContain("2 due");
    expect(html).toContain('aria-label="Notifications, 4 unread"');
    // The popup only renders once opened.
    expect(html).not.toContain('role="dialog"');
  });
});

describe("loadSiteHeaderData", () => {
  it("loads the due count and notification summary together", async () => {
    const summary = { items: [], unreadCount: 1 };
    const service = {
      countDueProducts: vi.fn().mockResolvedValue(3),
      getNotificationSummary: vi.fn().mockResolvedValue(summary),
    } as unknown as PriceTrackerService;

    const before = Date.now();
    const data = await loadSiteHeaderData(service);

    expect(data).toMatchObject({ dueCount: 3, notifications: summary });
    expect(new Date(data.loadedAt).getTime()).toBeGreaterThanOrEqual(before - 1);
  });
});
