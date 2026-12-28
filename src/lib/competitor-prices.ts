import * as cheerio from "cheerio";

import type { CompetitorOffer, SiteId } from "@/lib/domain";
import type { FetchHtml } from "@/lib/fetch-html";
import { parseMoney } from "@/lib/money";

type CompetitorConfig = {
  baseUrl: string;
  id: string;
  label: string;
  searchUrls(query: string): string[];
};

type CompetitorLookupInput = {
  checkedAt: string;
  fetchHtml: FetchHtml;
  productId?: string;
  /** The tracked product's own price, used to reject implausible competitor prices. */
  referencePrice?: number;
  site: SiteId;
  sku?: string;
  /** Per-retailer time limit. A slow retailer becomes an error; the others still count. */
  timeoutMs?: number;
  title: string;
};

type CompetitorCandidate = {
  href: string;
  price: number | null;
  score: number;
  title: string;
};

/** What we know about the tracked product, for deciding whether a listing is the same item. */
type SourceProfile = {
  model?: string;
  specs: Set<string>;
  tokens: Set<string>;
};

// A competitor's price for the *same* product is never a quarter or less of ours, or
// four times or more. Outside that range we've almost certainly matched an accessory, a
// part, a bundle, or a stray number on the page.
const MIN_PLAUSIBLE_PRICE_RATIO = 0.25;
const MAX_PLAUSIBLE_PRICE_RATIO = 4;

const COMPETITORS_BY_SITE: Record<SiteId, CompetitorConfig[]> = {
  bunnings: [
    {
      baseUrl: "https://www.totaltools.com.au",
      id: "total-tools",
      label: "Total Tools",
      searchUrls: (query) => [
        `https://www.totaltools.com.au/catalogsearch/result/?q=${encodeURIComponent(query)}`,
        buildBingSiteSearchUrl("www.totaltools.com.au", query),
      ],
    },
    {
      baseUrl: "https://toolkitdepot.com.au",
      id: "tool-kit-depot",
      label: "Tool Kit Depot",
      searchUrls: (query) => [
        `https://toolkitdepot.com.au/search.php?search_query=${encodeURIComponent(query)}`,
        buildBingSiteSearchUrl("toolkitdepot.com.au", query),
      ],
    },
    {
      baseUrl: "https://sydneytools.com.au",
      id: "sydney-tools",
      label: "Sydney Tools",
      searchUrls: (query) => [
        `https://sydneytools.com.au/search?query=${encodeURIComponent(query)}`,
        buildBingSiteSearchUrl("sydneytools.com.au", query),
      ],
    },
  ],
  "chemist-warehouse": [],
  "jb-hi-fi": [
    {
      baseUrl: "https://www.thegoodguys.com.au",
      id: "the-good-guys",
      label: "The Good Guys",
      searchUrls: (query) => [
        `https://www.thegoodguys.com.au/search?text=${encodeURIComponent(query)}`,
        buildBingSiteSearchUrl("www.thegoodguys.com.au", query),
      ],
    },
    {
      baseUrl: "https://www.binglee.com.au",
      id: "bing-lee",
      label: "Bing Lee",
      searchUrls: (query) => [
        `https://www.binglee.com.au/search?q=${encodeURIComponent(query)}`,
        buildBingSiteSearchUrl("www.binglee.com.au", query),
      ],
    },
  ],
};

export function getCompetitorsForSite(site: SiteId): Array<Pick<CompetitorConfig, "id" | "label">> {
  return COMPETITORS_BY_SITE[site].map(({ id, label }) => ({ id, label }));
}

export async function lookupCompetitorOffers({
  checkedAt,
  fetchHtml,
  productId,
  referencePrice,
  site,
  sku,
  timeoutMs,
  title,
}: CompetitorLookupInput): Promise<CompetitorOffer[]> {
  const competitors = COMPETITORS_BY_SITE[site];
  if (!competitors.length) {
    return [];
  }

  const queries = buildCompetitorQueries({ productId, sku, title });
  const source = buildSourceProfile(title);

  // Each retailer gets its own time limit, so one slow site can't discard the results
  // of the others (previously one shared limit threw every result away).
  return Promise.all(
    competitors.map((competitor) => {
      const lookup = lookupCompetitorOffer({
        checkedAt,
        competitor,
        fetchHtml,
        queries,
        referencePrice,
        source,
      });

      return timeoutMs
        ? resolveWithin(lookup, timeoutMs, () =>
            createErrorOffer({
              checkedAt,
              competitor,
              message: `Timed out after ${Math.round(timeoutMs / 100) / 10}s.`,
            }),
          )
        : lookup;
    }),
  );
}

async function lookupCompetitorOffer({
  checkedAt,
  competitor,
  fetchHtml,
  queries,
  referencePrice,
  source,
}: {
  checkedAt: string;
  competitor: CompetitorConfig;
  fetchHtml: FetchHtml;
  queries: string[];
  referencePrice?: number;
  source: SourceProfile;
}): Promise<CompetitorOffer> {
  let firstError: unknown;
  const isAcceptablePrice = (price: number | null): price is number =>
    price !== null && isPlausiblePrice(price, referencePrice);

  for (const query of queries) {
    for (const searchUrl of competitor.searchUrls(query)) {
      try {
        const html = await fetchHtml(searchUrl);
        // A retailer's own search sometimes redirects straight to the product, so its
        // page may itself be the product. A web search results page never is: it echoes
        // the query (so its title "matches") and is full of unrelated prices.
        const candidate =
          findBestCompetitorCandidate({ competitor, html, source }) ??
          (isWebSearchUrl(searchUrl)
            ? undefined
            : parseCompetitorProductPage({
                competitor,
                html,
                requireProductEvidence: true,
                source,
                url: searchUrl,
              }));

        if (!candidate) {
          continue;
        }

        if (isAcceptablePrice(candidate.price)) {
          return createFoundOffer({ candidate, checkedAt, competitor });
        }

        // No usable price on the listing (missing, ambiguous like "Was $X Now $Y", or
        // implausible): read the product page itself.
        if (candidate.href === searchUrl) {
          continue;
        }

        try {
          const productHtml = await fetchHtml(candidate.href);
          const productCandidate = parseCompetitorProductPage({
            competitor,
            html: productHtml,
            source,
            url: candidate.href,
          });

          if (productCandidate && isAcceptablePrice(productCandidate.price)) {
            return createFoundOffer({ candidate: productCandidate, checkedAt, competitor });
          }
        } catch (error) {
          firstError ??= error;
        }
      } catch (error) {
        firstError ??= error;
      }
    }
  }

  if (firstError) {
    return createErrorOffer({
      checkedAt,
      competitor,
      message: firstError instanceof Error ? firstError.message : String(firstError),
    });
  }

  return {
    checkedAt,
    currency: "AUD",
    retailerId: competitor.id,
    retailerLabel: competitor.label,
    status: "not-found",
  };
}

function findBestCompetitorCandidate({
  competitor,
  html,
  source,
}: {
  competitor: CompetitorConfig;
  html: string;
  source: SourceProfile;
}): CompetitorCandidate | undefined {
  const $ = cheerio.load(html);
  const candidates: CompetitorCandidate[] = [...parseJsonLdCandidates($, competitor, source)];

  $("a[href]").each((_, element) => {
    const anchor = $(element);
    const href = resolveCompetitorHref(anchor.attr("href"), competitor.baseUrl);
    if (!href || isLowValueHref(href)) {
      return;
    }

    const card = anchor.closest("article, li, [data-testid*='product'], [class*='product']");
    const textSource = card.length ? card.text() : anchor.parent().text();
    // Prefer what names *this link*. Falling back to the whole card's text gave titles
    // like "New Was: $2999.00 Now: $2279.00 Sale Login…", and let a brand-logo link
    // inherit the product's name.
    const title =
      normalizeText(anchor.text()) ||
      normalizeText(anchor.attr("title") ?? "") ||
      normalizeText(anchor.find("img[alt]").first().attr("alt") ?? "") ||
      normalizeText(card.find("h2, h3, h4, [class*='title'], [class*='name']").first().text());
    if (!title || !isSameProduct(title, source)) {
      return;
    }

    candidates.push({
      href,
      price: parseMoney(textSource),
      score: scoreCandidateTitle(title, source),
      title,
    });
  });

  return candidates.sort(
    (a, b) => b.score - a.score || Number(b.price !== null) - Number(a.price !== null),
  )[0];
}

function createFoundOffer({
  candidate,
  checkedAt,
  competitor,
}: {
  candidate: CompetitorCandidate;
  checkedAt: string;
  competitor: CompetitorConfig;
}): CompetitorOffer {
  return {
    checkedAt,
    currency: "AUD",
    price: candidate.price ?? undefined,
    retailerId: competitor.id,
    retailerLabel: competitor.label,
    status: "found",
    title: candidate.title,
    url: candidate.href,
  };
}

function createErrorOffer({
  checkedAt,
  competitor,
  message,
}: {
  checkedAt: string;
  competitor: CompetitorConfig;
  message: string;
}): CompetitorOffer {
  return {
    checkedAt,
    currency: "AUD",
    error: message,
    retailerId: competitor.id,
    retailerLabel: competitor.label,
    status: "error",
  };
}

function parseCompetitorProductPage({
  competitor,
  html,
  requireProductEvidence = false,
  source,
  url,
}: {
  competitor: CompetitorConfig;
  html: string;
  /** Set when the page might not be a product page at all (e.g. a search page). */
  requireProductEvidence?: boolean;
  source: SourceProfile;
  url: string;
}): CompetitorCandidate | undefined {
  const $ = cheerio.load(html);
  if (requireProductEvidence && !hasProductEvidence($)) {
    return undefined;
  }

  const title =
    normalizeText($("h1").first().text()) ||
    normalizeText($("meta[property='og:title']").attr("content") ?? "") ||
    normalizeText($("title").first().text());
  if (!title || !isSameProduct(title, source)) {
    return undefined;
  }

  // No whole-<body> fallback: the first amount anywhere on a page is as likely to be
  // a shipping threshold or a related product as this product's price.
  const price =
    parseStructuredProductPrice($, html) ??
    parseMoney(
      $("[itemprop='price'], [class*='price'], [data-price], [data-price-amount]").first().text(),
    );
  if (price === null) {
    return undefined;
  }

  // The offer URL must be on the competitor's site. Never fall back to whatever URL was
  // fetched: that is how a bing.com search URL ended up stored as an "offer".
  const href =
    absolutizeUrl($("link[rel='canonical']").attr("href"), competitor.baseUrl) ??
    absolutizeUrl($("meta[property='og:url']").attr("content"), competitor.baseUrl) ??
    absolutizeUrl(url, competitor.baseUrl);
  if (!href) {
    return undefined;
  }

  return { href, price, score: scoreCandidateTitle(title, source), title };
}

function hasProductEvidence($: cheerio.CheerioAPI): boolean {
  if (
    $("meta[property='og:type']").attr("content")?.toLowerCase() === "product" ||
    $("meta[property='product:price:amount'], [itemprop='price']").length > 0
  ) {
    return true;
  }

  let found = false;
  $("script[type='application/ld+json']").each((_, element) => {
    found ||= /"@type"\s*:\s*"Product"/i.test($(element).html() ?? "");
  });
  return found;
}

function buildCompetitorQueries({
  productId,
  sku,
  title,
}: {
  productId?: string;
  sku?: string;
  title: string;
}): string[] {
  const modelNumber = extractModelNumber(title);
  return uniqueValues([
    modelNumber,
    shouldUseRetailerIdentifier(sku) ? sku : undefined,
    shouldUseRetailerIdentifier(productId) ? productId : undefined,
    title,
  ]);
}

function extractModelNumber(title: string): string | undefined {
  return title.match(/\b[A-Z]{2,}[A-Z0-9-]{4,}\b/)?.[0];
}

function buildSourceProfile(title: string): SourceProfile {
  return {
    model: extractModelNumber(title),
    specs: getSpecTokens(title),
    tokens: getTitleTokens(title),
  };
}

/**
 * Whether a competitor's listing title describes the tracked product.
 *
 * With a model number (e.g. DCZ801P3-XE) the title must contain it. Without one, the
 * title must share enough words *and* every specification from ours: tokens with digits
 * such as "m4", "14", "1tb", "18v", "16". Words alone matched "MacBook Pro M4 Pro" to an
 * M5 model, because short tokens like "m4"/"m5" were ignored.
 */
function isSameProduct(title: string, source: SourceProfile): boolean {
  if (source.model) {
    return normalizeIdentifier(title).includes(normalizeIdentifier(source.model));
  }

  const tokens = getTitleTokens(title);
  const shared = Array.from(tokens).filter((token) => source.tokens.has(token)).length;
  if (shared < Math.min(2, source.tokens.size)) {
    return false;
  }

  const candidateSpecs = getSpecTokens(title);
  return Array.from(source.specs).every((spec) => candidateSpecs.has(spec));
}

function parseJsonLdCandidates(
  $: cheerio.CheerioAPI,
  competitor: CompetitorConfig,
  source: SourceProfile,
): CompetitorCandidate[] {
  const candidates: CompetitorCandidate[] = [];

  $("script[type='application/ld+json']").each((_, element) => {
    const raw = $(element).html();
    if (!raw) {
      return;
    }

    try {
      collectJsonLdCandidates(JSON.parse(decodeHtmlEntities(raw)), {
        candidates,
        competitor,
        source,
      });
    } catch {
      // Retail pages often contain third-party JSON-LD fragments. Ignore malformed blocks.
    }
  });

  return candidates;
}

function collectJsonLdCandidates(
  value: unknown,
  context: {
    candidates: CompetitorCandidate[];
    competitor: CompetitorConfig;
    source: SourceProfile;
  },
): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectJsonLdCandidates(item, context));
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  if (Array.isArray(value["@graph"])) {
    collectJsonLdCandidates(value["@graph"], context);
  }

  if (Array.isArray(value.itemListElement)) {
    collectJsonLdCandidates(value.itemListElement, context);
  }

  if (isRecord(value.item)) {
    collectJsonLdCandidates(value.item, context);
  }

  const type = String(value["@type"] ?? "").toLowerCase();
  if (type !== "product") {
    return;
  }

  const title = normalizeText(String(value.name ?? ""));
  const href = absolutizeUrl(
    typeof value.url === "string" ? value.url : undefined,
    context.competitor.baseUrl,
  );
  if (!title || !href || !isSameProduct(title, context.source)) {
    return;
  }

  context.candidates.push({
    href,
    price: parseJsonLdOfferPrice(value.offers),
    score: scoreCandidateTitle(title, context.source),
    title,
  });
}

function parseJsonLdOfferPrice(value: unknown): number | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const price = parseJsonLdOfferPrice(item);
      if (price !== null) {
        return price;
      }
    }

    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  if (typeof value.price === "number") {
    return value.price;
  }

  if (typeof value.price === "string") {
    const price = parseMoney(value.price) ?? Number(value.price);
    return Number.isFinite(price) ? price : null;
  }

  return null;
}

function scoreCandidateTitle(title: string, source: SourceProfile): number {
  const candidateTokens = getTitleTokens(title);
  const sharedTokenCount = Array.from(candidateTokens).filter((token) =>
    source.tokens.has(token),
  ).length;
  const modelBonus =
    source.model && normalizeIdentifier(title).includes(normalizeIdentifier(source.model))
      ? 10
      : 0;

  return sharedTokenCount + modelBonus;
}

function isPlausiblePrice(price: number, referencePrice: number | undefined): boolean {
  if (!(price > 0)) {
    return false;
  }

  if (!referencePrice || !(referencePrice > 0)) {
    return true;
  }

  const ratio = price / referencePrice;
  return ratio > MIN_PLAUSIBLE_PRICE_RATIO && ratio < MAX_PLAUSIBLE_PRICE_RATIO;
}

/** "5.0Ah" and "5Ah" are the same spec; retailers write both. */
function normalizeTitleForTokens(title: string): string {
  return title.toLowerCase().replace(/(\d)\.0+(?=[a-z]|\b)/g, "$1");
}

function getTitleTokens(title: string): Set<string> {
  return new Set(
    normalizeTitleForTokens(title)
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((token) => token.length >= 3),
  );
}

/**
 * Tokens that state a specification: anything with a digit ("m4", "14", "1tb", "18v",
 * "16"). Four-digit years are excluded, since listings often omit "[2025]".
 */
function getSpecTokens(title: string): Set<string> {
  return new Set(
    normalizeTitleForTokens(title)
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((token) => /\d/.test(token) && !/^(?:19|20)\d{2}$/.test(token)),
  );
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeIdentifier(value: string): string {
  return value.replace(/[^a-z0-9]+/gi, "").toLowerCase();
}

function shouldUseRetailerIdentifier(value: string | undefined): value is string {
  return Boolean(value && /[a-z]/i.test(value));
}

function uniqueValues(values: Array<string | undefined>): string[] {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
}

function buildBingSiteSearchUrl(host: string, query: string): string {
  return `https://www.bing.com/search?q=${encodeURIComponent(`site:${host} ${query}`)}`;
}

function isWebSearchUrl(value: string): boolean {
  const hostname = new URL(value).hostname.replace(/^www\./, "");
  return hostname.endsWith("bing.com") || hostname.endsWith("google.com");
}

async function resolveWithin<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout: () => T,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timeout = setTimeout(() => resolve(onTimeout()), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, "\"")
    .replace(/&#x3D;/gi, "=")
    .replace(/&amp;/g, "&");
}

function parseStructuredProductPrice($: cheerio.CheerioAPI, html: string): number | null {
  const metaSelectors = [
    "meta[property='product:price:amount']",
    "meta[property='og:price:amount']",
    "meta[itemprop='price']",
  ];

  for (const selector of metaSelectors) {
    const value = $(selector).attr("content");
    const price = parsePriceValue(value);
    if (price !== null) {
      return price;
    }
  }

  const dataPrice = $("[data-price-amount]").first().attr("data-price-amount");
  const parsedDataPrice = parsePriceValue(dataPrice);
  if (parsedDataPrice !== null) {
    return parsedDataPrice;
  }

  return parseEmbeddedPrice(html);
}

function parseEmbeddedPrice(html: string): number | null {
  const patterns = [
    /"sale_price_with_tax"\s*:\s*\{[^{}]*"value"\s*:\s*(\d+(?:\.\d+)?)/i,
    /"with_tax"\s*:\s*\{[^{}]*"value"\s*:\s*(\d+(?:\.\d+)?)/i,
    /"price"\s*:\s*(\d+(?:\.\d+)?)/i,
  ];

  for (const pattern of patterns) {
    const value = pattern.exec(html)?.[1];
    const price = parsePriceValue(value);
    if (price !== null) {
      return price;
    }
  }

  return null;
}

function parsePriceValue(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const parsed = parseMoney(value) ?? Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveCompetitorHref(value: string | undefined, baseUrl: string): string | undefined {
  const searchResultUrl = extractSearchResultUrl(value);
  if (searchResultUrl) {
    return absolutizeUrl(searchResultUrl, baseUrl);
  }

  return absolutizeUrl(value, baseUrl);
}

function extractSearchResultUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  let url: URL;
  try {
    url = new URL(value, "https://www.bing.com");
  } catch {
    return undefined;
  }

  const hostname = url.hostname.replace(/^www\./, "");

  if (hostname.endsWith("bing.com")) {
    const encodedUrl = url.searchParams.get("u");
    const decodedUrl = decodeBingResultUrl(encodedUrl);
    if (decodedUrl) {
      return decodedUrl;
    }
  }

  if (hostname.endsWith("google.com")) {
    const resultUrl = url.searchParams.get("q") ?? url.searchParams.get("url");
    if (resultUrl?.startsWith("http")) {
      return resultUrl;
    }
  }

  return undefined;
}

function decodeBingResultUrl(value: string | null): string | undefined {
  if (!value) {
    return undefined;
  }

  if (value.startsWith("http")) {
    return value;
  }

  const normalized = value.startsWith("a1") ? value.slice(2) : value;
  try {
    const decoded = Buffer.from(toBase64(normalized), "base64").toString("utf8");
    return decoded.startsWith("http") ? decoded : undefined;
  } catch {
    return undefined;
  }
}

function toBase64(value: string): string {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padding = base64.length % 4;
  return padding ? `${base64}${"=".repeat(4 - padding)}` : base64;
}

function absolutizeUrl(value: string | undefined, baseUrl: string): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    const base = new URL(baseUrl);
    const duplicatedBase = `${base.origin}${base.origin}`;
    const normalizedValue = value.startsWith(duplicatedBase)
      ? value.slice(base.origin.length)
      : value;
    const url = new URL(normalizedValue, baseUrl);
    if (url.hostname !== base.hostname && !url.hostname.endsWith(`.${base.hostname}`)) {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}

/** Links that can't be a product page: account/cart/search, and brand or category listings. */
function isLowValueHref(href: string): boolean {
  const pathname = new URL(href).pathname;
  return (
    /\/(?:cart|checkout|account|login|search)(?:[/?#]|$)/i.test(pathname) ||
    /^\/(?:brands?|categor(?:y|ies))(?:\/|$)/i.test(pathname)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
