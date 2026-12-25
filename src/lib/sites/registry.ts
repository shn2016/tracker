import { bunningsAdapter } from "@/lib/sites/bunnings";
import { chemistWarehouseAdapter } from "@/lib/sites/chemist-warehouse";
import { jbHiFiAdapter } from "@/lib/sites/jb-hi-fi";
import { getSiteMetadata } from "@/lib/sites/metadata";
import type { ParsedProduct, SiteAdapter } from "@/lib/sites/types";

export const siteAdapters: SiteAdapter[] = [
  bunningsAdapter,
  jbHiFiAdapter,
  chemistWarehouseAdapter,
];

export function getAdapterForUrl(input: string | URL): SiteAdapter {
  const url = typeof input === "string" ? new URL(input) : input;
  const adapter = siteAdapters.find((candidate) => candidate.match(url));

  if (!adapter) {
    throw new Error(
      "Unsupported site. Paste a Bunnings, JB Hi-Fi, or Chemist Warehouse product URL.",
    );
  }

  return adapter;
}

export function parseProductPage(html: string, input: string | URL): ParsedProduct & {
  site: SiteAdapter["site"];
} {
  const url = typeof input === "string" ? new URL(input) : input;
  const adapter = getAdapterForUrl(url);

  return {
    ...adapter.parse(html, url),
    site: adapter.site,
  };
}

export function getSiteLabel(site: SiteAdapter["site"]): string {
  return getSiteMetadata(site).label;
}
