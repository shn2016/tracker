import type {
  CheckFailure,
  NotificationEvent,
  PriceHistory,
  Product,
  SiteId,
} from "@/lib/domain";

export type ProductFilter = {
  site?: SiteId;
};

/**
 * Which unread notifications to mark as read. Every field narrows the match; an empty
 * filter matches every unread notification.
 */
export type NotificationReadFilter = {
  notificationId?: string;
  productId?: string;
  /** Only notifications created at or before this ISO time. */
  createdBefore?: string;
};

/**
 * Persistence for the tracker. Implemented by Postgres (the app) and in memory (tests).
 *
 * Every method is atomic on its own. Use `transaction` to make several calls atomic
 * together; inside it, call methods on the repository passed to the callback.
 */
export interface TrackerRepository {
  transaction<T>(work: (repository: TrackerRepository) => Promise<T>): Promise<T>;
  /**
   * Inside a transaction: waits until no other transaction holds `key`, then holds it
   * until this transaction ends. Used where row locks can't help, e.g. two requests
   * adding the same new product.
   */
  lock(key: string): Promise<void>;

  /** Products, oldest first. */
  listProducts(filter?: ProductFilter): Promise<Product[]>;
  /** `forUpdate` (inside a transaction) blocks other writers of this product until commit. */
  getProduct(id: string, options?: { forUpdate?: boolean }): Promise<Product | undefined>;
  insertProduct(product: Product): Promise<void>;
  updateProduct(product: Product): Promise<void>;
  /** Deletes the product with its price history, notifications, and check failures. */
  deleteProduct(id: string): Promise<void>;

  /** Price history, oldest first; limited to the given products when provided. */
  listPriceHistory(productIds?: readonly string[]): Promise<PriceHistory[]>;
  insertPriceHistory(entries: readonly PriceHistory[]): Promise<void>;

  /** Notifications, newest first; at most `limit` when provided. */
  listNotifications(limit?: number): Promise<NotificationEvent[]>;
  getNotification(id: string): Promise<NotificationEvent | undefined>;
  insertNotifications(entries: readonly NotificationEvent[]): Promise<void>;
  /** Sets `readAt` on matching unread notifications. Returns how many changed. */
  markNotificationsRead(filter: NotificationReadFilter, readAt: string): Promise<number>;
  /** Unread notification count per product id (products with none are omitted). */
  countUnreadNotificationsByProduct(): Promise<Map<string, number>>;

  insertCheckFailure(failure: CheckFailure): Promise<void>;
  /** A product's failed checks, newest first. */
  listCheckFailures(productId: string, limit?: number): Promise<CheckFailure[]>;
}
