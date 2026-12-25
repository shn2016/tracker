import type { SiteId } from "@/lib/domain";
import { DEFAULT_PRODUCT_SORT, type ProductSort } from "@/lib/product-sort";

export function buildProductSearchHref({
  basePath,
  query,
  site,
  sort,
}: {
  basePath: string;
  query?: string;
  site?: SiteId | "";
  sort?: ProductSort;
}): string {
  const params = new URLSearchParams();
  const normalizedQuery = query?.trim();

  if (site) {
    params.set("site", site);
  }

  if (normalizedQuery) {
    params.set("q", normalizedQuery);
  }

  if (sort && sort !== DEFAULT_PRODUCT_SORT) {
    params.set("sort", sort);
  }

  const queryString = params.toString();
  return queryString ? `${basePath}?${queryString}` : basePath;
}
