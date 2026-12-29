import type { Product } from "@/lib/domain";
import { cleanIdentifier, getProductLookupValue } from "@/lib/product-identifiers";

type ProductIdentity = Pick<Product, "productId" | "site" | "sku">;

/** `site:identifier`, normalized so formatting differences ("ABC-12" vs "abc12") match. */
export function getIdentityKey(product: ProductIdentity): string | undefined {
  const lookupValue = getProductLookupValue(product);
  if (!lookupValue) {
    return undefined;
  }

  const normalizedIdentifier = cleanIdentifier(lookupValue)
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();

  return normalizedIdentifier ? `${product.site}:${normalizedIdentifier}` : undefined;
}

/**
 * Whether a fetched page still shows the product we're tracking. When a retailer removes
 * a product its URL can start serving a different page (a replacement product, a
 * category, a search page); recording that page's price would corrupt the history.
 *
 * Identifiers are compared when both sides have one, and the title must stay similar.
 * The title check matters even when identifiers match, because some identifiers are
 * derived from the URL itself (e.g. Chemist Warehouse) and so survive a redirect.
 */
export function isSameTrackedProduct(
  product: ProductIdentity & Pick<Product, "title">,
  parsed: ProductIdentity & Pick<Product, "title">,
): boolean {
  const trackedKey = getIdentityKey(product);
  const parsedKey = getIdentityKey(parsed);
  const identifierChanged = Boolean(trackedKey && parsedKey && trackedKey !== parsedKey);

  return !identifierChanged && hasSimilarProductTitle(product.title, parsed.title);
}

export function hasSimilarProductTitle(existingTitle: string, parsedTitle: string): boolean {
  const existingTokens = getTitleTokens(existingTitle);
  const parsedTokens = getTitleTokens(parsedTitle);

  if (!existingTokens.size || !parsedTokens.size) {
    return false;
  }

  const existingNormalized = Array.from(existingTokens).join(" ");
  const parsedNormalized = Array.from(parsedTokens).join(" ");
  if (
    existingNormalized === parsedNormalized ||
    existingNormalized.includes(parsedNormalized) ||
    parsedNormalized.includes(existingNormalized)
  ) {
    return true;
  }

  const sharedTokens = Array.from(existingTokens).filter((token) => parsedTokens.has(token));
  const overlap = sharedTokens.length / Math.min(existingTokens.size, parsedTokens.size);

  return overlap >= 0.6;
}

function getTitleTokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      // Short words ("of", "xr") are noise, but short tokens with digits are what tell
      // models apart: "iPhone 15" vs "iPhone 16", "M4" vs "M5".
      .filter((token) => token.length >= 3 || /\d/.test(token)),
  );
}
