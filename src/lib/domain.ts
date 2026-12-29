export const SUPPORTED_SITES = [
  "bunnings",
  "jb-hi-fi",
  "chemist-warehouse",
] as const;

export type SiteId = (typeof SUPPORTED_SITES)[number];

export type CheckCadence = "new" | "stable" | "watched";

export type NotificationType = "price-drop" | "target-reached";

export type CompetitorOfferStatus = "error" | "found" | "not-found";

export type CompetitorOffer = {
  checkedAt: string;
  currency: string;
  error?: string;
  price?: number;
  retailerId: string;
  retailerLabel: string;
  status: CompetitorOfferStatus;
  title?: string;
  url?: string;
};

export type Product = {
  id: string;
  title: string;
  url: string;
  site: SiteId;
  imageUrl?: string;
  sku?: string;
  productId?: string;
  currentPrice: number;
  currency: string;
  targetPrice?: number;
  competitorCheckedAt?: string;
  competitorOffers?: CompetitorOffer[];
  checkCadence: CheckCadence;
  consecutiveStableChecks: number;
  lastCheckedAt: string;
  lastChangeAt?: string;
  nextCheckAt: string;
  /** Checks that failed in a row; reset by the next successful check. */
  consecutiveFailures?: number;
  lastError?: string;
  lastFailedAt?: string;
  lastFailureKind?: CheckFailureKind;
  createdAt: string;
  updatedAt: string;
};

export type CheckSource = "manual" | "scheduled";

/**
 * `unavailable`: the retailer says the product is gone (404/410, redirected away, or the
 * page now shows a different product). `error`: anything else (blocked, timed out,
 * unparseable page), so we simply couldn't tell.
 */
export type CheckFailureKind = "unavailable" | "error";

/** One failed check, kept as a record so the product page can show what went wrong. */
export type CheckFailure = {
  id: string;
  productId: string;
  failedAt: string;
  source: CheckSource;
  kind: CheckFailureKind;
  error: string;
};

/**
 * After this many failed checks in a row, automatic checks stop: the product is skipped
 * by "Check due" until a manual refresh succeeds.
 */
export const PAUSE_CHECKS_AFTER_FAILURES = 3;

/**
 * - `ok`: the last check succeeded.
 * - `failing`: recent checks failed, but not enough to pause.
 * - `unavailable` / `unreachable`: paused; the last failure decides which.
 */
export type ProductCheckStatus = "ok" | "failing" | "unavailable" | "unreachable";

type CheckStatusFields = Pick<Product, "consecutiveFailures" | "lastFailureKind">;

export function getProductCheckStatus(product: CheckStatusFields): ProductCheckStatus {
  const failures = product.consecutiveFailures ?? 0;
  if (failures <= 0) {
    return "ok";
  }

  if (failures < PAUSE_CHECKS_AFTER_FAILURES) {
    return "failing";
  }

  return product.lastFailureKind === "unavailable" ? "unavailable" : "unreachable";
}

export function isProductCheckPaused(product: CheckStatusFields): boolean {
  return (product.consecutiveFailures ?? 0) >= PAUSE_CHECKS_AFTER_FAILURES;
}

export type PriceHistory = {
  id: string;
  productId: string;
  price: number;
  currency: string;
  checkedAt: string;
  source: "initial" | CheckSource;
};

export type NotificationEvent = {
  id: string;
  productId: string;
  type: NotificationType;
  price: number;
  previousPrice?: number;
  targetPrice?: number;
  message: string;
  createdAt: string;
  readAt?: string;
};

/** Everything the tracker stores, as one snapshot (import files, the in-memory repository). */
export type TrackerData = {
  version: 1;
  products: Product[];
  priceHistory: PriceHistory[];
  notifications: NotificationEvent[];
  checkFailures: CheckFailure[];
};

export type DashboardProduct = Product & {
  history: PriceHistory[];
  lowestPrice: number;
  notificationCount: number;
};

export type ProductDetailData = DashboardProduct & {
  /** Most recent failed checks, newest first. */
  recentCheckFailures: CheckFailure[];
};

export const EMPTY_TRACKER_DATA: TrackerData = {
  version: 1,
  products: [],
  priceHistory: [],
  notifications: [],
  checkFailures: [],
};
