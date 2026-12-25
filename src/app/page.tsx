import { TrackerView } from "@/components/tracker-view";
import { countDueProducts } from "@/lib/due-products";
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
  const products = await trackerService.listDashboardProducts({
    site: selectedSite,
    query,
    sort,
  });
  const notifications = await trackerService.listNotifications();
  const dueSourceProducts = query || selectedSite
    ? await trackerService.listDashboardProducts()
    : products;
  const dueCount = countDueProducts(dueSourceProducts);

  return (
    <TrackerView
      dueCount={dueCount}
      notifications={notifications}
      products={products}
      query={query}
      sort={sort}
      selectedSite={selectedSite}
    />
  );
}
