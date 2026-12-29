import { z } from "zod";

import {
  addHours,
  getCadenceHours,
  getFailureBackoffHours,
  NEW_PRODUCT_CHECK_HOURS,
} from "@/lib/check-schedule";
import { lookupCompetitorOffers } from "@/lib/competitor-prices";
import {
  isProductCheckPaused,
  type CheckFailure,
  type CheckSource,
  type CompetitorOffer,
  type DashboardProduct,
  type NotificationEvent,
  type Product,
  type ProductDetailData,
  type SiteId,
} from "@/lib/domain";
import { isProductDue } from "@/lib/due-products";
import {
  classifyCheckFailure,
  getErrorMessage,
  ProductNotFoundError,
  ProductUnavailableError,
} from "@/lib/errors";
import { type FetchHtml, fetchProductHtml } from "@/lib/fetch-html";
import { roundPrice } from "@/lib/money";
import { applyPriceCheck, createHistory, createNotification } from "@/lib/price-check";
import { productMatchesQuery } from "@/lib/product-identifiers";
import { productMatchesTag, type ProductTag } from "@/lib/product-tags";
import {
  getIdentityKey,
  hasSimilarProductTitle,
  isSameTrackedProduct,
} from "@/lib/product-matching";
import {
  compareDashboardProducts,
  DEFAULT_PRODUCT_SORT,
  type ProductSort,
} from "@/lib/product-sort";
import type { TrackerRepository } from "@/lib/repository/types";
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

export type AddProductInput = z.infer<typeof addProductSchema>;

export type RefreshSource = CheckSource;

export type RefreshDueProductsResult = {
  checked: number;
  failed: Array<{
    error: string;
    nextCheckAt?: string;
    /** This failure paused the product: "Check due" skips it from now on. */
    paused: boolean;
    productId: string;
    title: string;
    url: string;
  }>;
  /** Products that were due but are paused after repeated failures, so not checked. */
  skipped: number;
  succeeded: Product[];
};

export type ProductListFilter = {
  site?: SiteId;
  /** Any of these retailers; empty or missing means every retailer. */
  sites?: readonly SiteId[];
  query?: string;
  sort?: ProductSort;
  tag?: ProductTag;
};

export type NotificationListItem = NotificationEvent & {
  currency: string;
  productSite?: SiteId;
  productTitle: string;
};

export type NotificationSummary = {
  /** Newest first, capped at the requested limit. */
  items: NotificationListItem[];
  /** All unread notifications, including any beyond the limit. */
  unreadCount: number;
};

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
// Batch checks: retailers in parallel, one request at a time per retailer.
const DEFAULT_SAME_HOST_DELAY_MS = 1_000;
const RECENT_CHECK_FAILURES_LIMIT = 5;
export const DEFAULT_NOTIFICATION_LIMIT = 20;
// Adds take this lock so two requests adding the same new product can't both insert it.
const ADD_PRODUCT_LOCK = "tracker:add-product";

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
    private readonly repository: TrackerRepository,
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
    const sites = new Set<SiteId>(filter.sites ?? []);
    if (filter.site) {
      sites.add(filter.site);
    }

    const repositorySite = sites.size === 1 ? [...sites][0] : undefined;
    const products = (await this.repository.listProducts({ site: repositorySite })).filter(
      (product) =>
        (!sites.size || sites.has(product.site)) && productMatchesQuery(product, filter.query),
    );

    return (await this.toDashboardProducts(products))
      .filter((product) => productMatchesTag(product, filter.tag))
      .sort(compareDashboardProducts(filter.sort ?? DEFAULT_PRODUCT_SORT));
  }

  async getProductDetail(productId: string): Promise<ProductDetailData | undefined> {
    const product = await this.repository.getProduct(productId);
    if (!product) {
      return undefined;
    }

    const [[dashboardProduct], recentCheckFailures] = await Promise.all([
      this.toDashboardProducts([product]),
      this.repository.listCheckFailures(productId, RECENT_CHECK_FAILURES_LIMIT),
    ]);

    return { ...dashboardProduct, recentCheckFailures };
  }

  private async toDashboardProducts(products: Product[]): Promise<DashboardProduct[]> {
    if (!products.length) {
      return [];
    }

    const [history, unreadCounts] = await Promise.all([
      this.repository.listPriceHistory(products.map((product) => product.id)),
      this.repository.countUnreadNotificationsByProduct(),
    ]);
    const historyByProduct = groupBy(history, (entry) => entry.productId);

    return products.map((product) => {
      const productHistory = historyByProduct.get(product.id) ?? [];
      return {
        ...product,
        history: productHistory,
        lowestPrice: productHistory.reduce(
          (lowest, entry) => Math.min(lowest, entry.price),
          product.currentPrice,
        ),
        notificationCount: unreadCounts.get(product.id) ?? 0,
      };
    });
  }

  async getNotificationSummary(
    limit: number = DEFAULT_NOTIFICATION_LIMIT,
  ): Promise<NotificationSummary> {
    const [notifications, unreadCounts, products] = await Promise.all([
      this.repository.listNotifications(limit),
      this.repository.countUnreadNotificationsByProduct(),
      this.repository.listProducts(),
    ]);
    const productsById = new Map(products.map((product) => [product.id, product]));

    return {
      items: notifications.map((notification) => {
        const product = productsById.get(notification.productId);
        return {
          ...notification,
          currency: product?.currency ?? "AUD",
          productSite: product?.site,
          productTitle: product?.title ?? "Deleted product",
        };
      }),
      unreadCount: Array.from(unreadCounts.values()).reduce((total, count) => total + count, 0),
    };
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

    return this.repository.transaction(async (repository) => {
      await repository.lock(ADD_PRODUCT_LOCK);

      const siteProducts = await repository.listProducts({ site: parsed.site });
      const parsedIdentityKey = getIdentityKey(parsed);
      const match =
        siteProducts.find((product) => product.url === url) ??
        siteProducts.find(
          (product) =>
            parsedIdentityKey !== undefined &&
            getIdentityKey(product) === parsedIdentityKey &&
            hasSimilarProductTitle(product.title, parsed.title),
        );
      const existing = match && (await repository.getProduct(match.id, { forUpdate: true }));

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
        await repository.deleteProduct(existing.id);
      } else if (existing) {
        existing.title = parsed.title;
        existing.url = url;
        existing.imageUrl = parsed.imageUrl;
        existing.sku = parsed.sku;
        existing.productId = parsed.productId;
        existing.targetPrice = parsedInput.targetPrice ?? existing.targetPrice;
        if (competitorOffers.length) {
          existing.competitorCheckedAt = checkedAt;
          existing.competitorOffers = competitorOffers;
        }

        const records = applyPriceCheck({
          product: existing,
          price: parsed.price,
          currency: parsed.currency,
          checkedAt,
          source: "manual",
          cadenceHours: (hours) => this.jitteredHours(hours),
        });
        await saveCheckedProduct(repository, existing, records);
        return existing;
      }

      const product: Product = withoutUndefined({
        // A replacement keeps the id so existing links to the product page still work.
        id: replacedProductId ?? crypto.randomUUID(),
        title: parsed.title,
        url,
        site: parsed.site,
        imageUrl: parsed.imageUrl,
        sku: parsed.sku,
        productId: parsed.productId,
        currentPrice: roundPrice(parsed.price),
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
      });

      await repository.insertProduct(product);
      await repository.insertPriceHistory([
        createHistory(product, product.currentPrice, checkedAt, "initial"),
      ]);
      if (product.targetPrice && product.currentPrice <= product.targetPrice) {
        await repository.insertNotifications([
          createNotification({
            product,
            type: "target-reached",
            price: product.currentPrice,
            targetPrice: product.targetPrice,
            createdAt: checkedAt,
          }),
        ]);
      }

      return product;
    });
  }

  /**
   * Checks one product now. A failure is recorded (and counts towards pausing the
   * product's automatic checks) and then rethrown. Concurrent calls for the same product
   * against the same repository (e.g. several open tabs) share one in-flight check.
   */
  async refreshProduct(productId: string, source: RefreshSource = "manual"): Promise<Product> {
    const inFlight = getInFlightRefreshes(this.repository);
    const pending = inFlight.get(productId);
    if (pending) {
      return pending;
    }

    const refresh = this.checkProduct(productId, source).finally(() => {
      if (inFlight.get(productId) === refresh) {
        inFlight.delete(productId);
      }
    });
    inFlight.set(productId, refresh);
    return refresh;
  }

  private async checkProduct(productId: string, source: RefreshSource): Promise<Product> {
    const startedAt = this.now().getTime();
    const product = await this.repository.getProduct(productId);
    if (!product) {
      throw new ProductNotFoundError();
    }

    try {
      return await this.fetchAndSaveProduct(product, source, startedAt);
    } catch (error) {
      if (!(error instanceof ProductNotFoundError)) {
        await this.recordCheckFailure(productId, source, error, startedAt).catch(() => {
          // Keep the check's own error: it is the one worth reporting.
        });
      }

      throw error;
    }
  }

  private async fetchAndSaveProduct(
    product: Product,
    source: RefreshSource,
    startedAt: number,
  ): Promise<Product> {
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

    return this.repository.transaction(async (repository) => {
      const current = await repository.getProduct(product.id, { forUpdate: true });
      if (!current) {
        throw new ProductNotFoundError();
      }

      // Another check (another process, or a batch run) saved while this one was
      // fetching. Keep that result: applying ours would either overwrite a newer
      // observation with an older one or double-count the same moment.
      if (wasCheckedSince(current, startedAt)) {
        return current;
      }

      current.title = parsed.title;
      current.imageUrl = parsed.imageUrl;
      current.sku = parsed.sku;
      current.productId = parsed.productId;
      if (competitorOffers.length) {
        current.competitorCheckedAt = checkedAt;
        current.competitorOffers = competitorOffers;
      }

      const records = applyPriceCheck({
        product: current,
        price: parsed.price,
        currency: parsed.currency,
        checkedAt,
        source,
        cadenceHours: (hours) => this.jitteredHours(hours),
      });
      await saveCheckedProduct(repository, current, records);
      return current;
    });
  }

  /**
   * Records a failed check: keeps a failure entry, extends the failure streak, and backs
   * off the next check. Once the streak reaches PAUSE_CHECKS_AFTER_FAILURES, "Check due"
   * skips the product until a manual refresh succeeds.
   */
  private async recordCheckFailure(
    productId: string,
    source: RefreshSource,
    error: unknown,
    startedAt: number,
  ): Promise<Product | undefined> {
    const failedAt = this.now().toISOString();

    return this.repository.transaction(async (repository) => {
      const product = await repository.getProduct(productId, { forUpdate: true });
      // Deleted meanwhile, or another check succeeded while this one ran: that newer
      // success says more about the product than this failure.
      if (!product || wasCheckedSince(product, startedAt)) {
        return product;
      }

      const failure: CheckFailure = {
        id: crypto.randomUUID(),
        productId,
        failedAt,
        source,
        kind: classifyCheckFailure(error),
        error: getErrorMessage(error),
      };
      const failures = (product.consecutiveFailures ?? 0) + 1;
      product.consecutiveFailures = failures;
      product.lastError = failure.error;
      product.lastFailedAt = failedAt;
      product.lastFailureKind = failure.kind;
      product.nextCheckAt = addHours(failedAt, getFailureBackoffHours(failures));
      product.updatedAt = failedAt;

      await repository.insertCheckFailure(failure);
      await repository.updateProduct(product);
      return product;
    });
  }

  /** How many products a "Check due" run would check right now. */
  async countDueProducts(): Promise<number> {
    const now = this.now();
    return (await this.repository.listProducts()).filter((product) => isProductDue(product, now))
      .length;
  }

  /** Checks every due product. Paused products (see isProductCheckPaused) are skipped. */
  async refreshDueProducts(): Promise<RefreshDueProductsResult> {
    const now = this.now();
    const products = await this.repository.listProducts();
    const dueProducts = products.filter((product) => isProductDue(product, now));

    const result: RefreshDueProductsResult = {
      checked: dueProducts.length,
      failed: [],
      skipped: products.filter(isProductCheckPaused).length,
      succeeded: [],
    };

    // Different retailers are checked in parallel; requests to the same retailer go one
    // at a time with a pause, so a batch is faster without hammering any single site.
    const queuesByHost = groupBy(dueProducts, (product) => getHostKey(product.url));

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
    } catch (error) {
      // One product must never abort the batch, even if reading it back fails too.
      const failedProduct = await this.repository.getProduct(product.id).catch(() => undefined);
      result.failed.push({
        productId: product.id,
        title: product.title,
        url: product.url,
        error: getErrorMessage(error),
        nextCheckAt: failedProduct?.nextCheckAt,
        paused: failedProduct ? isProductCheckPaused(failedProduct) : false,
      });
    }
  }

  async updateTargetPrice(productId: string, targetPrice: number | undefined): Promise<Product> {
    const checkedAt = this.now().toISOString();

    return this.repository.transaction(async (repository) => {
      const product = await repository.getProduct(productId, { forUpdate: true });
      if (!product) {
        throw new ProductNotFoundError();
      }

      if (targetPrice) {
        product.targetPrice = roundPrice(targetPrice);
      } else {
        delete product.targetPrice;
      }

      product.checkCadence = product.targetPrice ? "watched" : "new";
      // A paused product stays paused: only a successful check resumes it.
      if (!isProductCheckPaused(product)) {
        product.nextCheckAt = addHours(
          checkedAt,
          this.jitteredHours(getCadenceHours(product.checkCadence)),
        );
      }
      product.updatedAt = checkedAt;
      await repository.updateProduct(product);

      if (product.targetPrice && product.currentPrice <= product.targetPrice) {
        await repository.insertNotifications([
          createNotification({
            product,
            type: "target-reached",
            price: product.currentPrice,
            targetPrice: product.targetPrice,
            createdAt: checkedAt,
          }),
        ]);
      }

      return product;
    });
  }

  async markNotificationRead(notificationId: string): Promise<NotificationEvent> {
    const readAt = this.now().toISOString();

    return this.repository.transaction(async (repository) => {
      await repository.markNotificationsRead({ notificationId }, readAt);
      const notification = await repository.getNotification(notificationId);
      if (!notification) {
        throw new Error("Notification not found.");
      }

      return notification;
    });
  }

  /**
   * Marks unread notifications as read and returns how many changed. With
   * `createdBefore`, only ones that existed at that moment (when the user opened the
   * list) count as seen, not ones that arrived while it was open.
   */
  async markAllNotificationsRead(createdBefore?: string): Promise<number> {
    return this.repository.markNotificationsRead({ createdBefore }, this.now().toISOString());
  }

  async deleteProduct(productId: string): Promise<void> {
    await this.repository.deleteProduct(productId);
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

async function saveCheckedProduct(
  repository: TrackerRepository,
  product: Product,
  records: ReturnType<typeof applyPriceCheck>,
): Promise<void> {
  await repository.updateProduct(product);
  await repository.insertPriceHistory([records.history]);
  if (records.notifications.length) {
    await repository.insertNotifications(records.notifications);
  }
}

// Keyed by repository so independent repositories (e.g. in tests) never share in-flight
// work, while the app's singleton repository does even though services are created per call.
const inFlightRefreshesByRepository = new WeakMap<
  TrackerRepository,
  Map<string, Promise<Product>>
>();

function getInFlightRefreshes(repository: TrackerRepository): Map<string, Promise<Product>> {
  let inFlight = inFlightRefreshesByRepository.get(repository);
  if (!inFlight) {
    inFlight = new Map();
    inFlightRefreshesByRepository.set(repository, inFlight);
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

/** A refresh must observe the product we're tracking; see isSameTrackedProduct. */
function assertSameProduct(
  product: Pick<Product, "productId" | "site" | "sku" | "title">,
  parsed: Pick<Product, "productId" | "site" | "sku" | "title">,
): void {
  if (!isSameTrackedProduct(product, parsed)) {
    throw new ProductUnavailableError(
      `This page no longer shows "${product.title}" (found "${parsed.title}"). ` +
        "The product may have been removed or replaced; the stored price was left unchanged. " +
        'If the retailer just renamed it, add the URL again with "Replace" ticked.',
    );
  }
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

function groupBy<T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return groups;
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}
