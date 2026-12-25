import { notFound } from "next/navigation";

import { ProductDetail } from "@/components/product-detail";
import { getTrackerService } from "@/lib/runtime";
import type { PageSearchParams } from "@/lib/search-params";
import { getSearchParam } from "@/lib/search-params";
import { getSiteBySlug } from "@/lib/sites/metadata";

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

  const requestedBackHref = normalizeBackHref(
    getSafeInternalPath(getSearchParam(resolvedSearchParams, "from")),
  );
  const fallbackBackHref = `/?${new URLSearchParams({ site: product.site }).toString()}`;

  return <ProductDetail backHref={requestedBackHref ?? fallbackBackHref} product={product} />;
}

function getSafeInternalPath(value: string | undefined): string | undefined {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return undefined;
  }

  return value;
}

function normalizeBackHref(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const url = new URL(value, "http://tracker.local");
  if (url.pathname === "/" && !url.search) {
    return undefined;
  }

  const site = getSiteBySlug(url.pathname.replace(/^\//, ""));
  if (!site) {
    return value;
  }

  url.pathname = "/";
  url.searchParams.set("site", site.id);
  return `${url.pathname}${url.search}`;
}
