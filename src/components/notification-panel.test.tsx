import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { NotificationPanel, selectVisibleNotifications } from "@/components/notification-panel";
import type { NotificationListItem } from "@/lib/tracker-service";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => undefined,
  }),
}));

function createNotification(
  id: string,
  createdAt: string,
  readAt?: string,
): NotificationListItem {
  return {
    id,
    productId: `product-${id}`,
    productTitle: `Product ${id}`,
    type: "price-drop",
    price: 90,
    currency: "AUD",
    message: `Message ${id}`,
    createdAt,
    readAt,
  };
}

const day = (n: number) => `2026-04-${String(n).padStart(2, "0")}T00:00:00.000Z`;

describe("selectVisibleNotifications", () => {
  it("shows unread first, newest first, then fills with read ones up to the limit", () => {
    const visible = selectVisibleNotifications(
      [
        createNotification("read-new", day(20), day(21)),
        createNotification("unread-old", day(1)),
        createNotification("read-old", day(2), day(3)),
        createNotification("unread-new", day(10)),
      ],
      3,
    );

    expect(visible.map((entry) => entry.id)).toEqual(["unread-new", "unread-old", "read-new"]);
  });

  it("never hides unread notifications, even past the limit", () => {
    const notifications = Array.from({ length: 8 }, (_, index) =>
      createNotification(`unread-${index}`, day(index + 1)),
    );
    notifications.push(createNotification("read", day(28), day(28)));

    const visible = selectVisibleNotifications(notifications, 6);

    expect(visible).toHaveLength(8);
    expect(visible.every((entry) => !entry.readAt)).toBe(true);
  });
});

describe("NotificationPanel", () => {
  it("offers mark all read when something is unread", () => {
    const html = renderToStaticMarkup(
      <NotificationPanel
        notifications={[createNotification("a", day(1)), createNotification("b", day(2), day(3))]}
      />,
    );

    expect(html).toContain("1 unread");
    expect(html).toContain("Mark all read");
  });

  it("hides mark all read when everything is read", () => {
    const html = renderToStaticMarkup(
      <NotificationPanel notifications={[createNotification("a", day(1), day(2))]} />,
    );

    expect(html).toContain("0 unread");
    expect(html).not.toContain("Mark all read");
  });
});
