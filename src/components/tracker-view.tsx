import Link from "next/link";

import { AddProductForm } from "@/components/add-product-form";
import { CheckDueProductsButton } from "@/components/check-due-products-button";
import { NotificationPanel } from "@/components/notification-panel";
import { ProductCard } from "@/components/product-card";
import { ProductSearch } from "@/components/product-search";
import { ProductTable } from "@/components/product-table";
import type { DashboardProduct, SiteId } from "@/lib/domain";
import { DEFAULT_PRODUCT_SORT, type ProductSort } from "@/lib/product-sort";
import { buildProductSearchHref } from "@/lib/product-search-url";
import { getSiteMetadata } from "@/lib/sites/metadata";
import type { NotificationListItem } from "@/lib/tracker-service";

export function TrackerView({
  products,
  activeSite,
  dueCount,
  notifications,
  selectedSite,
  query,
  sort,
}: {
  products: DashboardProduct[];
  activeSite?: SiteId;
  dueCount: number;
  notifications: NotificationListItem[];
  selectedSite?: SiteId;
  query?: string;
  sort: ProductSort;
}): React.JSX.Element {
  const activeMetadata = activeSite ? getSiteMetadata(activeSite) : undefined;
  const title = activeMetadata ? activeMetadata.label : "Price Tracker";
  const identifierLabel = selectedSite ? getSiteMetadata(selectedSite).identifierLabel : "Identifier";
  const unreadNotificationCount = notifications.filter((notification) => !notification.readAt).length;
  const clearHref = activeMetadata ? `/${activeMetadata.slug}` : "/";
  const hasFilters = Boolean(query || selectedSite || sort !== DEFAULT_PRODUCT_SORT);
  const listHref = buildProductSearchHref({
    basePath: activeMetadata ? `/${activeMetadata.slug}` : "/",
    query,
    site: activeMetadata ? undefined : selectedSite,
    sort,
  });
  // Always pass the list, including "/" for the unfiltered home page; without it the
  // product page can't tell "came from home" apart from a direct link.
  const productReturnHref = listHref;

  return (
    <main className="mx-auto w-full max-w-[var(--size-shell)] px-4 py-4 sm:px-6 md:py-7 lg:px-8">
      <section className="relative z-50 grid gap-3 py-1 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="min-w-0">
          <p className="m-0 mb-1.5 text-xs font-black uppercase text-accent-strong">
            {activeMetadata
              ? "SKU-first tracking"
              : "URL-first price tracking"}
          </p>
          <h1 className="m-0 text-[1.55rem] leading-none font-black text-ink sm:text-[clamp(2.2rem,5vw,4.4rem)]">
            {title}
          </h1>
        </div>
        <div className="grid justify-items-start gap-2 md:justify-items-end">
          <div className="flex flex-wrap justify-start gap-2 md:justify-end" aria-label="Tracker summary">
            <CheckDueProductsButton dueCount={dueCount} />
            <span className="inline-flex min-h-10 items-center rounded-pill border border-line bg-surface px-3 text-xs font-extrabold leading-none text-muted shadow-tight backdrop-blur">
              {products.length} shown
            </span>
            <span className="inline-flex min-h-10 items-center rounded-pill border border-line bg-surface px-3 text-xs font-extrabold leading-none text-muted shadow-tight backdrop-blur">
              {unreadNotificationCount} unread
            </span>
          </div>
        </div>
      </section>

      <section
        id="add-product"
        className="relative z-40 mt-4 scroll-mt-4 rounded-card border border-line bg-surface p-3 shadow-soft backdrop-blur md:mt-6 md:p-5"
        aria-label="Add product"
      >
        <details className="group md:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-control border border-line bg-surface-solid px-4 text-sm font-black text-ink shadow-tight transition hover:border-neutral-300 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300 md:hidden [&::-webkit-details-marker]:hidden">
            Add product
            <span className="text-xs font-black text-muted group-open:hidden">Open</span>
            <span className="hidden text-xs font-black text-muted group-open:inline">Close</span>
          </summary>
          <div className="hidden pt-4 group-open:block">
            <AddProductForm
              activeSite={activeSite}
              key={activeSite ?? "all"}
              selectedSite={selectedSite}
            />
          </div>
        </details>
        <div className="hidden md:block">
          <AddProductForm
            activeSite={activeSite}
            key={activeSite ?? "all"}
            selectedSite={selectedSite}
          />
        </div>
      </section>

      <section
        className="relative z-30 mt-4 rounded-card border border-line bg-surface p-4 shadow-tight backdrop-blur md:p-5"
        aria-label="Search tracked products"
      >
        <ProductSearch
          activeSite={activeSite}
          key={`${activeSite ?? "all"}:${selectedSite ?? "all"}:${query ?? ""}:${sort}`}
          query={query}
          showReset={products.length > 0}
          selectedSite={selectedSite}
          sort={sort}
        />
      </section>

      <NotificationPanel notifications={notifications} />

      <section className="relative pt-5" aria-label="Tracked products">
        {products.length ? (
          <>
            <div className="grid gap-4 lg:gap-5 xl:hidden">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} returnHref={productReturnHref} />
              ))}
            </div>
            <ProductTable
              identifierLabel={identifierLabel}
              products={products}
              returnHref={productReturnHref}
            />
          </>
        ) : (
          <div className="rounded-card border border-dashed border-line bg-surface p-8 text-center shadow-tight md:p-10">
            <h2 className="m-0 mb-2 text-xl font-black text-ink">
              {query ? "No matching products" : "No products yet"}
            </h2>
            <p className="m-0 text-sm font-semibold text-muted">
              {query
                ? "Adjust the filters or jump straight back to the full tracked list."
                : "Start with a URL or retailer identifier to build your local watchlist."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {hasFilters ? (
                <Link className={emptyStateButtonClassName} href={clearHref}>
                  Clear search
                </Link>
              ) : null}
              <a className={emptyStateButtonClassName} href="#add-product">
                Add product
              </a>
              <Link className={emptyStateButtonClassName} href="/">
                View all
              </Link>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

const emptyStateButtonClassName =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-control border border-line bg-surface-solid px-4 text-sm font-black text-ink no-underline shadow-tight transition hover:border-neutral-300 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300";
