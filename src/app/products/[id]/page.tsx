import { notFound } from "next/navigation";

import { ProductDetail } from "@/components/product-detail";
import { loadSiteHeaderData, SiteHeader } from "@/components/site-header";
import { getTrackerService } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  const trackerService = getTrackerService();
  const [product, header] = await Promise.all([
    trackerService.getProductDetail(id),
    loadSiteHeaderData(trackerService),
  ]);

  if (!product) {
    notFound();
  }

  return (
    <>
      <SiteHeader {...header} />
      <ProductDetail product={product} />
    </>
  );
}
