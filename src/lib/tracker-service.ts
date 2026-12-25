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
const FAILED_REFRESH_BACKOFF_HOURS = 1;
const DEFAULT_COMPETITOR_LOOKUP_TIMEOUT_MS = 5_000;

export class PriceTrackerService {
  constructor(
    private readonly store: TrackerStore,
    private readonly fetchHtml: FetchHtml = fetchProductHtml,
    private readonly now: () => Date = () => new Date(),
    private readonly competitorLookupTimeoutMs = DEFAULT_COMPETITOR_LOOKUP_TIMEOUT_MS,
  ) {}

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
      const existing =
        data.products.find((product) => product.url === url) ??
        data.products.find(
          (product) =>
            parsedIdentityKey !== undefined &&
            getIdentityKey(product) === parsedIdentityKey &&
            hasSimilarProductTitle(product.title, parsed.title),
        );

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
        });

        return existing;
      }

      const product: Product = {
        id: crypto.randomUUID(),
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
        nextCheckAt: addHours(checkedAt, NEW_PRODUCT_CHECK_HOURS),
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
    const checkedAt = this.now().toISOString();
    const competitorOffers = await this.lookupCompetitors({
      checkedAt,
      productId: parsed.productId,
      site: parsed.site,
      sku: parsed.sku,
      title: parsed.title,
    });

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

    for (const product of dueProducts) {
      try {
        result.succeeded.push(await this.refreshProduct(product.id, "scheduled"));
      } catch (error) {
        const failedProduct = await this.deferFailedRefresh(product.id);
        result.failed.push({
          productId: product.id,
          title: product.title,
          url: product.url,
          error: error instanceof Error ? error.message : String(error),
          nextCheckAt: failedProduct?.nextCheckAt,
        });
      }
    }

    return result;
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
      product.nextCheckAt = addHours(checkedAt, getCadenceHours(product.checkCadence));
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

  async deleteProduct(productId: string): Promise<void> {
    await this.store.update((data) => {
      data.products = data.products.filter((product) => product.id !== productId);
      data.priceHistory = data.priceHistory.filter((entry) => entry.productId !== productId);
      data.notifications = data.notifications.filter((entry) => entry.productId !== productId);
    });
  }

  private async deferFailedRefresh(productId: string): Promise<Product | undefined> {
    const checkedAt = this.now().toISOString();
    const nextCheckAt = addHours(checkedAt, FAILED_REFRESH_BACKOFF_HOURS);

    return this.store.update((data) => {
      const product = data.products.find((entry) => entry.id === productId);
      if (!product) {
        return undefined;
      }

      product.nextCheckAt = nextCheckAt;
      product.updatedAt = checkedAt;
      return product;
    });
  }

  private async lookupCompetitors({
    checkedAt,
    productId,
    site,
    sku,
    title,
  }: {
    checkedAt: string;
    productId?: string;
    site: SiteId;
    sku?: string;
    title: string;
  }): Promise<CompetitorOffer[]> {
    try {
      return await withTimeout(
        lookupCompetitorOffers({
          checkedAt,
          fetchHtml: this.fetchHtml,
          productId,
          site,
          sku,
          title,
        }),
        this.competitorLookupTimeoutMs,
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
      .filter((token) => token.length >= 3),
  );
}

function applyPriceCheck({
  data,
  product,
  price,
  currency,
  checkedAt,
  source,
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
  product.nextCheckAt = addHours(checkedAt, getCadenceHours(product.checkCadence));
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
