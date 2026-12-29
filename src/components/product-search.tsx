"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoaderCircle, Search } from "lucide-react";
import { useState, useTransition } from "react";

import { Button, TextField } from "@/components/ui";
import type { SiteId } from "@/lib/domain";
import { DEFAULT_PRODUCT_SORT, type ProductSort } from "@/lib/product-sort";
import type { ProductTag } from "@/lib/product-tags";
import { buildProductSearchHref } from "@/lib/product-search-url";
import { getSiteMetadata } from "@/lib/sites/metadata";

/** The text lookup. Retailer, tag, and sort controls live in the filter bar. */
export function ProductSearch({
  activeSite,
  selectedSite,
  selectedSites = selectedSite ? [selectedSite] : [],
  query,
  showReset = true,
  sort,
  tag,
}: {
  activeSite?: SiteId;
  selectedSite?: SiteId;
  selectedSites?: readonly SiteId[];
  query?: string;
  showReset?: boolean;
  sort: ProductSort;
  tag?: ProductTag;
}): React.JSX.Element {
  const router = useRouter();
  const activeMetadata = activeSite ? getSiteMetadata(activeSite) : undefined;
  const contextMetadata =
    activeMetadata ?? (selectedSites.length === 1 ? getSiteMetadata(selectedSites[0]) : undefined);
  const action = activeMetadata ? `/${activeMetadata.slug}` : "/";
  const identifierLabel = contextMetadata?.identifierLabel ?? "Identifier";
  const placeholder = contextMetadata ? `Name or ${identifierLabel}` : "Name, Identifier, or URL";
  const [queryValue, setQueryValue] = useState(query ?? "");
  const [isPending, startTransition] = useTransition();
  const sites = activeMetadata ? [] : selectedSites;
  const showClear =
    showReset &&
    Boolean(queryValue.trim() || sites.length || tag || sort !== DEFAULT_PRODUCT_SORT);

  return (
    <form
      action={action}
      className="relative grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto]"
      onSubmit={(event) => {
        event.preventDefault();
        const nextHref = buildProductSearchHref({
          basePath: action,
          query: queryValue,
          sites,
          sort,
          tag,
        });

        startTransition(() => {
          router.push(nextHref);
        });
      }}
    >
      <TextField
        fieldClassName="lookup-query"
        label={activeMetadata ? identifierLabel : "Lookup"}
        name="q"
        onChange={(event) => setQueryValue(event.currentTarget.value)}
        placeholder={placeholder}
        value={queryValue}
      />

      {sites.length ? <input name="site" type="hidden" value={sites.join(",")} /> : null}
      {tag ? <input name="tag" type="hidden" value={tag} /> : null}
      {sort !== DEFAULT_PRODUCT_SORT ? <input name="sort" type="hidden" value={sort} /> : null}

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
          title="Reset search, filters, and sort"
        >
          Reset
        </Link>
      ) : null}
    </form>
  );
}
