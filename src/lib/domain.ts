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
  /** Scheduled checks that failed in a row; reset by the next successful check. */
  consecutiveFailures?: number;
  lastError?: string;
  lastFailedAt?: string;
  createdAt: string;
  updatedAt: string;
};

/** After this many failed checks in a row the stored price is shown as unavailable. */
export const UNAVAILABLE_AFTER_FAILURES = 5;

export function isProductUnavailable(product: Pick<Product, "consecutiveFailures">): boolean {
  return (product.consecutiveFailures ?? 0) >= UNAVAILABLE_AFTER_FAILURES;
}

export type PriceHistory = {
  id: string;
  productId: string;
  price: number;
  currency: string;
  checkedAt: string;
  source: "initial" | "manual" | "scheduled";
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

export type TrackerData = {
  version: 1;
  products: Product[];
  priceHistory: PriceHistory[];
  notifications: NotificationEvent[];
};

export type DashboardProduct = Product & {
  history: PriceHistory[];
  lowestPrice: number;
  notificationCount: number;
};

export const EMPTY_TRACKER_DATA: TrackerData = {
  version: 1,
  products: [],
  priceHistory: [],
  notifications: [],
};
