import type { SiteId } from "@/lib/domain";
import { DEFAULT_PRODUCT_SORT, type ProductSort } from "@/lib/product-sort";
import type { ProductTag } from "@/lib/product-tags";
import { SITE_NAV_ITEMS } from "@/lib/sites/metadata";

export function buildProductSearchHref({
  basePath,
  query,
  site,
  sites,
  sort,
  tag,
}: {
  basePath: string;
  query?: string;
  site?: SiteId | "";
  /** Several retailers, written as one comma-separated `site` value. */
  sites?: readonly SiteId[];
  sort?: ProductSort;
  tag?: ProductTag | "";
}): string {
  const parts: string[] = [];
  const selectedSites = new Set<SiteId>(sites ?? []);
  const normalizedQuery = query?.trim();

  if (site) {
    selectedSites.add(site);
  }

  if (selectedSites.size) {
    // Commas stay readable in the URL: `?site=bunnings,jb-hi-fi`.
    const siteValue = SITE_NAV_ITEMS.filter((entry) => selectedSites.has(entry.id))
      .map((entry) => encodeURIComponent(entry.id))
      .join(",");
    parts.push(`site=${siteValue}`);
  }

  const params = new URLSearchParams();

  if (normalizedQuery) {
    params.set("q", normalizedQuery);
  }

  if (tag) {
    params.set("tag", tag);
  }

  if (sort && sort !== DEFAULT_PRODUCT_SORT) {
    params.set("sort", sort);
  }

  const rest = params.toString();
  if (rest) {
    parts.push(rest);
  }

  return parts.length ? `${basePath}?${parts.join("&")}` : basePath;
}
