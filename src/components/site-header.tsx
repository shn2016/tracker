import { TrendingDown } from "lucide-react";
import Link from "next/link";

import { CheckDueProductsButton } from "@/components/check-due-products-button";
import { NotificationBell } from "@/components/notification-bell";
import type { NotificationSummary, PriceTrackerService } from "@/lib/tracker-service";

export type SiteHeaderData = {
  dueCount: number;
  notifications: NotificationSummary;
  /** When the data was loaded, so "Mark all read" only covers what was shown. */
  loadedAt: string;
};

export async function loadSiteHeaderData(service: PriceTrackerService): Promise<SiteHeaderData> {
  const loadedAt = new Date().toISOString();
  const [dueCount, notifications] = await Promise.all([
    service.countDueProducts(),
    service.getNotificationSummary(),
  ]);

  return { dueCount, notifications, loadedAt };
}

/** Shared across pages: home link, the due-check action, and notifications. */
export function SiteHeader({ dueCount, loadedAt, notifications }: SiteHeaderData): React.JSX.Element {
  return (
    <header className="sticky top-0 z-[70] border-b border-line bg-surface backdrop-blur">
      <div className="mx-auto flex w-full max-w-[var(--size-shell)] items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
        <Link
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-control text-base font-black whitespace-nowrap text-ink no-underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
          href="/"
        >
          <span className="grid size-8 place-items-center rounded-control bg-accent text-white shadow-tight">
            <TrendingDown aria-hidden="true" size={18} />
          </span>
          <span className="max-sm:sr-only">Price Tracker</span>
        </Link>
        <nav aria-label="Tracker actions" className="flex items-center gap-2">
          <CheckDueProductsButton dueCount={dueCount} />
          <NotificationBell loadedAt={loadedAt} summary={notifications} />
        </nav>
      </div>
    </header>
  );
}
