import type { SiteId } from "@/lib/domain";
import { getSiteBySlug } from "@/lib/sites/metadata";

const INTERNAL_ORIGIN = "http://tracker.local";

/**
 * Returns `value` as a same-origin path, or undefined if it could leave the app.
 *
 * Prefix checks alone are not enough: browsers treat `\` like `/`, so `/\evil.com/x`
 * passes a "starts with / but not //" test yet navigates to evil.com. Parsing with the
 * URL API and comparing origins catches every such form, and re-serializing the path
 * means no backslash ever reaches an href or a redirect.
 */
export function getSafeInternalPath(value: string | undefined): string | undefined {
  if (!value?.startsWith("/")) {
    return undefined;
  }

  let url: URL;
  try {
    url = new URL(value, INTERNAL_ORIGIN);
  } catch {
    return undefined;
  }

  if (url.origin !== INTERNAL_ORIGIN) {
    return undefined;
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Where the product page's Back link (and post-delete redirect) should go.
 *
 * - `from` present and safe: return there. `/` (the unfiltered home list) is a real
 *   destination, not "missing".
 * - Retailer slug paths like `/bunnings?q=x` become `/?site=bunnings&q=x`.
 * - `from` missing or unsafe (e.g. a shared/direct link): fall back to the
 *   product's retailer view.
 */
export function resolveProductBackHref(from: string | undefined, site: SiteId): string {
  const safePath = getSafeInternalPath(from);
  if (!safePath) {
    return `/?${new URLSearchParams({ site }).toString()}`;
  }

  const url = new URL(safePath, INTERNAL_ORIGIN);
  const slugSite = getSiteBySlug(url.pathname.replace(/^\//, ""));
  if (!slugSite) {
    return safePath;
  }

  url.pathname = "/";
  url.searchParams.set("site", slugSite.id);
  return `${url.pathname}${url.search}`;
}
