"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoaderCircle, Search } from "lucide-react";
import clsx from "clsx";
import { useState, useTransition } from "react";

import { CustomSelect } from "@/components/custom-select";
import { Button, TextField } from "@/components/ui";
import { getBrandStyle } from "@/lib/brand-styles";
import type { SiteId } from "@/lib/domain";
import {
  DEFAULT_PRODUCT_SORT,
  PRODUCT_SORT_OPTIONS,
  type ProductSort,
} from "@/lib/product-sort";
import { buildProductSearchHref } from "@/lib/product-search-url";
import { getSiteMetadata, SITE_NAV_ITEMS } from "@/lib/sites/metadata";

export function ProductSearch({
  activeSite,
  selectedSite,
  query,
  showReset = true,
  sort,
}: {
  activeSite?: SiteId;
  selectedSite?: SiteId;
  query?: string;
  showReset?: boolean;
  sort: ProductSort;
}): React.JSX.Element {
  const router = useRouter();
  const activeMetadata = activeSite ? getSiteMetadata(activeSite) : undefined;
  const contextMetadata = activeMetadata ?? (selectedSite ? getSiteMetadata(selectedSite) : undefined);
  const action = activeMetadata ? `/${activeMetadata.slug}` : "/";
  const identifierLabel = contextMetadata?.identifierLabel ?? "Identifier";
  const placeholder = contextMetadata ? `Name or ${identifierLabel}` : "Name, Identifier, or URL";
  const [queryValue, setQueryValue] = useState(query ?? "");
  const [isPending, startTransition] = useTransition();
  const siteValue = selectedSite ?? "";
  const sortValue = sort;
  const showClear =
    showReset && Boolean(queryValue.trim() || siteValue || sortValue !== DEFAULT_PRODUCT_SORT);
  const formClassName = clsx(
    "relative grid items-end gap-3",
    activeMetadata
      ? "md:grid-cols-[minmax(0,1fr)_minmax(170px,220px)_auto_auto]"
      : "md:grid-cols-[minmax(0,1fr)_minmax(170px,220px)_auto_auto]",
  );
  const sortOptions = PRODUCT_SORT_OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
  }));

  function navigateWith(next: {
    query?: string;
    site?: SiteId | "";
    sort?: ProductSort;
  }): void {
    const nextHref = buildProductSearchHref({
      basePath: action,
      query: next.query ?? queryValue,
      site: activeMetadata ? undefined : next.site ?? siteValue,
      sort: next.sort ?? sortValue,
    });

    startTransition(() => {
      router.push(nextHref);
    });
  }

  return (
    <form
      action={action}
      className={formClassName}
      onSubmit={(event) => {
        event.preventDefault();
        navigateWith({});
      }}
    >
      {!activeMetadata ? (
        <SiteFilterPills
          action={action}
          query={queryValue}
          selectedSite={siteValue}
          sort={sortValue}
        />
      ) : null}

      <TextField
        fieldClassName="lookup-query"
        label={activeMetadata ? identifierLabel : "Lookup"}
        name="q"
        onChange={(event) => setQueryValue(event.currentTarget.value)}
        placeholder={placeholder}
        value={queryValue}
      />

      <CustomSelect
        fieldClassName="lookup-sort"
        getOptionHref={(value) =>
          buildProductSearchHref({
            basePath: action,
            query: queryValue,
            site: activeMetadata ? undefined : siteValue,
            sort: value as ProductSort,
          })
        }
        label="Sort"
        name="sort"
        options={sortOptions}
        value={sortValue}
      />

      <Button
        disabled={isPending}
        icon={
          isPending ? (
            <LoaderCircle aria-hidden="true" className="size-[17px] animate-spin" />
          ) : (
            <Search aria-hidden="true" size={17} />
          )
        }
        type="submit"
      >
        Search
      </Button>

      {showClear ? (
        <Link
          className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-control border border-line bg-surface-solid px-4 text-sm font-black text-muted no-underline shadow-tight transition hover:border-neutral-300 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300"
          href={action}
          title="Reset search and sort"
        >
          Reset
        </Link>
      ) : null}

    </form>
  );
}

function SiteFilterPills({
  action,
  query,
  selectedSite,
  sort,
}: {
  action: string;
  query: string;
  selectedSite: SiteId | "";
  sort: ProductSort;
}): React.JSX.Element {
  const options = [
    { value: "", label: "All" },
    ...SITE_NAV_ITEMS.map((site) => ({ value: site.id, label: site.shortLabel })),
  ];

  return (
    <div className="grid gap-2 md:col-span-4">
      <span className="text-sm font-extrabold text-muted">Filter by retailer</span>
      <div
        className="flex max-w-full snap-x gap-1.5 overflow-x-auto rounded-card border border-line bg-surface-solid p-1"
        aria-label="Filter by retailer"
      >
        {options.map((option) => {
          const active = selectedSite === option.value;
          const site = option.value ? getBrandStyle(option.value as SiteId) : undefined;

          return (
            <Link
              className={clsx(
                "inline-flex shrink-0 snap-start items-center rounded-control px-3 py-2 text-sm font-black leading-none whitespace-nowrap no-underline transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15",
                active
                  ? site
                    ? site.navActiveClassName
                    : "bg-ink text-white shadow-tight"
                  : "text-ink hover:bg-surface-muted hover:text-accent-strong",
              )}
              href={buildProductSearchHref({
                basePath: action,
                query,
                site: option.value as SiteId | "",
                sort,
              })}
              key={option.value || "all"}
            >
              {option.label}
            </Link>
          );
        })}
      </div>
      <input name="site" type="hidden" value={selectedSite} />
    </div>
  );
}
