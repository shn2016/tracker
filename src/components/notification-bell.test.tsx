// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationBell } from "@/components/notification-bell";
import type { NotificationListItem, NotificationSummary } from "@/lib/tracker-service";

const actions = vi.hoisted(() => ({
  markAllNotificationsReadStateAction: vi.fn(),
  markNotificationReadStateAction: vi.fn(),
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("@/app/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const LOADED_AT = "2026-04-29T10:00:00.000Z";

function notification(id: string, readAt?: string): NotificationListItem {
  return {
    id,
    productId: `product-${id}`,
    productTitle: `Product ${id}`,
    type: "price-drop",
    price: 89,
    previousPrice: 99,
    currency: "AUD",
    message: `Price dropped for ${id}.`,
    createdAt: "2026-04-29T08:00:00.000Z",
    readAt,
  };
}

function renderBell(summary: NotificationSummary) {
  render(
    <div>
      <NotificationBell loadedAt={LOADED_AT} summary={summary} />
      <p>Outside</p>
    </div>,
  );
  return screen.getByRole("button", { name: /Notifications/ });
}

describe("NotificationBell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    actions.markNotificationReadStateAction.mockResolvedValue({ ok: true, message: "Marked." });
    actions.markAllNotificationsReadStateAction.mockResolvedValue({ ok: true, message: "Done." });
  });

  it("shows a plain bell when nothing is unread", () => {
    const bell = renderBell({ items: [notification("a", LOADED_AT)], unreadCount: 0 });

    expect(bell).toHaveProperty("dataset.state", "clear");
    expect(bell.getAttribute("aria-label")).toBe("Notifications");
    expect(bell.querySelector(".lucide-bell")).not.toBeNull();
    expect(bell.textContent).toBe("");
  });

  it("shows a marked bell with the unread count when something is unread", () => {
    const bell = renderBell({ items: [notification("a")], unreadCount: 3 });

    expect(bell).toHaveProperty("dataset.state", "unread");
    expect(bell.getAttribute("aria-label")).toBe("Notifications, 3 unread");
    expect(bell.querySelector(".lucide-bell-dot")).not.toBeNull();
    expect(bell.textContent).toBe("3");
  });

  it("caps a large unread count", () => {
    const bell = renderBell({ items: [], unreadCount: 150 });

    expect(bell.textContent).toBe("99+");
  });

  it("opens a popup, and closes it on an outside click or Escape", () => {
    const bell = renderBell({ items: [notification("a")], unreadCount: 1 });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(bell);
    expect(bell.getAttribute("aria-expanded")).toBe("true");
    const dialog = screen.getByRole("dialog", { name: "Notifications" });
    expect(bell.getAttribute("aria-controls")).toBe(dialog.id);

    // Clicks inside the popup keep it open.
    fireEvent.pointerDown(dialog);
    expect(screen.queryByRole("dialog")).not.toBeNull();

    fireEvent.pointerDown(screen.getByText("Outside"));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(bell);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(bell);
  });

  it("closes when the bell is clicked again or a notification is followed", () => {
    const bell = renderBell({ items: [notification("a")], unreadCount: 1 });

    fireEvent.click(bell);
    fireEvent.click(bell);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(bell);
    const link = screen.getByRole("link", { name: "Product a" });
    expect(link.getAttribute("href")).toBe("/products/product-a");
    // jsdom can't navigate; stop the click once the app has handled it.
    document.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sets unread notifications apart from read ones", () => {
    fireEvent.click(
      renderBell({ items: [notification("new"), notification("old", LOADED_AT)], unreadCount: 1 }),
    );
    const [unread, read] = within(screen.getByRole("dialog")).getAllByRole("listitem");

    expect(unread.dataset.read).toBe("false");
    expect(unread.className).toContain("bg-accent-soft");
    expect(within(unread).getByRole("button", { name: "Mark read" })).toBeDefined();
    expect(unread.textContent).toContain("Unread");

    expect(read.dataset.read).toBe("true");
    expect(read.className).not.toContain("bg-accent-soft");
    expect(within(read).queryByRole("button")).toBeNull();
    expect(read.textContent).toContain("Read");

    expect(unread.textContent).toContain("Price drop · $89.00");
    expect(unread.textContent).toContain("Price dropped for new.");
  });

  it("says when there is nothing yet, without offering mark all read", () => {
    fireEvent.click(renderBell({ items: [], unreadCount: 0 }));
    const dialog = screen.getByRole("dialog");

    expect(dialog.textContent).toContain("All caught up");
    expect(dialog.textContent).toContain("No notifications yet.");
    expect(within(dialog).queryByRole("button", { name: "Mark all read" })).toBeNull();
  });

  it("marks one notification read and refreshes", async () => {
    fireEvent.click(renderBell({ items: [notification("a")], unreadCount: 1 }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark read" }));
    });

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const [, formData] = actions.markNotificationReadStateAction.mock.calls[0] as [unknown, FormData];
    expect(formData.get("notificationId")).toBe("a");
  });

  it("marks all as read only up to when the list was loaded", async () => {
    fireEvent.click(renderBell({ items: [notification("a"), notification("b")], unreadCount: 2 }));
    expect(screen.getByRole("dialog").textContent).toContain("2 unread");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    });

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const [, formData] = actions.markAllNotificationsReadStateAction.mock.calls[0] as [
      unknown,
      FormData,
    ];
    expect(formData.get("createdBefore")).toBe(LOADED_AT);
  });

  it("does not refresh when marking read fails", async () => {
    actions.markNotificationReadStateAction.mockResolvedValueOnce({
      ok: false,
      message: "Notification not found.",
    });
    fireEvent.click(renderBell({ items: [notification("a")], unreadCount: 1 }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark read" }));
    });

    await waitFor(() => expect(screen.getByText("Notification not found.")).toBeDefined());
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
