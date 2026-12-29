import {
  EMPTY_TRACKER_DATA,
  type CheckFailure,
  type NotificationEvent,
  type PriceHistory,
  type Product,
  type TrackerData,
} from "@/lib/domain";
import type {
  NotificationReadFilter,
  ProductFilter,
  TrackerRepository,
} from "@/lib/repository/types";

/**
 * In-memory repository with the same semantics as the Postgres one: transactions are
 * serialized and all-or-nothing, and callers only ever get copies (mutating a returned
 * product changes nothing until it is saved). Used by tests.
 */
export class MemoryTrackerRepository implements TrackerRepository {
  private state: TrackerData;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(seed: Partial<TrackerData> = {}) {
    this.state = structuredClone({ ...EMPTY_TRACKER_DATA, ...seed });
  }

  /** A copy of everything stored. */
  snapshot(): TrackerData {
    return structuredClone(this.state);
  }

  /** Edits the stored data directly, as another process would. For test setup. */
  async mutate(edit: (data: TrackerData) => void): Promise<void> {
    await this.transaction(async (repository) => {
      edit((repository as MemoryTransaction).data);
    });
  }

  transaction<T>(work: (repository: TrackerRepository) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const draft = structuredClone(this.state);
      const result = await work(new MemoryTransaction(draft));
      this.state = draft;
      return result;
    });

    this.queue = run.catch(() => undefined);
    return run;
  }

  async lock(): Promise<void> {
    // Transactions already run one at a time.
  }

  listProducts(filter?: ProductFilter): Promise<Product[]> {
    return this.read().listProducts(filter);
  }

  getProduct(id: string): Promise<Product | undefined> {
    return this.read().getProduct(id);
  }

  insertProduct(product: Product): Promise<void> {
    return this.transaction((repository) => repository.insertProduct(product));
  }

  updateProduct(product: Product): Promise<void> {
    return this.transaction((repository) => repository.updateProduct(product));
  }

  deleteProduct(id: string): Promise<void> {
    return this.transaction((repository) => repository.deleteProduct(id));
  }

  listPriceHistory(productIds?: readonly string[]): Promise<PriceHistory[]> {
    return this.read().listPriceHistory(productIds);
  }

  insertPriceHistory(entries: readonly PriceHistory[]): Promise<void> {
    return this.transaction((repository) => repository.insertPriceHistory(entries));
  }

  listNotifications(limit?: number): Promise<NotificationEvent[]> {
    return this.read().listNotifications(limit);
  }

  getNotification(id: string): Promise<NotificationEvent | undefined> {
    return this.read().getNotification(id);
  }

  insertNotifications(entries: readonly NotificationEvent[]): Promise<void> {
    return this.transaction((repository) => repository.insertNotifications(entries));
  }

  markNotificationsRead(filter: NotificationReadFilter, readAt: string): Promise<number> {
    return this.transaction((repository) => repository.markNotificationsRead(filter, readAt));
  }

  countUnreadNotificationsByProduct(): Promise<Map<string, number>> {
    return this.read().countUnreadNotificationsByProduct();
  }

  insertCheckFailure(failure: CheckFailure): Promise<void> {
    return this.transaction((repository) => repository.insertCheckFailure(failure));
  }

  listCheckFailures(productId: string, limit?: number): Promise<CheckFailure[]> {
    return this.read().listCheckFailures(productId, limit);
  }

  private read(): MemoryTransaction {
    return new MemoryTransaction(this.state);
  }
}

class MemoryTransaction implements TrackerRepository {
  constructor(readonly data: TrackerData) {}

  async transaction<T>(work: (repository: TrackerRepository) => Promise<T>): Promise<T> {
    return work(this);
  }

  async lock(): Promise<void> {}

  async listProducts(filter: ProductFilter = {}): Promise<Product[]> {
    return copy(
      this.data.products
        .filter((product) => !filter.site || product.site === filter.site)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    );
  }

  async getProduct(id: string): Promise<Product | undefined> {
    return copy(this.data.products.find((product) => product.id === id));
  }

  async insertProduct(product: Product): Promise<void> {
    if (this.data.products.some((entry) => entry.id === product.id)) {
      throw new Error(`Product ${product.id} already exists.`);
    }

    if (this.data.products.some((entry) => entry.url === product.url)) {
      throw new Error(`A product with URL ${product.url} already exists.`);
    }

    this.data.products.push(copy(product));
  }

  async updateProduct(product: Product): Promise<void> {
    const index = this.data.products.findIndex((entry) => entry.id === product.id);
    if (index === -1) {
      throw new Error(`Product ${product.id} does not exist.`);
    }

    this.data.products[index] = copy(product);
  }

  async deleteProduct(id: string): Promise<void> {
    this.data.products = this.data.products.filter((entry) => entry.id !== id);
    this.data.priceHistory = this.data.priceHistory.filter((entry) => entry.productId !== id);
    this.data.notifications = this.data.notifications.filter((entry) => entry.productId !== id);
    this.data.checkFailures = this.data.checkFailures.filter((entry) => entry.productId !== id);
  }

  async listPriceHistory(productIds?: readonly string[]): Promise<PriceHistory[]> {
    const ids = productIds ? new Set(productIds) : undefined;
    return copy(
      this.data.priceHistory
        .filter((entry) => !ids || ids.has(entry.productId))
        .sort((a, b) => a.checkedAt.localeCompare(b.checkedAt)),
    );
  }

  async insertPriceHistory(entries: readonly PriceHistory[]): Promise<void> {
    for (const entry of entries) {
      this.assertProductExists(entry.productId);
      this.data.priceHistory.push(copy(entry));
    }
  }

  async listNotifications(limit?: number): Promise<NotificationEvent[]> {
    const notifications = [...this.data.notifications].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
    );
    return copy(limit === undefined ? notifications : notifications.slice(0, limit));
  }

  async getNotification(id: string): Promise<NotificationEvent | undefined> {
    return copy(this.data.notifications.find((entry) => entry.id === id));
  }

  async insertNotifications(entries: readonly NotificationEvent[]): Promise<void> {
    for (const entry of entries) {
      this.assertProductExists(entry.productId);
      this.data.notifications.push(copy(entry));
    }
  }

  async markNotificationsRead(filter: NotificationReadFilter, readAt: string): Promise<number> {
    let marked = 0;
    for (const notification of this.data.notifications) {
      if (!notification.readAt && matchesReadFilter(notification, filter)) {
        notification.readAt = readAt;
        marked += 1;
      }
    }

    return marked;
  }

  async countUnreadNotificationsByProduct(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const notification of this.data.notifications) {
      if (!notification.readAt) {
        counts.set(notification.productId, (counts.get(notification.productId) ?? 0) + 1);
      }
    }

    return counts;
  }

  async insertCheckFailure(failure: CheckFailure): Promise<void> {
    this.assertProductExists(failure.productId);
    this.data.checkFailures.push(copy(failure));
  }

  async listCheckFailures(productId: string, limit?: number): Promise<CheckFailure[]> {
    const failures = this.data.checkFailures
      .filter((entry) => entry.productId === productId)
      .sort((a, b) => b.failedAt.localeCompare(a.failedAt));

    return copy(limit === undefined ? failures : failures.slice(0, limit));
  }

  /** Mirrors the database's foreign keys. */
  private assertProductExists(productId: string): void {
    if (!this.data.products.some((product) => product.id === productId)) {
      throw new Error(`Product ${productId} does not exist.`);
    }
  }
}

function matchesReadFilter(
  notification: NotificationEvent,
  { createdBefore, notificationId, productId }: NotificationReadFilter,
): boolean {
  return (
    (!notificationId || notification.id === notificationId) &&
    (!productId || notification.productId === productId) &&
    (!createdBefore || notification.createdAt <= createdBefore)
  );
}

function copy<T>(value: T): T {
  return value === undefined ? value : structuredClone(value);
}
