import * as cheerio from "cheerio";

import { parseMoney } from "@/lib/money";
import type { ParsedProduct } from "@/lib/sites/types";

type JsonRecord = Record<string, unknown>;

type SelectorConfig = {
  title: string[];
  price: string[];
  image: string[];
  sku: string[];
  productId: string[];
};

type EmbeddedProduct = {
  title?: string;
  price?: number;
  currency?: string;
  imageUrl?: string;
  sku?: string;
  productId?: string;
};

const DEFAULT_SELECTORS: SelectorConfig = {
  title: ["h1", "[data-testid='product-title']", "[data-locator='product-title']"],
  price: [
    "[data-testid='price']",
    "[data-testid='product-price']",
    "[data-locator='product-price']",
    ".price",
    ".product-price",
  ],
  image: [
    "meta[property='og:image']",
    "img[data-testid='product-image']",
    "img[alt][src]",
  ],
  sku: ["[data-testid='sku']", "[data-locator='sku']", ".sku"],
  productId: [
    "meta[property='product:retailer_item_id']",
    "[data-testid='product-id']",
  ],
};

export function parseProductWithSelectors(
  html: string,
  pageUrl: URL,
  selectors: Partial<SelectorConfig> = {},
): ParsedProduct {
  const $ = cheerio.load(html);
  const config = mergeSelectors(selectors);
  const jsonLdProduct = getJsonLdProduct($);
  const offer = getFirstOffer(jsonLdProduct?.offers);
  const offerPrice = getUnambiguousOfferPrice(jsonLdProduct?.offers);
  const embeddedProduct = getEmbeddedProduct($, html);

  const title = firstNonEmpty([
    firstText($, config.title),
    stringValue(jsonLdProduct?.name),
    embeddedProduct?.title,
    metaContent($, "og:title"),
    $("title").first().text(),
  ]);

  const price = firstNumber([
    firstMoney($, config.price),
    offerPrice,
    parseMoney(offer?.lowPrice),
    embeddedProduct?.price,
    parseMoney(metaContent($, "product:price:amount")),
    parseMoney(metaContent($, "og:price:amount")),
  ]);

  const currency =
    stringValue(offer?.priceCurrency) ??
    stringValue(jsonLdProduct?.priceCurrency) ??
    embeddedProduct?.currency ??
    metaContent($, "product:price:currency") ??
    metaContent($, "og:price:currency") ??
    "AUD";

  const imageUrl = absolutizeUrl(
    firstNonEmpty([
      firstImage($, config.image),
      firstJsonImage(jsonLdProduct?.image),
      embeddedProduct?.imageUrl,
      metaContent($, "og:image"),
    ]),
    pageUrl,
  );

  const sku = firstNonEmpty([
    firstText($, config.sku),
    stringValue(jsonLdProduct?.sku),
    stringValue(jsonLdProduct?.mpn),
    embeddedProduct?.sku,
  ]);

  const productId = firstNonEmpty([
    firstText($, config.productId),
    metaContent($, "product:retailer_item_id"),
    stringValue(jsonLdProduct?.productID),
    embeddedProduct?.productId,
    sku,
  ]);

  if (!title) {
    throw new Error("Could not find a product title on this page.");
  }

  if (price === null) {
    throw new Error("Could not find a product price on this page.");
  }

  return {
    title: cleanTitle(title),
    price,
    currency,
    imageUrl,
    sku,
    productId,
  };
}

function mergeSelectors(selectors: Partial<SelectorConfig>): SelectorConfig {
  return {
    title: selectors.title ?? DEFAULT_SELECTORS.title,
    price: selectors.price ?? DEFAULT_SELECTORS.price,
    image: selectors.image ?? DEFAULT_SELECTORS.image,
    sku: selectors.sku ?? DEFAULT_SELECTORS.sku,
    productId: selectors.productId ?? DEFAULT_SELECTORS.productId,
  };
}

function firstText($: cheerio.CheerioAPI, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const text = $(selector).first().text().replace(/\s+/g, " ").trim();
    if (text) {
      return text;
    }
  }

  return undefined;
}

/**
 * The price from the first selector that matches an element on the page.
 *
 * Selectors are ordered most specific first. Once the specific price element exists,
 * a looser selector (like ".price") must not be tried: if the specific one is ambiguous
 * ("Was $45.99 Now $37.99"), the next match is often a related product's price.
 * Returning null lets the page's structured data decide instead.
 */
function firstMoney($: cheerio.CheerioAPI, selectors: string[]): number | null {
  for (const selector of selectors) {
    const element = $(selector).first();
    if (!element.length) {
      continue;
    }

    const candidates = [
      element.attr("content"),
      element.attr("data-price"),
      element.attr("value"),
      getPriceText($, element),
    ];

    for (const candidate of candidates) {
      const price = parseMoney(candidate);
      if (price !== null && price > 0) {
        return price;
      }
    }

    return null;
  }

  return null;
}

/**
 * Element text with superscript cents restored: `$37<sup>99</sup>` reads as "$3799"
 * as plain text, which would be recorded as $3,799.
 */
function getPriceText($: cheerio.CheerioAPI, element: ReturnType<cheerio.CheerioAPI>): string {
  const clone = element.clone();
  clone.find("sup").each((_, sup) => {
    const text = $(sup).text().trim();
    if (/^\d{2}$/.test(text)) {
      $(sup).replaceWith(`.${text}`);
    }
  });

  // "$37.<sup>99</sup>" would now read "$37..99".
  return clone.text().replace(/\.\s*\.(\d{2})/, ".$1");
}

function firstImage($: cheerio.CheerioAPI, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const element = $(selector).first();
    const image =
      element.attr("content") ??
      element.attr("src") ??
      element.attr("data-src") ??
      element.attr("data-original");

    if (image) {
      return image;
    }
  }

  return undefined;
}

function metaContent($: cheerio.CheerioAPI, property: string): string | undefined {
  return (
    $(`meta[property='${property}']`).attr("content") ??
    $(`meta[name='${property}']`).attr("content")
  );
}

function getEmbeddedProduct($: cheerio.CheerioAPI, html: string): EmbeddedProduct | undefined {
  const candidates = [
    getNextDataProduct($),
    getShopifyMetaProduct(html),
  ].filter((candidate): candidate is EmbeddedProduct => Boolean(candidate));

  if (!candidates.length) {
    return undefined;
  }

  return {
    title: firstNonEmpty(candidates.map((candidate) => candidate.title)),
    price: firstNumber(candidates.map((candidate) => candidate.price)) ?? undefined,
    currency: firstNonEmpty(candidates.map((candidate) => candidate.currency)),
    imageUrl: firstNonEmpty(candidates.map((candidate) => candidate.imageUrl)),
    sku: firstNonEmpty(candidates.map((candidate) => candidate.sku)),
    productId: firstNonEmpty(candidates.map((candidate) => candidate.productId)),
  };
}

function getNextDataProduct($: cheerio.CheerioAPI): EmbeddedProduct | undefined {
  const data = parseJson($("#__NEXT_DATA__").first().text());
  const pageProduct = getRecordPath(data, ["props", "pageProps", "product", "product"]);
  if (!pageProduct) {
    return undefined;
  }

  const variant = getPrimaryVariant(pageProduct);
  const attributes = Array.isArray(variant?.attributes) ? variant.attributes : [];
  const sku = stringValue(variant?.sku);
  const price = priceFromCents(getAttributeValue(attributes, "cwr-algolia-price"));
  const imageUrl = getFirstImageUrl(variant?.images) ?? getFirstImageUrl(pageProduct.images);

  return {
    title: stringValue(pageProduct.name),
    price: price ?? undefined,
    currency: "AUD",
    imageUrl,
    sku,
    productId: sku,
  };
}

function getShopifyMetaProduct(html: string): EmbeddedProduct | undefined {
  const meta = extractAssignedJson(html, "var meta =");
  const product = getShopifyProductRecord(meta);
  if (!product) {
    return undefined;
  }

  const variant = getFirstRecord(product.variants);
  const sku = stringValue(variant?.sku);

  return {
    title: splitVariantTitle(stringValue(variant?.name)),
    price: priceFromCents(variant?.price) ?? undefined,
    currency: "AUD",
    sku,
    productId: sku ?? stringValue(product.id),
  };
}

function getShopifyProductRecord(value: unknown): JsonRecord | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  // Only a product page's meta has a single `product`. A `products` list belongs to a
  // collection/search page (where removed products often redirect), and its first entry
  // is some other product, so it must never supply this product's title or price.
  return isRecord(value.product) ? value.product : undefined;
}

function getJsonLdProduct($: cheerio.CheerioAPI): JsonRecord | undefined {
  const products: JsonRecord[] = [];

  $("script[type='application/ld+json']").each((_, element) => {
    const raw = $(element).text();
    if (!raw.trim()) {
      return;
    }

    try {
      collectJsonLdProducts(JSON.parse(raw), products);
    } catch {
      // Broken JSON-LD should not stop selector-based parsing.
    }
  });

  return products[0];
}

function collectJsonLdProducts(value: unknown, products: JsonRecord[]): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectJsonLdProducts(item, products));
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  const graph = value["@graph"];
  if (Array.isArray(graph)) {
    graph.forEach((item) => collectJsonLdProducts(item, products));
  }

  if (hasType(value, "Product")) {
    products.push(value);
  }
}

function getFirstOffer(value: unknown): JsonRecord | undefined {
  if (Array.isArray(value)) {
    return value.find(isRecord);
  }

  if (isRecord(value)) {
    return value;
  }

  return undefined;
}

/**
 * The JSON-LD offer price, or null when the offers disagree (e.g. variants at different
 * prices): picking the first one would silently track whichever variant is listed first.
 */
function getUnambiguousOfferPrice(value: unknown): number | null {
  const offers = (Array.isArray(value) ? value : [value]).filter(isRecord);
  const prices = new Set(
    offers
      .map((offer) => parseMoney(offer.price))
      .filter((price): price is number => price !== null),
  );

  return prices.size === 1 ? prices.values().next().value ?? null : null;
}

function hasType(value: JsonRecord, expected: string): boolean {
  const type = value["@type"];

  if (Array.isArray(type)) {
    return type.some((entry) => entry === expected);
  }

  return type === expected;
}

function firstJsonImage(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    const image = value.find((entry) => typeof entry === "string");
    return typeof image === "string" ? image : undefined;
  }

  if (isRecord(value)) {
    return stringValue(value.url);
  }

  return undefined;
}

function parseJson(value: string): unknown {
  const trimmed = value.trim();
  if (!trimmed || !/^[{[]/.test(trimmed)) {
    return undefined;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

function extractAssignedJson(source: string, marker: string): unknown {
  const markerIndex = source.indexOf(marker);
  if (markerIndex === -1) {
    return undefined;
  }

  const objectStart = source.indexOf("{", markerIndex + marker.length);
  if (objectStart === -1) {
    return undefined;
  }

  const json = extractBalancedObject(source, objectStart);
  return json ? parseJson(json) : undefined;
}

function extractBalancedObject(source: string, startIndex: number): string | undefined {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = startIndex; index < source.length; index += 1) {
    const char = source[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
      continue;
    }

    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(startIndex, index + 1);
      }
    }
  }

  return undefined;
}

function getRecordPath(value: unknown, path: string[]): JsonRecord | undefined {
  let current = value;

  for (const segment of path) {
    if (!isRecord(current)) {
      return undefined;
    }

    current = current[segment];
  }

  return isRecord(current) ? current : undefined;
}

function getPrimaryVariant(product: JsonRecord): JsonRecord | undefined {
  if (!Array.isArray(product.variants)) {
    return undefined;
  }

  const variants = product.variants.filter(isRecord);
  return variants.find((variant) => variant.isPrimary === true) ?? variants[0];
}

function getFirstRecord(value: unknown): JsonRecord | undefined {
  return Array.isArray(value) ? value.find(isRecord) : undefined;
}

function getAttributeValue(attributes: unknown[], key: string): unknown {
  const attribute = attributes.find(
    (entry) => isRecord(entry) && stringValue(entry.key) === key,
  );

  return isRecord(attribute) ? attribute.value : undefined;
}

function getFirstImageUrl(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === "string") {
        return entry;
      }

      if (isRecord(entry)) {
        const url = stringValue(entry.url) ?? stringValue(entry.src);
        if (url) {
          return url;
        }
      }
    }
  }

  return undefined;
}

function priceFromCents(value: unknown): number | null {
  const numericValue = typeof value === "number" ? value : Number(stringValue(value));
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return null;
  }

  return numericValue >= 100 ? numericValue / 100 : numericValue;
}

function splitVariantTitle(value: string | undefined): string | undefined {
  return value?.replace(/\s+-\s+[^-]+$/, "").trim();
}

function firstNonEmpty(values: Array<string | undefined | null>): string | undefined {
  for (const value of values) {
    const normalized = value?.replace(/\s+/g, " ").trim();
    if (normalized) {
      return normalized;
    }
  }

  return undefined;
}

/** The first real price. $0 (placeholders, "call for price") is never one. */
function firstNumber(values: Array<number | null | undefined>): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }

  return null;
}

function absolutizeUrl(value: string | undefined, pageUrl: URL): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    return new URL(value, pageUrl).toString();
  } catch {
    return value;
  }
}

function cleanTitle(title: string): string {
  return title
    .replace(/\s+\|\s+.*$/, "")
    .replace(/\s+-\s+(Bunnings|JB Hi-Fi|Chemist Warehouse).*$/i, "")
    .trim();
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}
