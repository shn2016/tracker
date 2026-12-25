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
  site: SiteId;
  sku?: string;
  title: string;
};

type CompetitorCandidate = {
  href: string;
  price: number | null;
  score: number;
  title: string;
};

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
  site,
  sku,
  title,
}: CompetitorLookupInput): Promise<CompetitorOffer[]> {
  const competitors = COMPETITORS_BY_SITE[site];
  if (!competitors.length) {
    return [];
  }

  const queries = buildCompetitorQueries({ productId, sku, title });

  return Promise.all(
    competitors.map((competitor) =>
      lookupCompetitorOffer({
        checkedAt,
        competitor,
        fetchHtml,
        queries,
        sourceTitle: title,
      }),
    ),
  );
}

async function lookupCompetitorOffer({
  checkedAt,
  competitor,
  fetchHtml,
  queries,
  sourceTitle,
}: {
  checkedAt: string;
  competitor: CompetitorConfig;
  fetchHtml: FetchHtml;
  queries: string[];
  sourceTitle: string;
}): Promise<CompetitorOffer> {
  let firstError: unknown;

  for (const query of queries) {
    for (const searchUrl of competitor.searchUrls(query)) {
      try {
        const html = await fetchHtml(searchUrl);
        const candidate = findBestCompetitorCandidate({
          competitor,
          html,
          sourceTitle,
        }) ?? parseCompetitorProductPage({
          competitor,
          html,
          sourceTitle,
          url: searchUrl,
        });

        if (!candidate) {
          continue;
        }

        if (candidate.price !== null) {
          return createFoundOffer({ candidate, checkedAt, competitor });
        }

        try {
          const productHtml = await fetchHtml(candidate.href);
          const productCandidate = findBestCompetitorCandidate({
            competitor,
            html: productHtml,
            sourceTitle,
          }) ?? parseCompetitorProductPage({
            competitor,
            html: productHtml,
            sourceTitle,
            url: candidate.href,
          });

          if (productCandidate?.price !== null && productCandidate?.price !== undefined) {
            return createFoundOffer({
              candidate: productCandidate,
              checkedAt,
              competitor,
            });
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
    return {
      checkedAt,
      currency: "AUD",
      error: firstError instanceof Error ? firstError.message : String(firstError),
      retailerId: competitor.id,
      retailerLabel: competitor.label,
      status: "error",
    };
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
  sourceTitle,
}: {
  competitor: CompetitorConfig;
  html: string;
  sourceTitle: string;
}): CompetitorCandidate | undefined {
  const $ = cheerio.load(html);
  const sourceTokens = getTitleTokens(sourceTitle);
  const sourceModel = extractModelNumber(sourceTitle);
  const candidates: CompetitorCandidate[] = [
    ...parseJsonLdCandidates($, competitor, sourceTokens, sourceModel),
  ];

  $("a[href]").each((_, element) => {
    const href = resolveCompetitorHref($(element).attr("href"), competitor.baseUrl);
    if (!href || isLowValueHref(href)) {
      return;
    }

    const card = $(element).closest(
      "article, li, [data-testid*='product'], [class*='product']",
    );
    const textSource = card.length ? card.text() : $(element).parent().text();
    const title = normalizeText($(element).text()) || normalizeText(textSource);
    if (!title || !hasUsefulTitleOverlap(title, sourceTokens)) {
      return;
    }

    candidates.push({
      href,
      price: parseMoney(textSource),
      score: scoreCandidateTitle(title, sourceTokens, sourceModel),
      title,
    });
  });

  return candidates
    .filter((candidate) => candidate.score >= getMinimumCandidateScore(sourceTokens, sourceModel))
    .sort((a, b) => b.score - a.score || Number(b.price !== null) - Number(a.price !== null))[0];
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

function parseCompetitorProductPage({
  competitor,
  html,
  sourceTitle,
  url,
}: {
  competitor: CompetitorConfig;
  html: string;
  sourceTitle: string;
  url: string;
}): CompetitorCandidate | undefined {
  const $ = cheerio.load(html);
  const sourceTokens = getTitleTokens(sourceTitle);
  const sourceModel = extractModelNumber(sourceTitle);
  const title =
    normalizeText($("h1").first().text()) ||
    normalizeText($("meta[property='og:title']").attr("content") ?? "") ||
    normalizeText($("title").first().text()) ||
    sourceTitle;
  const price =
    parseStructuredProductPrice($, html) ??
    parseMoney(
      $("[itemprop='price'], [class*='price'], [data-price], [data-price-amount]").first().text(),
    ) ??
    parseMoney($("body").text());
  const canonicalUrl =
    $("link[rel='canonical']").attr("href") ??
    $("meta[property='og:url']").attr("content") ??
    url;
  const score = scoreCandidateTitle(title, sourceTokens, sourceModel);

  if (price === null || score < getMinimumCandidateScore(sourceTokens, sourceModel)) {
    return undefined;
  }

  return {
    href: absolutizeUrl(canonicalUrl, competitor.baseUrl) ?? url,
    price,
    score,
    title,
  };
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

function hasUsefulTitleOverlap(title: string, sourceTokens: Set<string>): boolean {
  const candidateTokens = getTitleTokens(title);
  if (!candidateTokens.size || !sourceTokens.size) {
    return false;
  }

  const shared = Array.from(candidateTokens).filter((token) => sourceTokens.has(token));
  return shared.length >= Math.min(2, sourceTokens.size);
}

function parseJsonLdCandidates(
  $: cheerio.CheerioAPI,
  competitor: CompetitorConfig,
  sourceTokens: Set<string>,
  sourceModel?: string,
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
        sourceModel,
        sourceTokens,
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
    sourceModel?: string;
    sourceTokens: Set<string>;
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
  if (!title || !href || !hasUsefulTitleOverlap(title, context.sourceTokens)) {
    return;
  }

  context.candidates.push({
    href,
    price: parseJsonLdOfferPrice(value.offers),
    score: scoreCandidateTitle(title, context.sourceTokens, context.sourceModel),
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

function scoreCandidateTitle(
  title: string,
  sourceTokens: Set<string>,
  sourceModel?: string,
): number {
  const candidateTokens = getTitleTokens(title);
  const sharedTokenCount = Array.from(candidateTokens).filter((token) =>
    sourceTokens.has(token),
  ).length;
  const normalizedTitle = normalizeIdentifier(title);
  const normalizedModel = sourceModel ? normalizeIdentifier(sourceModel) : undefined;
  const modelBonus = normalizedModel && normalizedTitle.includes(normalizedModel) ? 10 : 0;

  return sharedTokenCount + modelBonus;
}

function getMinimumCandidateScore(sourceTokens: Set<string>, sourceModel?: string): number {
  return sourceModel ? 10 : Math.min(2, sourceTokens.size);
}

function getTitleTokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((token) => token.length >= 3),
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

function isLowValueHref(href: string): boolean {
  return /\/(?:cart|checkout|account|login|search)(?:[/?#]|$)/i.test(new URL(href).pathname);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
