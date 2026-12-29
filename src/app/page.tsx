import { loadSiteHeaderData, SiteHeader } from "@/components/site-header";
import { TrackerView } from "@/components/tracker-view";
import type { PageSearchParams } from "@/lib/search-params";
import { getSearchParam } from "@/lib/search-params";
import { getTrackerService } from "@/lib/runtime";
import { parseSiteIds } from "@/lib/sites/metadata";
import { parseProductSort } from "@/lib/product-sort";
import { parseProductTag } from "@/lib/product-tags";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}): Promise<React.JSX.Element> {
  const resolvedSearchParams = await searchParams;
  const query = getSearchParam(resolvedSearchParams, "q");
  // Accepts the single `?site=<id>` form (used by the retailer shortcut redirects) and
  // comma-separated lists.
  const selectedSites = parseSiteIds(resolvedSearchParams.site);
  const tag = parseProductTag(getSearchParam(resolvedSearchParams, "tag"));
  const sort = parseProductSort(getSearchParam(resolvedSearchParams, "sort"));
  const trackerService = getTrackerService();
  const [products, header] = await Promise.all([
    trackerService.listDashboardProducts({ sites: selectedSites, query, sort, tag }),
    loadSiteHeaderData(trackerService),
  ]);

  return (
    <>
      <SiteHeader {...header} />
      <TrackerView
        products={products}
        query={query}
        selectedSites={selectedSites}
        sort={sort}
        tag={tag}
      />
    </>
  );
}
