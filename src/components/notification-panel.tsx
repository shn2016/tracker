"use client";

import clsx from "clsx";
import { Bell, CheckCircle2, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";

import {
  markAllNotificationsReadStateAction,
  markNotificationReadStateAction,
  type ActionState,
} from "@/app/actions";
import { ActionToast } from "@/components/action-toast";
import { formatProductDisplayTime } from "@/components/product-card";
import type { NotificationListItem } from "@/lib/tracker-service";
import { formatCurrency } from "@/lib/money";

const initialState: ActionState = {};

export function NotificationPanel({
  notifications,
}: {
  notifications: NotificationListItem[];
}): React.JSX.Element | null {
  if (!notifications.length) {
    return null;
  }

  const unreadCount = notifications.filter((notification) => !notification.readAt).length;
  const visibleNotifications = selectVisibleNotifications(notifications);

  return (
    <section
      className="relative z-20 mt-4 rounded-card border border-line bg-surface p-4 shadow-tight backdrop-blur md:p-5"
      aria-label="Notifications"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="m-0 text-xs font-black uppercase text-accent-strong">
            Notifications
          </p>
          <h2 className="m-0 mt-1 text-xl font-black text-ink">
            {unreadCount} unread
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-9 items-center gap-2 rounded-pill border border-line bg-surface-solid px-3 text-xs font-extrabold text-muted shadow-tight">
            <Bell aria-hidden="true" size={14} />
            {notifications.length} total
          </span>
          {unreadCount > 0 ? <MarkAllReadForm /> : null}
        </div>
      </div>

      <div className="mt-4 grid gap-2">
        {visibleNotifications.map((notification) => (
          <NotificationRow key={notification.id} notification={notification} />
        ))}
      </div>
    </section>
  );
}

function NotificationRow({
  notification,
}: {
  notification: NotificationListItem;
}): React.JSX.Element {
  const isUnread = !notification.readAt;

  return (
    <div
      className={clsx(
        "grid gap-3 rounded-card border border-line bg-surface-solid p-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center",
        isUnread && "border-accent/35",
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-pill border border-line bg-surface px-2 py-1 text-[0.68rem] font-black uppercase text-muted">
            {formatNotificationType(notification.type)}
          </span>
          {isUnread ? (
            <span className="rounded-pill bg-accent/10 px-2 py-1 text-[0.68rem] font-black uppercase text-accent-strong">
              Unread
            </span>
          ) : null}
          <span className="text-xs font-bold text-muted">
            {formatProductDisplayTime(notification.createdAt)}
          </span>
        </div>
        <Link
          className="mt-2 block truncate text-sm font-black text-ink no-underline hover:text-accent-strong"
          href={`/products/${notification.productId}`}
        >
          {notification.productTitle}
        </Link>
        <p className="m-0 mt-1 text-sm font-bold text-muted">
          {notification.message}
        </p>
        <p className="m-0 mt-1 text-xs font-extrabold text-muted">
          Price {formatCurrency(notification.price, notification.currency)}
        </p>
      </div>

      {isUnread ? (
        <MarkAsReadForm notificationId={notification.id} />
      ) : (
        <span className="inline-flex min-h-10 items-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-black text-muted">
          <CheckCircle2 aria-hidden="true" size={16} />
          Read
        </span>
      )}
    </div>
  );
}

function MarkAsReadForm({
  notificationId,
}: {
  notificationId: string;
}): React.JSX.Element {
  const router = useRouter();
  const [state, formAction] = useActionState(
    markNotificationReadStateAction,
    initialState,
  );

  useEffect(() => {
    if (!state.ok) {
      return;
    }

    router.refresh();
  }, [router, state.ok, state.message]);

  return (
    <form action={formAction}>
      <input name="notificationId" type="hidden" value={notificationId} />
      <MarkAsReadButton />
      {state.message ? (
        <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />
      ) : null}
    </form>
  );
}

function MarkAllReadForm(): React.JSX.Element {
  const router = useRouter();
  const [state, formAction] = useActionState(
    markAllNotificationsReadStateAction,
    initialState,
  );

  useEffect(() => {
    if (!state.ok) {
      return;
    }

    router.refresh();
  }, [router, state.ok, state.message]);

  return (
    <form action={formAction}>
      <MarkAsReadButton label="Mark all read" />
      {state.message ? (
        <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />
      ) : null}
    </form>
  );
}

function MarkAsReadButton({ label = "Mark read" }: { label?: string }): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <button
      className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-black text-ink transition hover:border-neutral-300 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300 disabled:cursor-wait disabled:opacity-60"
      disabled={pending}
      type="submit"
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <CheckCircle2 aria-hidden="true" size={16} />
      )}
      {label}
    </button>
  );
}

const MAX_VISIBLE_NOTIFICATIONS = 6;

/**
 * Every unread notification is shown (newest first) so each one can be reached and
 * cleared. Read ones only fill the remaining space, up to the usual limit.
 */
export function selectVisibleNotifications<T extends Pick<NotificationListItem, "createdAt" | "readAt">>(
  notifications: T[],
  limit = MAX_VISIBLE_NOTIFICATIONS,
): T[] {
  const newestFirst = [...notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unread = newestFirst.filter((notification) => !notification.readAt);
  const read = newestFirst.filter((notification) => notification.readAt);

  return [...unread, ...read.slice(0, Math.max(0, limit - unread.length))];
}

function formatNotificationType(type: NotificationListItem["type"]): string {
  return type === "price-drop" ? "Price drop" : "Target reached";
}
