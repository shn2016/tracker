import { ChevronRight, House } from "lucide-react";
import Link from "next/link";

export type BreadcrumbItem = {
  label: string;
  /** Omit for the current page, which is shown but not linked. */
  href?: string;
};

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }): React.JSX.Element {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="m-0 flex min-w-0 list-none flex-wrap items-center gap-1 p-0 text-sm font-bold text-muted">
        {items.map((item, index) => (
          <li className="flex min-w-0 items-center gap-1" key={`${index}:${item.label}`}>
            {index > 0 ? <ChevronRight aria-hidden="true" className="shrink-0" size={14} /> : null}
            {item.href ? (
              <Link
                className="inline-flex items-center gap-1.5 rounded-control px-1 py-0.5 text-ink-soft no-underline transition hover:text-accent-strong focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
                href={item.href}
              >
                {index === 0 ? <House aria-hidden="true" size={14} /> : null}
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="max-w-[min(32rem,70vw)] truncate px-1 text-ink">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
