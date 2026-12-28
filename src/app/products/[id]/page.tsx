import { notFound } from "next/navigation";

import { ProductDetail } from "@/components/product-detail";
import { resolveProductBackHref } from "@/lib/return-path";
import { getTrackerService } from "@/lib/runtime";
import type { PageSearchParams } from "@/lib/search-params";
import { getSearchParam } from "@/lib/search-params";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<PageSearchParams>;
}): Promise<React.JSX.Element> {
  const [{ id }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const product = await getTrackerService().getDashboardProduct(id);

  if (!product) {
    notFound();
  }

  const backHref = resolveProductBackHref(
    getSearchParam(resolvedSearchParams, "from"),
    product.site,
  );

  return (
    <ProductDetail backHref={backHref} openedAt={new Date().toISOString()} product={product} />
  );
}
