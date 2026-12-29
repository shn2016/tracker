import type { SiteId } from "@/lib/domain";

export type SiteMetadata = {
  id: SiteId;
  label: string;
  shortLabel: string;
  slug: string;
  identifierLabel: string;
  identifierHint: string;
  productUrlExample: string;
};

export const SITE_METADATA: Record<SiteId, SiteMetadata> = {
  bunnings: {
    id: "bunnings",
    label: "Bunnings",
    shortLabel: "Bunnings",
    slug: "bunnings",
    identifierLabel: "I/N",
    identifierHint: "Bunnings I/N number",
    productUrlExample: "https://www.bunnings.com.au/...",
  },
  "chemist-warehouse": {
    id: "chemist-warehouse",
    label: "Chemist Warehouse",
    shortLabel: "CW",
    slug: "cw",
    identifierLabel: "Product ID",
    identifierHint: "Chemist Warehouse Product ID",
    productUrlExample: "https://www.chemistwarehouse.com.au/buy/...",
  },
  "jb-hi-fi": {
    id: "jb-hi-fi",
    label: "JB Hi-Fi",
    shortLabel: "JB Hi-Fi",
    slug: "jb-hi-fi",
    identifierLabel: "SKU",
    identifierHint: "JB Hi-Fi SKU",
    productUrlExample: "https://www.jbhifi.com.au/products/...",
  },
};

export const SITE_NAV_ITEMS = Object.values(SITE_METADATA);

export function getSiteMetadata(site: SiteId): SiteMetadata {
  return SITE_METADATA[site];
}

export function getSiteBySlug(slug: string): SiteMetadata | undefined {
  return SITE_NAV_ITEMS.find((site) => site.slug === slug);
}

export function parseSiteId(value: string | null | undefined): SiteId | undefined {
  if (!value) {
    return undefined;
  }

  return SITE_NAV_ITEMS.find((site) => site.id === value || site.slug === value)?.id;
}

/**
 * Reads a `site` filter that may name several retailers, separated by commas
 * (`?site=bunnings,jb-hi-fi`) or repeated (`?site=bunnings&site=jb-hi-fi`). Unknown
 * values are ignored; the result is deduplicated and kept in navigation order.
 */
export function parseSiteIds(value: string | readonly string[] | null | undefined): SiteId[] {
  if (!value) {
    return [];
  }

  const requested = new Set(
    (typeof value === "string" ? [value] : value)
      .flatMap((entry) => entry.split(","))
      .map((entry) => parseSiteId(entry.trim()))
      .filter((site): site is SiteId => Boolean(site)),
  );

  return SITE_NAV_ITEMS.map((site) => site.id).filter((site) => requested.has(site));
}
