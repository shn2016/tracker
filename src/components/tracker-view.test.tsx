import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TrackerView } from "@/components/tracker-view";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: () => undefined, refresh: () => undefined, replace: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("TrackerView", () => {
  it("titles the list after the selected retailer", () => {
    const html = renderToStaticMarkup(
      <TrackerView products={[]} selectedSite="bunnings" sort="checked-desc" />,
    );

    expect(html).toMatch(/<h1[^>]*>Bunnings<\/h1>/);
    expect(html).toContain("0 shown");
  });

  it("leaves notifications and the due check to the shared header", () => {
    const html = renderToStaticMarkup(<TrackerView products={[]} sort="checked-desc" />);

    expect(html).toMatch(/<h1[^>]*>All products<\/h1>/);
    expect(html).not.toContain('aria-label="Notifications"');
    expect(html).not.toContain("unread");
    expect(html).not.toContain("Check due");
    expect(html).not.toContain("SKU-first");
    expect(html).toContain("Paste a product URL above to start your watchlist.");
  });
});
