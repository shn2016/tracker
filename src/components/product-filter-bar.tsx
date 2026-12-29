"use client";

import clsx from "clsx";
import { Check, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";

import { CustomSelect } from "@/components/custom-select";
import { getBrandStyle } from "@/lib/brand-styles";
import type { SiteId } from "@/lib/domain";
import { PRODUCT_SORT_OPTIONS, type ProductSort } from "@/lib/product-sort";
import { PRODUCT_TAG_OPTIONS, type ProductTag } from "@/lib/product-tags";
import { buildProductSearchHref } from "@/lib/product-search-url";
import { SITE_NAV_ITEMS } from "@/lib/sites/metadata";

type FilterState = {
  sites: readonly SiteId[];
  tag?: ProductTag;
  sort: ProductSort;
};

/**
 * - `static`: at (or above) its place in the page.
 * - `stuck`: scrolled below its place while moving down; pinned to the top.
 * - `hidden`: scrolled below its place while moving up; slid out of view.
 */
export type FilterBarPosition = "static" | "stuck" | "hidden";

const sortOptions = PRODUCT_SORT_OPTIONS.map((option) => ({
  value: option.value,
  label: option.label,
}));

export function ProductFilterBar({
  query,
  selectedSites,
  sort,
  tag,
}: {
  query?: string;
  selectedSites: readonly SiteId[];
  sort: ProductSort;
  tag?: ProductTag;
}): React.JSX.Element {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Reflects a choice immediately, then settles on the URL once the new page arrives.
  const [filters, setOptimisticFilters] = useOptimistic<FilterState>({
    sites: selectedSites,
    tag,
    sort,
  });
  const sentinelRef = useRef<HTMLDivElement>(null);
  const position = useScrollPosition(sentinelRef);

  function apply(next: Partial<FilterState>): void {
    const nextFilters: FilterState = { ...filters, ...next };

    startTransition(() => {
      setOptimisticFilters(nextFilters);
      router.push(
        buildProductSearchHref({
          basePath: "/",
          query,
          sites: nextFilters.sites,
          sort: nextFilters.sort,
          tag: nextFilters.tag,
        }),
        { scroll: false },
      );
    });
  }

  function toggleSite(site: SiteId): void {
    apply({
      sites: filters.sites.includes(site)
        ? filters.sites.filter((entry) => entry !== site)
        : [...filters.sites, site],
    });
  }

  return (
    <>
      <div aria-hidden="true" ref={sentinelRef} />
      <section
        aria-label="Filter and sort products"
        className={clsx(
          "sticky top-0 mt-4 rounded-card border border-line bg-surface-solid/95 p-3 backdrop-blur transition-[translate,opacity,box-shadow] duration-200 md:p-4",
          position === "static" ? "z-20 shadow-tight" : "z-[60] shadow-soft",
          position === "hidden" && "pointer-events-none -translate-y-[calc(100%+1rem)] opacity-0",
        )}
        data-position={position}
        inert={position === "hidden"}
      >
        <div className="grid items-end gap-3 lg:grid-cols-[auto_minmax(0,1fr)_minmax(170px,220px)_auto]">
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-2 p-0 text-sm font-extrabold text-muted">Retailers</legend>
            <div className="flex flex-wrap gap-1.5">
              {SITE_NAV_ITEMS.map((site) => {
                const checked = filters.sites.includes(site.id);

                return (
                  <label
                    className={clsx(
                      "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-control border px-3 text-sm font-black leading-none whitespace-nowrap transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/15",
                      checked
                        ? clsx(getBrandStyle(site.id).badgeClassName, "shadow-tight")
                        : "border-line bg-surface-solid text-ink hover:bg-surface-muted hover:text-accent-strong",
                    )}
                    key={site.id}
                  >
                    <input
                      checked={checked}
                      className="sr-only"
                      name="site"
                      onChange={() => toggleSite(site.id)}
                      type="checkbox"
                      value={site.id}
                    />
                    <span
                      aria-hidden="true"
                      className={clsx(
                        "grid size-4 place-items-center rounded-[4px] border",
                        checked ? "border-current bg-white/25" : "border-line-strong bg-surface-solid",
                      )}
                    >
                      {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    {site.shortLabel}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid min-w-0 gap-2">
            <span className="text-sm font-extrabold text-muted" id="product-tag-filter-label">
              Tags
            </span>
            <div
              aria-labelledby="product-tag-filter-label"
              className="flex flex-wrap gap-1.5"
              role="group"
            >
              {PRODUCT_TAG_OPTIONS.map((option) => {
                const active = filters.tag === option.value;

                return (
                  <button
                    aria-pressed={active}
                    className={clsx(
                      "inline-flex min-h-10 cursor-pointer items-center rounded-pill border px-3 text-sm font-black leading-none whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15",
                      active
                        ? "border-ink bg-ink text-white shadow-tight"
                        : "border-line bg-surface-solid text-ink hover:bg-surface-muted hover:text-accent-strong",
                    )}
                    key={option.value}
                    onClick={() => apply({ tag: active ? undefined : option.value })}
                    title={active ? `Clear ${option.label.toLowerCase()}` : undefined}
                    type="button"
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <CustomSelect
            fieldClassName="lookup-sort"
            label="Sort"
            name="sort"
            onValueChange={(value) => {
              if (value !== filters.sort) {
                apply({ sort: value as ProductSort });
              }
            }}
            options={sortOptions}
            value={filters.sort}
          />

          <div className="grid min-h-12 min-w-6 place-items-center">
            {isPending ? (
              <span aria-label="loading" className="text-accent" role="status">
                <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
              </span>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}

function useScrollPosition(sentinelRef: React.RefObject<HTMLElement | null>): FilterBarPosition {
  const [position, setPosition] = useState<FilterBarPosition>("static");

  useEffect(() => {
    let lastScrollY = window.scrollY;

    const update = (): void => {
      const sentinel = sentinelRef.current;
      if (!sentinel) {
        return;
      }

      const scrollY = window.scrollY;
      const below = sentinel.getBoundingClientRect().top < 0;
      const direction = Math.sign(scrollY - lastScrollY);
      lastScrollY = scrollY;

      setPosition((current) => {
        if (!below) {
          return "static";
        }

        if (direction > 0) {
          return "stuck";
        }

        if (direction < 0) {
          return "hidden";
        }

        return current === "static" ? "stuck" : current;
      });
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [sentinelRef]);

  return position;
}
