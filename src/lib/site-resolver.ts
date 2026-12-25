import * as cheerio from "cheerio";

import type { SiteId } from "@/lib/domain";
import { type FetchHtml } from "@/lib/fetch-html";
import { cleanIdentifier } from "@/lib/product-identifiers";
import { getSiteMetadata } from "@/lib/sites/metadata";

type JsonRecord = Record<string, unknown>;
type SearchCandidate = {
  href: string;
  text: string;
};

const CHEMIST_ALGOLIA_APP_ID = "42NP1V2I98";
const CHEMIST_ALGOLIA_INDEX = "prod_cwr-cw-au_products_en";
const CHEMIST_ALGOLIA_SEARCH_API_KEY = "3ce54af79eae81a18144a7aa7ee10ec2";

export async function resolveProductUrlByIdentifier({
  site,
  identifier,
  fetchHtml,
}: {
  site: SiteId;
  identifier: string;
  fetchHtml: FetchHtml;
}): Promise<string> {
  const normalizedIdentifier = normalizeIdentifierForSite(site, identifier);

  if (site === "chemist-warehouse") {
    return resolveFromSearchPages({
      identifier: normalizedIdentifier,
      fetchHtml,
      searchUrls: [
        buildChemistAlgoliaSearchUrl(normalizedIdentifier),
        `https://www.chemistwarehouse.com.au/search?query=${encodeURIComponent(normalizedIdentifier)}`,
        `https://www.chemistwarehouse.com.au/search?searchtext=${encodeURIComponent(normalizedIdentifier)}`,
      ],
      baseUrl: "https://www.chemistwarehouse.com.au",
      isProductPath: (path) => path.startsWith("/buy/"),
      exactPatterns: [
        new RegExp(`\\bProduct\\s*ID\\s*[:#-]?\\s*${escapeRegExp(normalizedIdentifier)}\\b`, "i"),
        new RegExp(`\\bSKU\\s*[:#-]?\\s*${escapeRegExp(normalizedIdentifier)}\\b`, "i"),
        new RegExp(`\\b${escapeRegExp(normalizedIdentifier)}\\b`, "i"),
      ],
    });
  }

  if (site === "bunnings") {
    return resolveFromSearchPages({
      identifier: normalizedIdentifier,
      fetchHtml,
      searchUrls: [
        `https://www.bunnings.com.au/search?q=${encodeURIComponent(normalizedIdentifier)}`,
        `https://www.bunnings.com.au/search/products?q=${encodeURIComponent(normalizedIdentifier)}`,
      ],
      baseUrl: "https://www.bunnings.com.au",
      isProductPath: (path) => /_p[0-9]+$/i.test(path),
      exactPatterns: [
        new RegExp(`_p0*${escapeRegExp(normalizedIdentifier)}\\b`, "i"),
        new RegExp(`\\bI\\s*/\\s*N\\s*[:#-]?\\s*0*${escapeRegExp(normalizedIdentifier)}\\b`, "i"),
      ],
    });
  }

  return resolveFromSearchPages({
    identifier: normalizedIdentifier,
    fetchHtml,
    searchUrls: [
      `https://www.jbhifi.com.au/search?q=${encodeURIComponent(normalizedIdentifier)}&type=product`,
      `https://www.jbhifi.com.au/search?q=${encodeURIComponent(normalizedIdentifier)}`,
      `https://www.jbhifi.com.au/search?query=${encodeURIComponent(normalizedIdentifier)}`,
    ],
    baseUrl: "https://www.jbhifi.com.au",
    isProductPath: (path) => path.startsWith("/products/"),
    exactPatterns: [
      new RegExp(`\\bSKU\\s*[:#-]?\\s*${escapeRegExp(normalizedIdentifier)}\\b`, "i"),
      new RegExp(`\\b${escapeRegExp(normalizedIdentifier)}\\b`, "i"),
    ],
  });
}

function buildChemistAlgoliaSearchUrl(identifier: string): string {
  const params = new URLSearchParams({
    query: identifier,
    hitsPerPage: "8",
    "x-algolia-api-key": CHEMIST_ALGOLIA_SEARCH_API_KEY,
    "x-algolia-application-id": CHEMIST_ALGOLIA_APP_ID,
  });

  return `https://${CHEMIST_ALGOLIA_APP_ID}-dsn.algolia.net/1/indexes/${CHEMIST_ALGOLIA_INDEX}?${params.toString()}`;
}

function normalizeIdentifierForSite(site: SiteId, identifier: string): string {
  const cleaned = cleanIdentifier(identifier);

  if (!cleaned) {
    throw new Error(`${getSiteMetadata(site).identifierLabel} is required.`);
  }

  if (site === "bunnings") {
    const itemNumber = cleaned.match(/[0-9]{4,}/)?.[0];
    if (!itemNumber) {
      throw new Error("Bunnings I/N must include the numeric item number.");
    }

    return itemNumber;
  }

  return cleaned;
}

async function resolveFromSearchPages({
  identifier,
  fetchHtml,
  searchUrls,
  baseUrl,
  isProductPath,
  exactPatterns,
}: {
  identifier: string;
  fetchHtml: FetchHtml;
  searchUrls: string[];
  baseUrl: string;
  isProductPath(path: string): boolean;
  exactPatterns: RegExp[];
}): Promise<string> {
  const failures: string[] = [];

  for (const searchUrl of searchUrls) {
    try {
      const response = await fetchHtml(searchUrl);
      const resolved = findProductUrlInSearchResponse({
        response,
        baseUrl,
        isProductPath,
        exactPatterns,
      });

      if (resolved) {
        return resolved;
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }

  const detail = failures.length ? ` Last error: ${failures.at(-1)}` : "";
  throw new Error(`Could not resolve ${identifier} to a product page.${detail}`);
}

function findProductUrlInSearchResponse({
  response,
  baseUrl,
  isProductPath,
  exactPatterns,
}: {
  response: string;
  baseUrl: string;
  isProductPath(path: string): boolean;
  exactPatterns: RegExp[];
}): string | undefined {
  const $ = cheerio.load(response);
  const candidates: SearchCandidate[] = [];
  const seen = new Set<string>();

  $("a[href]").each((_, element) => {
    const href = $(element).attr("href");
    if (!href) {
      return;
    }

    addCandidate({
      candidates,
      seen,
      href,
      baseUrl,
      isProductPath,
      text: [href, $(element).text(), $(element).parent().text()].join(" "),
    });
  });

  for (const value of getEmbeddedSearchJson(response, $)) {
    collectJsonCandidates({
      value,
      candidates,
      seen,
      baseUrl,
      isProductPath,
    });
  }

  const exactMatch = candidates.find((candidate) =>
    exactPatterns.some((pattern) => pattern.test(candidate.href) || pattern.test(candidate.text)),
  );

  if (exactMatch) {
    return exactMatch.href;
  }

  return candidates.length === 1 ? candidates[0].href : undefined;
}

function addCandidate({
  candidates,
  seen,
  href,
  text,
  baseUrl,
  isProductPath,
}: {
  candidates: SearchCandidate[];
  seen: Set<string>;
  href: string;
  text: string;
  baseUrl: string;
  isProductPath(path: string): boolean;
}): void {
  const absoluteUrl = toAbsoluteUrl(href, baseUrl);
  if (!absoluteUrl || seen.has(absoluteUrl)) {
    return;
  }

  const path = new URL(absoluteUrl).pathname;
  if (!isProductPath(path)) {
    return;
  }

  seen.add(absoluteUrl);
  candidates.push({
    href: absoluteUrl,
    text,
  });
}

function getEmbeddedSearchJson(response: string, $: cheerio.CheerioAPI): unknown[] {
  return [
    parseJson(response),
    parseJson($("#__NEXT_DATA__").first().text()),
    extractAssignedJson(response, "var meta ="),
  ].filter((value) => value !== undefined);
}

function collectJsonCandidates({
  value,
  candidates,
  seen,
  baseUrl,
  isProductPath,
}: {
  value: unknown;
  candidates: SearchCandidate[];
  seen: Set<string>;
  baseUrl: string;
  isProductPath(path: string): boolean;
}): void {
  if (Array.isArray(value)) {
    value.forEach((entry) =>
      collectJsonCandidates({
        value: entry,
        candidates,
        seen,
        baseUrl,
        isProductPath,
      }),
    );
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  const href = getProductHrefFromJsonRecord(value, baseUrl);
  if (href) {
    addCandidate({
      candidates,
      seen,
      href,
      baseUrl,
      isProductPath,
      text: summarizeJsonRecord(value),
    });
  }

  Object.values(value).forEach((entry) => {
    if (isRecord(entry) || Array.isArray(entry)) {
      collectJsonCandidates({
        value: entry,
        candidates,
        seen,
        baseUrl,
        isProductPath,
      });
    }
  });
}

function getProductHrefFromJsonRecord(value: JsonRecord, baseUrl: string): string | undefined {
  const explicitUrl = stringValue(value.url) ?? stringValue(value.href);
  if (explicitUrl) {
    return explicitUrl;
  }

  const handle = stringValue(value.handle);
  if (handle) {
    return `/products/${handle}`;
  }

  const slug = getLocalizedString(value.slug);
  if (slug && new URL(baseUrl).hostname.includes("chemistwarehouse.com.au")) {
    return `/buy/${slug}`;
  }

  return undefined;
}

function summarizeJsonRecord(value: JsonRecord): string {
  const parts = [
    stringValue(value.sku),
    stringValue(value.productId),
    stringValue(value.productID),
    stringValue(value.id),
    getLocalizedString(value.name),
    getLocalizedString(value.title),
    getLocalizedString(value.slug),
    stringValue(value.handle),
  ];

  const variants = value.variants;
  if (Array.isArray(variants)) {
    variants.forEach((variant) => {
      if (isRecord(variant)) {
        parts.push(stringValue(variant.sku), stringValue(variant.id), stringValue(variant.name));
      }
    });
  }

  return parts.filter(Boolean).join(" ");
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

function toAbsoluteUrl(href: string, baseUrl: string): string | undefined {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return undefined;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getLocalizedString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (isRecord(value)) {
    return stringValue(value.en) ?? stringValue(value["en-AU"]) ?? stringValue(value.default);
  }

  return undefined;
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}
