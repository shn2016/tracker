import { z } from "zod";

import {
  type CheckCadence,
  type CompetitorOffer,
  type DashboardProduct,
  type NotificationEvent,
  type PriceHistory,
  type Product,
  type SiteId,
} from "@/lib/domain";
import { lookupCompetitorOffers } from "@/lib/competitor-prices";
import { isProductDue } from "@/lib/due-products";
import { type FetchHtml, fetchProductHtml } from "@/lib/fetch-html";
import type { TrackerStore } from "@/lib/local-store";
import { formatCurrency, roundPrice } from "@/lib/money";
import {
  cleanIdentifier,
  getProductLookupValue,
  productMatchesQuery,
} from "@/lib/product-identifiers";
import {
  compareDashboardProducts,
  DEFAULT_PRODUCT_SORT,
  type ProductSort,
} from "@/lib/product-sort";
import { resolveProductUrlByIdentifier } from "@/lib/site-resolver";
import { parseProductPage } from "@/lib/sites/registry";
import { canonicalizeProductUrl } from "@/lib/url";
import { assertSafeRetailerProductUrl } from "@/lib/url-safety";

const addProductSchema = z.object({
  url: z.string().trim().min(1),
  targetPrice: z.number().positive().optional(),
  /**
   * When the URL is already tracked but now shows a different product (renamed or
   * replaced by the retailer), track the new product in its place and start its
   * history fresh. Without this, such a re-add is refused.
   */
  replaceExisting: z.boolean().optional(),
});

const addProductByIdentifierSchema = z.object({
  site: z.enum(["bunnings", "jb-hi-fi", "chemist-warehouse"]),
  identifier: z.string().trim().min(1),
  targetPrice: z.number().positive().optional(),
});

export type AddProductInput = z.infer<typeof addProductSchema>;
export type AddProductByIdentifierInput = z.infer<typeof addProductByIdentifierSchema>;

export type RefreshSource = "manual" | "scheduled";

export type RefreshDueProductsResult = {
  checked: number;
  failed: Array<{
    error: string;
    nextCheckAt?: string;
    productId: string;
    title: string;
    url: string;
  }>;
  succeeded: Product[];
};

export type ProductListFilter = {
  site?: SiteId;
  query?: string;
  sort?: ProductSort;
};

export type NotificationListItem = NotificationEvent & {
  currency: string;
  productSite?: SiteId;
  productTitle: string;
};

const NEW_PRODUCT_CHECK_HOURS = 6;
const STABLE_PRODUCT_CHECK_HOURS = 24;
const WATCHED_PRODUCT_CHECK_HOURS = 6;
const STABLE_AFTER_CHECKS = 4;
// Failed scheduled checks retry after 1h, 2h, 4h, ... up to once a day.
const FAILED_REFRESH_BACKOFF_HOURS = 1;
const MAX_FAILED_REFRESH_BACKOFF_HOURS = 24;
// Spread successful checks by ±10% so products added together stop coming due together.
const CHECK_JITTER_RATIO = 0.1;
// Competitor prices move slowly; scheduled checks look them up at most once a day.
// Manual refreshes always look them up.
const SCHEDULED_COMPETITOR_REFRESH_HOURS = 24;
// Each competitor retailer gets this long (search + possibly its product page).
const DEFAULT_COMPETITOR_LOOKUP_TIMEOUT_MS = 10_000;
// A scheduled check that sees the price jump to 5x or fall to a fifth is held back:
// that is far more often a parsing problem than a real price. A manual refresh accepts it.
const SUSPICIOUS_PRICE_CHANGE_RATIO = 5;
// Batch checks: at most this many retailers at once, one request at a time per retailer.
const DEFAULT_SAME_HOST_DELAY_MS = 1_000;

export type PriceTrackerServiceOptions = {
  /** Random source for schedule jitter (injectable for tests). */
  random?: () => number;
  /** Pause between batch requests to the same retailer. */
  sameHostDelayMs?: number;
};

export class PriceTrackerService {
  private readonly random: () => number;
  private readonly sameHostDelayMs: number;

  constructor(
    private readonly store: TrackerStore,
    private readonly fetchHtml: FetchHtml = fetchProductHtml,
    private readonly now: () => Date = () => new Date(),
    private readonly competitorLookupTimeoutMs = DEFAULT_COMPETITOR_LOOKUP_TIMEOUT_MS,
    options: PriceTrackerServiceOptions = {},
  ) {
    this.random = options.random ?? Math.random;
    this.sameHostDelayMs = options.sameHostDelayMs ?? DEFAULT_SAME_HOST_DELAY_MS;
  }

  /** Cadence hours with ±10% jitter. */
  private jitteredHours(hours: number): number {
    return hours * (1 + (this.random() * 2 - 1) * CHECK_JITTER_RATIO);
  }

  async listDashboardProducts(filter: ProductListFilter = {}): Promise<DashboardProduct[]> {
    const data = await this.store.read();
    const sort = filter.sort ?? DEFAULT_PRODUCT_SORT;

    return data.products
      .filter((product) => !filter.site || product.site === filter.site)
      .filter((product) => productMatchesQuery(product, filter.query))
      .map((product) => {
        const history = data.priceHistory
          .filter((entry) => entry.productId === product.id)
          .sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));
        const lowestPrice = history.reduce(
          (lowest, entry) => Math.min(lowest, entry.price),
          product.currentPrice,
        );
        const notificationCount = data.notifications.filter(
          (entry) => entry.productId === product.id && !entry.readAt,
        ).length;

        return {
          ...product,
          history,
          lowestPrice,
          notificationCount,
        };
      })
      .sort(compareDashboardProducts(sort));
  }

  async getDashboardProduct(productId: string): Promise<DashboardProduct | undefined> {
    return (await this.listDashboardProducts()).find((product) => product.id === productId);
  }

  async listNotifications(): Promise<NotificationListItem[]> {
    const data = await this.store.read();
    const productsById = new Map(data.products.map((product) => [product.id, product]));

    return data.notifications
      .map((notification) => {
        const product = productsById.get(notification.productId);
        return {
          ...notification,
          currency: product?.currency ?? "AUD",
          productSite: product?.site,
          productTitle: product?.title ?? "Deleted product",
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addProductByUrl(input: AddProductInput): Promise<Product> {
    const parsedInput = addProductSchema.parse(input);
    const url = canonicalizeProductUrl(parsedInput.url);
    assertSafeRetailerProductUrl(url);
    const html = await this.fetchHtml(url);
    const parsed = parseProductPage(html, url);
    const checkedAt = this.now().toISOString();
    const competitorOffers = await this.lookupCompetitors({
      checkedAt,
      productId: parsed.productId,
      referencePrice: parsed.price,
      site: parsed.site,
      sku: parsed.sku,
      title: parsed.title,
    });

    return this.store.update((data) => {
      const parsedIdentityKey = getIdentityKey({
        site: parsed.site,
        sku: parsed.sku,
        productId: parsed.productId,
      });
      let existing =
        data.products.find((product) => product.url === url) ??
        data.products.find(
          (product) =>
            parsedIdentityKey !== undefined &&
            getIdentityKey(product) === parsedIdentityKey &&
            hasSimilarProductTitle(product.title, parsed.title),
        );

      // Same URL, different product: the retailer renamed or replaced it. Updating the
      // tracked product in place would mix two products' prices into one history and fire
      // a false price-drop, so it needs an explicit "replace".
      let replacedProductId: string | undefined;
      if (existing && !isSameTrackedProduct(existing, parsed)) {
        if (!parsedInput.replaceExisting) {
          throw new Error(
            `This URL is already tracked as "${existing.title}", but it now shows "${parsed.title}". ` +
              'Tick "Replace" to track the new product instead (its price history starts fresh).',
          );
        }

        replacedProductId = existing.id;
        data.products = data.products.filter((product) => product.id !== replacedProductId);
        data.priceHistory = data.priceHistory.filter((entry) => entry.productId !== replacedProductId);
        data.notifications = data.notifications.filter(
          (entry) => entry.productId !== replacedProductId,
        );
        existing = undefined;
      }

      if (existing) {
        existing.title = parsed.title;
        existing.url = url;
        existing.imageUrl = parsed.imageUrl;
        existing.sku = parsed.sku;
        existing.productId = parsed.productId;
        existing.currency = parsed.currency;
        existing.targetPrice = parsedInput.targetPrice ?? existing.targetPrice;
        existing.competitorCheckedAt = competitorOffers.length
          ? checkedAt
          : existing.competitorCheckedAt;
        existing.competitorOffers = competitorOffers.length
          ? competitorOffers
          : existing.competitorOffers;
        applyPriceCheck({
          data,
          product: existing,
          price: parsed.price,
          currency: parsed.currency,
          checkedAt,
          source: "manual",
          cadenceHours: (hours) => this.jitteredHours(hours),
        });

        return existing;
      }

      const product: Product = {
        // A replacement keeps the id so existing links to the product page still work.
        id: replacedProductId ?? crypto.randomUUID(),
        title: parsed.title,
        url,
        site: parsed.site,
        imageUrl: parsed.imageUrl,
        sku: parsed.sku,
        productId: parsed.productId,
        currentPrice: parsed.price,
        currency: parsed.currency,
        targetPrice: parsedInput.targetPrice,
        competitorCheckedAt: competitorOffers.length ? checkedAt : undefined,
        competitorOffers: competitorOffers.length ? competitorOffers : undefined,
        checkCadence: parsedInput.targetPrice ? "watched" : "new",
        consecutiveStableChecks: 0,
        lastCheckedAt: checkedAt,
        nextCheckAt: addHours(checkedAt, this.jitteredHours(NEW_PRODUCT_CHECK_HOURS)),
        createdAt: checkedAt,
        updatedAt: checkedAt,
      };

      data.products.push(product);
      data.priceHistory.push(createHistory(product, parsed.price, checkedAt, "initial"));

      if (product.targetPrice && product.currentPrice <= product.targetPrice) {
        data.notifications.push(
          createNotification({
            product,
            type: "target-reached",
            price: product.currentPrice,
            targetPrice: product.targetPrice,
            createdAt: checkedAt,
          }),
        );
      }

      return product;
    });
  }

  async addProductByIdentifier(input: AddProductByIdentifierInput): Promise<Product> {
    const parsedInput = addProductByIdentifierSchema.parse(input);
    const url = await resolveProductUrlByIdentifier({
      site: parsedInput.site,
      identifier: parsedInput.identifier,
      fetchHtml: this.fetchHtml,
    });

    return this.addProductByUrl({
      url,
      targetPrice: parsedInput.targetPrice,
    });
  }

  /**
   * Refreshes one product. Concurrent calls for the same product against the same
   * store (e.g. several open tabs) share a single in-flight fetch and save once.
   */
  async refreshProduct(productId: string, source: RefreshSource = "manual"): Promise<Product> {
    const inFlight = getInFlightRefreshes(this.store);
    const pending = inFlight.get(productId);
    if (pending) {
      return pending;
    }

    const refresh = this.fetchAndSaveProduct(productId, source).finally(() => {
      if (inFlight.get(productId) === refresh) {
        inFlight.delete(productId);
      }
    });
    inFlight.set(productId, refresh);
    return refresh;
  }

  private async fetchAndSaveProduct(productId: string, source: RefreshSource): Promise<Product> {
    const startedAt = this.now().getTime();
    const product = (await this.store.read()).products.find((entry) => entry.id === productId);

    if (!product) {
      throw new Error("Product not found.");
    }

    assertSafeRetailerProductUrl(product.url);
    const html = await this.fetchHtml(product.url);
    const parsed = parseProductPage(html, product.url);
    assertSameProduct(product, parsed);
    if (source === "scheduled") {
      assertPlausiblePriceChange(product, parsed.price);
    }

    const checkedAt = this.now().toISOString();
    const competitorOffers = shouldLookupCompetitors(product, source, this.now())
      ? await this.lookupCompetitors({
          checkedAt,
          productId: parsed.productId,
          referencePrice: parsed.price,
          site: parsed.site,
          sku: parsed.sku,
          title: parsed.title,
        })
      : [];

    return this.store.update((data) => {
      const mutableProduct = data.products.find((entry) => entry.id === productId);
      if (!mutableProduct) {
        throw new Error("Product not found.");
      }

      // Another check (another process, or a batch run) saved while this one was
      // fetching. Keep that result: applying ours would either overwrite a newer
      // observation with an older one or double-count the same moment.
      if (wasCheckedSince(mutableProduct, startedAt)) {
        return mutableProduct;
      }

      mutableProduct.title = parsed.title;
      mutableProduct.imageUrl = parsed.imageUrl;
      mutableProduct.sku = parsed.sku;
      mutableProduct.productId = parsed.productId;
      mutableProduct.currency = parsed.currency;
      if (competitorOffers.length) {
        mutableProduct.competitorCheckedAt = checkedAt;
        mutableProduct.competitorOffers = competitorOffers;
      }

      applyPriceCheck({
        data,
        product: mutableProduct,
        price: parsed.price,
        currency: parsed.currency,
        checkedAt,
        source,
        cadenceHours: (hours) => this.jitteredHours(hours),
      });

      return mutableProduct;
    });
  }

  async refreshDueProducts(): Promise<RefreshDueProductsResult> {
    const now = this.now();
    const dueProducts = (await this.store.read()).products.filter((product) =>
      isProductDue(product, now),
    );

    const result: RefreshDueProductsResult = {
      checked: dueProducts.length,
      failed: [],
      succeeded: [],
    };

    // Different retailers are checked in parallel; requests to the same retailer go one
    // at a time with a pause, so a batch is faster without hammering any single site.
    const queuesByHost = new Map<string, Product[]>();
    for (const product of dueProducts) {
      const host = getHostKey(product.url);
      queuesByHost.set(host, [...(queuesByHost.get(host) ?? []), product]);
    }

    await Promise.all(
      Array.from(queuesByHost.values()).map(async (queue) => {
        for (const [index, product] of queue.entries()) {
          if (index > 0 && this.sameHostDelayMs > 0) {
            await sleep(this.sameHostDelayMs);
          }

          await this.refreshDueProduct(product, result);
        }
      }),
    );

    return result;
  }

  private async refreshDueProduct(
    product: Product,
    result: RefreshDueProductsResult,
  ): Promise<void> {
    try {
      result.succeeded.push(await this.refreshProduct(product.id, "scheduled"));
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      let failedProduct: Product | undefined;
      try {
        failedProduct = await this.deferFailedRefresh(product.id, message);
      } catch {
        // Recording the retry failed too (e.g. the data file is locked). Report this
        // product as failed and keep going: one product must never abort the batch.
      }

      result.failed.push({
        productId: product.id,
        title: product.title,
        url: product.url,
        error: message,
        nextCheckAt: failedProduct?.nextCheckAt,
      });
    }
  }

  async updateTargetPrice(productId: string, targetPrice: number | undefined): Promise<Product> {
    const checkedAt = this.now().toISOString();

    return this.store.update((data) => {
      const product = data.products.find((entry) => entry.id === productId);
      if (!product) {
        throw new Error("Product not found.");
      }

      if (targetPrice) {
        product.targetPrice = roundPrice(targetPrice);
      } else {
        delete product.targetPrice;
      }

      product.checkCadence = product.targetPrice ? "watched" : "new";
      product.nextCheckAt = addHours(
        checkedAt,
        this.jitteredHours(getCadenceHours(product.checkCadence)),
      );
      product.updatedAt = checkedAt;

      if (product.targetPrice && product.currentPrice <= product.targetPrice) {
        data.notifications.push(
          createNotification({
            product,
            type: "target-reached",
            price: product.currentPrice,
            targetPrice: product.targetPrice,
            createdAt: checkedAt,
          }),
        );
      }

      return product;
    });
  }

  async markNotificationRead(notificationId: string): Promise<NotificationEvent> {
    const readAt = this.now().toISOString();

    return this.store.update((data) => {
      const notification = data.notifications.find((entry) => entry.id === notificationId);
      if (!notification) {
        throw new Error("Notification not found.");
      }

      notification.readAt ??= readAt;
      return notification;
    });
  }

  /**
   * Marks one product's unread notifications as read. Returns how many changed.
   * With `createdBefore`, only notifications that already existed at that moment (when
   * the product page was opened) count as seen, not ones created while it was open.
   */
  async markProductNotificationsRead(productId: string, createdBefore?: string): Promise<number> {
    return this.markUnreadNotificationsRead(
      (entry) =>
        entry.productId === productId && (!createdBefore || entry.createdAt <= createdBefore),
    );
  }

  /** Marks every unread notification as read. Returns how many changed. */
  async markAllNotificationsRead(): Promise<number> {
    return this.markUnreadNotificationsRead(() => true);
  }

  private async markUnreadNotificationsRead(
    matches: (notification: NotificationEvent) => boolean,
  ): Promise<number> {
    const hasUnread = (await this.store.read()).notifications.some(
      (entry) => !entry.readAt && matches(entry),
    );
    if (!hasUnread) {
      // Skip the locked file rewrite: this runs on every product page view.
      return 0;
    }

    const readAt = this.now().toISOString();
    return this.store.update((data) => {
      let marked = 0;
      for (const notification of data.notifications) {
        if (!notification.readAt && matches(notification)) {
          notification.readAt = readAt;
          marked += 1;
        }
      }

      return marked;
    });
  }

  async deleteProduct(productId: string): Promise<void> {
    await this.store.update((data) => {
      data.products = data.products.filter((product) => product.id !== productId);
      data.priceHistory = data.priceHistory.filter((entry) => entry.productId !== productId);
      data.notifications = data.notifications.filter((entry) => entry.productId !== productId);
    });
  }

  private async deferFailedRefresh(productId: string, error: string): Promise<Product | undefined> {
    const checkedAt = this.now().toISOString();

    return this.store.update((data) => {
      const product = data.products.find((entry) => entry.id === productId);
      if (!product) {
        return undefined;
      }

      const failures = (product.consecutiveFailures ?? 0) + 1;
      product.consecutiveFailures = failures;
      product.lastError = error;
      product.lastFailedAt = checkedAt;
      product.nextCheckAt = addHours(checkedAt, getFailureBackoffHours(failures));
      product.updatedAt = checkedAt;
      return product;
    });
  }

  private async lookupCompetitors({
    checkedAt,
    productId,
    referencePrice,
    site,
    sku,
    title,
  }: {
    checkedAt: string;
    productId?: string;
    referencePrice?: number;
    site: SiteId;
    sku?: string;
    title: string;
  }): Promise<CompetitorOffer[]> {
    try {
      // Each retailer has its own limit inside the lookup (slow ones become errors).
      // This outer limit is only a backstop in case something ignores it.
      return await withTimeout(
        lookupCompetitorOffers({
          checkedAt,
          fetchHtml: this.fetchHtml,
          productId,
          referencePrice,
          site,
          sku,
          timeoutMs: this.competitorLookupTimeoutMs,
          title,
        }),
        this.competitorLookupTimeoutMs + 2_000,
        "Competitor lookup timed out.",
      );
    } catch {
      return [];
    }
  }
}

// Keyed by store so independent stores (e.g. in tests) never share in-flight work,
// while the app's singleton store does even though services are created per call.
const inFlightRefreshesByStore = new WeakMap<TrackerStore, Map<string, Promise<Product>>>();

function getInFlightRefreshes(store: TrackerStore): Map<string, Promise<Product>> {
  let inFlight = inFlightRefreshesByStore.get(store);
  if (!inFlight) {
    inFlight = new Map();
    inFlightRefreshesByStore.set(store, inFlight);
  }

  return inFlight;
}

function wasCheckedSince(product: Pick<Product, "lastCheckedAt">, since: number): boolean {
  const lastCheckedAt = new Date(product.lastCheckedAt).getTime();
  return Number.isFinite(lastCheckedAt) && lastCheckedAt > since;
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function getIdentityKey(product: Pick<Product, "productId" | "site" | "sku">): string | undefined {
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
 * A refresh must observe the product we're tracking. When a retailer removes a product
 * its URL can start serving a different page (a replacement product, a category, a
 * search page); recording that page's price would silently corrupt the history.
 *
 * Identifiers are checked when both sides have one, and the title must stay similar.
 * The title check matters even when identifiers match, because some identifiers are
 * derived from the URL itself (e.g. Chemist Warehouse) and so survive a redirect.
 */
function assertSameProduct(
  product: Pick<Product, "productId" | "site" | "sku" | "title">,
  parsed: Pick<Product, "productId" | "site" | "sku" | "title">,
): void {
  if (!isSameTrackedProduct(product, parsed)) {
    throw new Error(
      `This page no longer shows "${product.title}" (found "${parsed.title}"). ` +
        "The product may have been removed or replaced; the stored price was left unchanged. " +
        'If the retailer just renamed it, add the URL again with "Replace" ticked.',
    );
  }
}

function isSameTrackedProduct(
  product: Pick<Product, "productId" | "site" | "sku" | "title">,
  parsed: Pick<Product, "productId" | "site" | "sku" | "title">,
): boolean {
  const trackedKey = getIdentityKey(product);
  const parsedKey = getIdentityKey(parsed);
  const identifierChanged = Boolean(trackedKey && parsedKey && trackedKey !== parsedKey);

  return !identifierChanged && hasSimilarProductTitle(product.title, parsed.title);
}

/**
 * Scheduled checks hold back a price that jumps to 5x or drops to a fifth or less.
 * That is far more often a parsing problem (cents read as dollars, a different item)
 * than a real price, and saving it would fire false notifications. A manual refresh
 * still accepts it, which is how a real change gets confirmed.
 */
function assertPlausiblePriceChange(product: Pick<Product, "currentPrice">, price: number): void {
  if (!(product.currentPrice > 0)) {
    return;
  }

  const ratio = price / product.currentPrice;
  if (ratio >= SUSPICIOUS_PRICE_CHANGE_RATIO || ratio <= 1 / SUSPICIOUS_PRICE_CHANGE_RATIO) {
    throw new Error(
      `The price changed from ${product.currentPrice} to ${price}, which looks wrong, so it was not saved. ` +
        "Refresh this product manually to accept it if it is real.",
    );
  }
}

function shouldLookupCompetitors(
  product: Pick<Product, "competitorCheckedAt">,
  source: RefreshSource,
  now: Date,
): boolean {
  if (source === "manual" || !product.competitorCheckedAt) {
    return true;
  }

  const lastLookup = new Date(product.competitorCheckedAt).getTime();
  return (
    !Number.isFinite(lastLookup) ||
    now.getTime() - lastLookup >= SCHEDULED_COMPETITOR_REFRESH_HOURS * 60 * 60 * 1000
  );
}

function getFailureBackoffHours(consecutiveFailures: number): number {
  return Math.min(
    FAILED_REFRESH_BACKOFF_HOURS * 2 ** Math.max(0, consecutiveFailures - 1),
    MAX_FAILED_REFRESH_BACKOFF_HOURS,
  );
}

function getHostKey(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function hasSimilarProductTitle(existingTitle: string, parsedTitle: string): boolean {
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

function applyPriceCheck({
  data,
  product,
  price,
  currency,
  checkedAt,
  source,
  cadenceHours,
}: {
  data: {
    priceHistory: PriceHistory[];
    notifications: NotificationEvent[];
  };
  product: Product;
  price: number;
  currency: string;
  checkedAt: string;
  source: RefreshSource;
  /** Turns cadence hours into the actual delay (the service adds jitter). */
  cadenceHours?: (hours: number) => number;
}): void {
  const previousPrice = product.currentPrice;
  const roundedPrice = roundPrice(price);
  const changed = previousPrice !== roundedPrice;

  data.priceHistory.push(createHistory(product, roundedPrice, checkedAt, source));

  product.currentPrice = roundedPrice;
  product.currency = currency;
  product.lastCheckedAt = checkedAt;
  product.updatedAt = checkedAt;
  product.consecutiveStableChecks = changed ? 0 : product.consecutiveStableChecks + 1;
  // A successful check ends any failure streak (and the "unavailable" state).
  delete product.consecutiveFailures;
  delete product.lastError;
  delete product.lastFailedAt;

  if (changed) {
    product.lastChangeAt = checkedAt;
  }

  if (roundedPrice < previousPrice) {
    data.notifications.push(
      createNotification({
        product,
        type: "price-drop",
        price: roundedPrice,
        previousPrice,
        createdAt: checkedAt,
      }),
    );
  }

  if (
    product.targetPrice &&
    roundedPrice <= product.targetPrice &&
    previousPrice > product.targetPrice
  ) {
    data.notifications.push(
      createNotification({
        product,
        type: "target-reached",
        price: roundedPrice,
        previousPrice,
        targetPrice: product.targetPrice,
        createdAt: checkedAt,
      }),
    );
  }

  product.checkCadence = getNextCadence(product, changed);
  const hours = getCadenceHours(product.checkCadence);
  product.nextCheckAt = addHours(checkedAt, cadenceHours ? cadenceHours(hours) : hours);
}

function getNextCadence(product: Product, changed: boolean): CheckCadence {
  if (product.targetPrice) {
    return "watched";
  }

  if (changed) {
    return "new";
  }

  return product.consecutiveStableChecks >= STABLE_AFTER_CHECKS ? "stable" : "new";
}

function getCadenceHours(cadence: CheckCadence): number {
  if (cadence === "stable") {
    return STABLE_PRODUCT_CHECK_HOURS;
  }

  if (cadence === "watched") {
    return WATCHED_PRODUCT_CHECK_HOURS;
  }

  return NEW_PRODUCT_CHECK_HOURS;
}

function createHistory(
  product: Product,
  price: number,
  checkedAt: string,
  source: PriceHistory["source"],
): PriceHistory {
  return {
    id: crypto.randomUUID(),
    productId: product.id,
    price: roundPrice(price),
    currency: product.currency,
    checkedAt,
    source,
  };
}

function createNotification({
  product,
  type,
  price,
  previousPrice,
  targetPrice,
  createdAt,
}: {
  product: Product;
  type: NotificationEvent["type"];
  price: number;
  previousPrice?: number;
  targetPrice?: number;
  createdAt: string;
}): NotificationEvent {
  const message =
    type === "price-drop"
      ? `${product.title} dropped from ${formatCurrency(previousPrice ?? price, product.currency)} to ${formatCurrency(price, product.currency)}.`
      : `${product.title} reached your target of ${formatCurrency(targetPrice ?? price, product.currency)}.`;

  return {
    id: crypto.randomUUID(),
    productId: product.id,
    type,
    price,
    previousPrice,
    targetPrice,
    message,
    createdAt,
  };
}

function addHours(isoDate: string, hours: number): string {
  return new Date(new Date(isoDate).getTime() + hours * 60 * 60 * 1000).toISOString();
}
