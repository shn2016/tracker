import { loadSiteHeaderData, SiteHeader } from "@/components/site-header";
import { TrackerView } from "@/components/tracker-view";
import type { PageSearchParams } from "@/lib/search-params";
import { getSearchParam } from "@/lib/search-params";
import { getTrackerService } from "@/lib/runtime";
import { parseSiteId } from "@/lib/sites/metadata";
import { parseProductSort } from "@/lib/product-sort";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}): Promise<React.JSX.Element> {
  const resolvedSearchParams = await searchParams;
  const query = getSearchParam(resolvedSearchParams, "q");
  const selectedSite = parseSiteId(getSearchParam(resolvedSearchParams, "site"));
  const sort = parseProductSort(getSearchParam(resolvedSearchParams, "sort"));
  const trackerService = getTrackerService();
  const [products, header] = await Promise.all([
    trackerService.listDashboardProducts({ site: selectedSite, query, sort }),
    loadSiteHeaderData(trackerService),
  ]);

  return (
    <>
      <SiteHeader {...header} />
      <TrackerView products={products} query={query} selectedSite={selectedSite} sort={sort} />
    </>
  );
}
