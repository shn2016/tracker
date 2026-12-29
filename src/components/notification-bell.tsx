"use client";

import clsx from "clsx";
import { Bell, BellDot, CheckCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import {
  markAllNotificationsReadStateAction,
  markNotificationReadStateAction,
  type ActionState,
} from "@/app/actions";
import { ActionToast } from "@/components/action-toast";
import { formatProductDisplayTime } from "@/components/product-card";
import { formatCurrency } from "@/lib/money";
import type { NotificationListItem, NotificationSummary } from "@/lib/tracker-service";

const initialState: ActionState = {};

/**
 * The header's notification bell: the icon shows whether anything is unread, and the
 * popup lists recent notifications with unread ones set apart from read ones.
 */
export function NotificationBell({
  loadedAt,
  summary,
}: {
  /** When `summary` was loaded; "Mark all read" leaves anything newer unread. */
  loadedAt: string;
  summary: NotificationSummary;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { items, unreadCount } = summary;
  const hasUnread = unreadCount > 0;
  const Icon = hasUnread ? BellDot : Bell;

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const closeOnOutsidePointer = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        aria-controls={open ? panelId : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={hasUnread ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className={clsx(
          "relative inline-flex size-10 cursor-pointer items-center justify-center rounded-pill border shadow-tight transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15",
          hasUnread
            ? "border-accent/40 bg-accent-soft text-accent-strong hover:border-accent"
            : "border-line bg-surface-solid text-muted hover:border-line-strong hover:text-ink",
          open && "border-accent",
        )}
        data-state={hasUnread ? "unread" : "clear"}
        onClick={() => setOpen((current) => !current)}
        ref={buttonRef}
        type="button"
      >
        <Icon aria-hidden="true" size={18} />
        {hasUnread ? (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-pill bg-accent px-1 text-[0.65rem] font-black leading-none text-white ring-2 ring-surface-solid"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          aria-label="Notifications"
          className="absolute top-full right-0 z-[100] mt-2 grid max-h-[min(32rem,calc(100vh-6rem))] w-[min(24rem,calc(100vw-2rem))] grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-card border border-line bg-surface-solid shadow-soft"
          id={panelId}
          role="dialog"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <p className="m-0 text-sm font-black text-ink">Notifications</p>
              <p className="m-0 text-xs font-bold text-muted">
                {hasUnread ? `${unreadCount} unread` : "All caught up"}
              </p>
            </div>
            {hasUnread ? <MarkAllReadForm createdBefore={loadedAt} /> : null}
          </div>

          {items.length ? (
            <ul className="m-0 grid list-none content-start gap-1 overflow-y-auto p-2">
              {items.map((notification) => (
                <NotificationItem
                  key={notification.id}
                  notification={notification}
                  onNavigate={() => setOpen(false)}
                />
              ))}
            </ul>
          ) : (
            <p className="m-0 px-4 py-6 text-center text-sm font-bold text-muted">
              No notifications yet. Price drops and target alerts will show up here.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function NotificationItem({
  notification,
  onNavigate,
}: {
  notification: NotificationListItem;
  onNavigate: () => void;
}): React.JSX.Element {
  const unread = !notification.readAt;

  return (
    <li
      className={clsx(
        "grid grid-cols-[0.5rem_minmax(0,1fr)_auto] items-start gap-2.5 rounded-control border px-3 py-2.5",
        unread ? "border-accent/30 bg-accent-soft" : "border-transparent text-muted",
      )}
      data-read={unread ? "false" : "true"}
    >
      <span
        aria-hidden="true"
        className={clsx("mt-1.5 size-2 rounded-pill", unread ? "bg-accent" : "bg-transparent")}
      />
      <div className="grid min-w-0 gap-0.5">
        <Link
          className={clsx(
            "truncate text-sm no-underline hover:text-accent-strong",
            unread ? "font-black text-ink" : "font-bold text-muted",
          )}
          href={`/products/${notification.productId}`}
          onClick={onNavigate}
        >
          {notification.productTitle}
        </Link>
        <p className={clsx("m-0 text-sm", unread ? "font-bold text-ink-soft" : "font-semibold")}>
          {notification.message}
        </p>
        <p className="m-0 text-xs font-bold text-muted">
          {formatNotificationType(notification.type)} ·{" "}
          {formatCurrency(notification.price, notification.currency)} ·{" "}
          {formatProductDisplayTime(notification.createdAt)}
          {unread ? <span className="sr-only"> · Unread</span> : null}
        </p>
      </div>
      {unread ? (
        <MarkReadForm notificationId={notification.id} />
      ) : (
        <span className="inline-flex items-center gap-1 pt-0.5 text-xs font-bold text-muted">
          <CheckCheck aria-hidden="true" size={14} />
          Read
        </span>
      )}
    </li>
  );
}

function MarkReadForm({ notificationId }: { notificationId: string }): React.JSX.Element {
  const [state, formAction] = useActionState(markNotificationReadStateAction, initialState);
  useRefreshOnSuccess(state);

  return (
    <form action={formAction}>
      <input name="notificationId" type="hidden" value={notificationId} />
      <MarkReadButton label="Mark read" />
      {state.ok === false && state.message ? (
        <ActionToast message={state.message} tone="danger" />
      ) : null}
    </form>
  );
}

function MarkAllReadForm({ createdBefore }: { createdBefore: string }): React.JSX.Element {
  const [state, formAction] = useActionState(markAllNotificationsReadStateAction, initialState);
  useRefreshOnSuccess(state);

  return (
    <form action={formAction}>
      <input name="createdBefore" type="hidden" value={createdBefore} />
      <MarkReadButton label="Mark all read" />
      {state.message ? (
        <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />
      ) : null}
    </form>
  );
}

function useRefreshOnSuccess(state: ActionState): void {
  const router = useRouter();

  useEffect(() => {
    if (state.ok) {
      router.refresh();
    }
  }, [router, state]);
}

function MarkReadButton({ label }: { label: string }): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <button
      className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-control border border-line bg-surface-solid px-2.5 text-xs font-black whitespace-nowrap text-ink transition hover:border-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15 disabled:cursor-wait disabled:opacity-60"
      disabled={pending}
      type="submit"
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
      ) : (
        <CheckCheck aria-hidden="true" size={14} />
      )}
      {label}
    </button>
  );
}

function formatNotificationType(type: NotificationListItem["type"]): string {
  return type === "price-drop" ? "Price drop" : "Target reached";
}
