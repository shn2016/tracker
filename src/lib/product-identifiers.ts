import type { Product, SiteId } from "@/lib/domain";
import { getSiteMetadata } from "@/lib/sites/metadata";
import type { ParsedProduct } from "@/lib/sites/types";

export function normalizeParsedProductIdentifiers(
  site: SiteId,
  parsed: ParsedProduct,
  url: URL,
  html: string,
): ParsedProduct {
  if (site === "bunnings") {
    const itemNumber = extractBunningsItemNumber(
      parsed.sku,
      parsed.productId,
    );

    return {
      ...parsed,
      sku: itemNumber,
      productId: itemNumber,
    };
  }

  if (site === "chemist-warehouse") {
    const productId = extractChemistProductId(parsed.productId, parsed.sku, url.pathname, html);

    return {
      ...parsed,
      sku: parsed.sku ? cleanIdentifier(parsed.sku) : undefined,
      productId,
    };
  }

  const sku = parsed.sku ? cleanIdentifier(parsed.sku) : undefined;

  return {
    ...parsed,
    sku,
    productId: parsed.productId ? cleanIdentifier(parsed.productId) : sku,
  };
}

export function getProductLookupValue(product: Pick<Product, "site" | "sku" | "productId">): string | undefined {
  if (product.site === "chemist-warehouse") {
    return product.productId;
  }

  return product.sku ?? product.productId;
}

export function getProductLookupLabel(product: Pick<Product, "site">): string {
  return getSiteMetadata(product.site).identifierLabel;
}

export function productMatchesQuery(
  product: Pick<Product, "title" | "url" | "sku" | "productId" | "site">,
  query: string | undefined,
): boolean {
  const normalizedQuery = normalizeSearchToken(query);
  if (!normalizedQuery) {
    return true;
  }

  const candidates = [
    product.title,
    product.url,
    product.sku,
    product.productId,
    getProductLookupValue(product),
  ];

  return candidates.some((candidate) => normalizeSearchToken(candidate).includes(normalizedQuery));
}

export function cleanIdentifier(value: string): string {
  return value
    .replace(/\b(?:SKU|Product\s*ID|Product\s*Code|I\s*\/\s*N|Item\s*Number)\b\s*[:#-]?\s*/gi, "")
    .replace(/["']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractBunningsItemNumber(...candidates: Array<string | undefined>): string | undefined {
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    const itemNumber = candidate.match(/\bI\s*\/\s*N\s*[:#-]?\s*([0-9]{4,})\b/i)?.[1];
    if (itemNumber) {
      return itemNumber;
    }

    const cleaned = cleanIdentifier(candidate);
    if (/^[0-9]{4,}$/.test(cleaned)) {
      return cleaned;
    }
  }

  return undefined;
}

function extractChemistProductId(...candidates: Array<string | undefined>): string | undefined {
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    const explicitId =
      candidate.match(/\bProduct\s*ID\s*[:#-]?\s*([A-Z0-9-]{3,})\b/i)?.[1] ??
      candidate.match(/\bbuy\/([0-9]{3,})\b/i)?.[1];

    if (explicitId) {
      return explicitId;
    }

    const cleaned = cleanIdentifier(candidate);
    if (/^[A-Z0-9-]{3,}$/i.test(cleaned)) {
      return cleaned;
    }
  }

  return undefined;
}

function normalizeSearchToken(value: string | undefined): string {
  return cleanIdentifier(value ?? "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}
