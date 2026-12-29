import type { Pool, PoolClient, QueryResultRow } from "pg";

import type {
  CheckFailure,
  CheckFailureKind,
  CheckSource,
  CompetitorOffer,
  NotificationEvent,
  NotificationType,
  PriceHistory,
  Product,
  SiteId,
} from "@/lib/domain";
import type {
  NotificationReadFilter,
  ProductFilter,
  TrackerRepository,
} from "@/lib/repository/types";

type Queryable = Pick<Pool | PoolClient, "query">;

const PRODUCT_COLUMNS = [
  "id",
  "title",
  "url",
  "site",
  "image_url",
  "sku",
  "retailer_product_id",
  "current_price",
  "currency",
  "target_price",
  "competitor_checked_at",
  "competitor_offers",
  "check_cadence",
  "consecutive_stable_checks",
  "consecutive_failures",
  "last_error",
  "last_failed_at",
  "last_failure_kind",
  "last_checked_at",
  "last_change_at",
  "next_check_at",
  "created_at",
  "updated_at",
] as const;

const PRODUCT_COLUMN_LIST = PRODUCT_COLUMNS.join(", ");

export class PostgresTrackerRepository implements TrackerRepository {
  private readonly db: Queryable;

  /**
   * @param pool Connection pool; transactions take a dedicated client from it.
   * @param client Set only for the repository handed to a transaction callback.
   */
  constructor(
    private readonly pool: Pool,
    private readonly client?: PoolClient,
  ) {
    this.db = client ?? pool;
  }

  async transaction<T>(work: (repository: TrackerRepository) => Promise<T>): Promise<T> {
    if (this.client) {
      return work(this);
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(new PostgresTrackerRepository(this.pool, client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async lock(key: string): Promise<void> {
    if (!this.client) {
      throw new Error("lock() must be called inside a transaction.");
    }

    await this.db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
  }

  async listProducts(filter: ProductFilter = {}): Promise<Product[]> {
    const { rows } = await this.db.query<ProductRow>(
      `SELECT ${PRODUCT_COLUMN_LIST} FROM products
       WHERE ($1::text IS NULL OR site = $1)
       ORDER BY created_at, id`,
      [filter.site ?? null],
    );
    return rows.map(toProduct);
  }

  async getProduct(id: string, options: { forUpdate?: boolean } = {}): Promise<Product | undefined> {
    const lockClause = options.forUpdate && this.client ? "FOR UPDATE" : "";
    const { rows } = await this.db.query<ProductRow>(
      `SELECT ${PRODUCT_COLUMN_LIST} FROM products WHERE id = $1 ${lockClause}`,
      [id],
    );
    return rows[0] ? toProduct(rows[0]) : undefined;
  }

  async insertProduct(product: Product): Promise<void> {
    const values = toProductValues(product);
    const placeholders = values.map((_, index) => `$${index + 1}`).join(", ");
    await this.db.query(
      `INSERT INTO products (${PRODUCT_COLUMN_LIST}) VALUES (${placeholders})`,
      values,
    );
  }

  async updateProduct(product: Product): Promise<void> {
    const values = toProductValues(product);
    const assignments = PRODUCT_COLUMNS.slice(1)
      .map((column, index) => `${column} = $${index + 2}`)
      .join(", ");
    const result = await this.db.query(`UPDATE products SET ${assignments} WHERE id = $1`, values);
    if (result.rowCount === 0) {
      throw new Error(`Product ${product.id} does not exist.`);
    }
  }

  async deleteProduct(id: string): Promise<void> {
    // History, notifications, and check failures go with it (ON DELETE CASCADE).
    await this.db.query("DELETE FROM products WHERE id = $1", [id]);
  }

  async listPriceHistory(productIds?: readonly string[]): Promise<PriceHistory[]> {
    const { rows } = await this.db.query<PriceHistoryRow>(
      `SELECT id, product_id, price, currency, checked_at, source FROM price_history
       WHERE ($1::text[] IS NULL OR product_id = ANY($1))
       ORDER BY checked_at, id`,
      [productIds ? [...productIds] : null],
    );
    return rows.map(toPriceHistory);
  }

  async insertPriceHistory(entries: readonly PriceHistory[]): Promise<void> {
    for (const entry of entries) {
      await this.db.query(
        `INSERT INTO price_history (id, product_id, price, currency, checked_at, source)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [entry.id, entry.productId, entry.price, entry.currency, entry.checkedAt, entry.source],
      );
    }
  }

  async listNotifications(limit?: number): Promise<NotificationEvent[]> {
    const { rows } = await this.db.query<NotificationRow>(
      `SELECT ${NOTIFICATION_COLUMN_LIST} FROM notifications ORDER BY created_at DESC, id LIMIT $1`,
      [limit ?? null],
    );
    return rows.map(toNotification);
  }

  async getNotification(id: string): Promise<NotificationEvent | undefined> {
    const { rows } = await this.db.query<NotificationRow>(
      `SELECT ${NOTIFICATION_COLUMN_LIST} FROM notifications WHERE id = $1`,
      [id],
    );
    return rows[0] ? toNotification(rows[0]) : undefined;
  }

  async insertNotifications(entries: readonly NotificationEvent[]): Promise<void> {
    for (const entry of entries) {
      await this.db.query(
        `INSERT INTO notifications (${NOTIFICATION_COLUMN_LIST})
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          entry.id,
          entry.productId,
          entry.type,
          entry.price,
          entry.previousPrice ?? null,
          entry.targetPrice ?? null,
          entry.message,
          entry.createdAt,
          entry.readAt ?? null,
        ],
      );
    }
  }

  async markNotificationsRead(filter: NotificationReadFilter, readAt: string): Promise<number> {
    const result = await this.db.query(
      `UPDATE notifications SET read_at = $1
       WHERE read_at IS NULL
         AND ($2::text IS NULL OR id = $2)
         AND ($3::text IS NULL OR product_id = $3)
         AND ($4::timestamptz IS NULL OR created_at <= $4)`,
      [readAt, filter.notificationId ?? null, filter.productId ?? null, filter.createdBefore ?? null],
    );
    return result.rowCount ?? 0;
  }

  async countUnreadNotificationsByProduct(): Promise<Map<string, number>> {
    const { rows } = await this.db.query<{ product_id: string; count: string }>(
      `SELECT product_id, count(*) AS count FROM notifications
       WHERE read_at IS NULL GROUP BY product_id`,
    );
    return new Map(rows.map((row) => [row.product_id, Number(row.count)]));
  }

  async insertCheckFailure(failure: CheckFailure): Promise<void> {
    await this.db.query(
      `INSERT INTO check_failures (id, product_id, failed_at, source, kind, error)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [failure.id, failure.productId, failure.failedAt, failure.source, failure.kind, failure.error],
    );
  }

  async listCheckFailures(productId: string, limit?: number): Promise<CheckFailure[]> {
    const { rows } = await this.db.query<CheckFailureRow>(
      `SELECT id, product_id, failed_at, source, kind, error FROM check_failures
       WHERE product_id = $1 ORDER BY failed_at DESC, id LIMIT $2`,
      [productId, limit ?? null],
    );
    return rows.map(toCheckFailure);
  }
}

type ProductRow = QueryResultRow & {
  id: string;
  title: string;
  url: string;
  site: SiteId;
  image_url: string | null;
  sku: string | null;
  retailer_product_id: string | null;
  current_price: string;
  currency: string;
  target_price: string | null;
  competitor_checked_at: Date | null;
  competitor_offers: CompetitorOffer[] | null;
  check_cadence: Product["checkCadence"];
  consecutive_stable_checks: number;
  consecutive_failures: number;
  last_error: string | null;
  last_failed_at: Date | null;
  last_failure_kind: CheckFailureKind | null;
  last_checked_at: Date;
  last_change_at: Date | null;
  next_check_at: Date;
  created_at: Date;
  updated_at: Date;
};

function toProduct(row: ProductRow): Product {
  return withoutUndefined({
    id: row.id,
    title: row.title,
    url: row.url,
    site: row.site,
    imageUrl: row.image_url ?? undefined,
    sku: row.sku ?? undefined,
    productId: row.retailer_product_id ?? undefined,
    currentPrice: Number(row.current_price),
    currency: row.currency,
    targetPrice: toOptionalNumber(row.target_price),
    competitorCheckedAt: toOptionalIso(row.competitor_checked_at),
    competitorOffers: row.competitor_offers ?? undefined,
    checkCadence: row.check_cadence,
    consecutiveStableChecks: row.consecutive_stable_checks,
    consecutiveFailures: row.consecutive_failures || undefined,
    lastError: row.last_error ?? undefined,
    lastFailedAt: toOptionalIso(row.last_failed_at),
    lastFailureKind: row.last_failure_kind ?? undefined,
    lastCheckedAt: row.last_checked_at.toISOString(),
    lastChangeAt: toOptionalIso(row.last_change_at),
    nextCheckAt: row.next_check_at.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  });
}

/** Values in PRODUCT_COLUMNS order. */
function toProductValues(product: Product): unknown[] {
  return [
    product.id,
    product.title,
    product.url,
    product.site,
    product.imageUrl ?? null,
    product.sku ?? null,
    product.productId ?? null,
    product.currentPrice,
    product.currency,
    product.targetPrice ?? null,
    product.competitorCheckedAt ?? null,
    // Serialized by hand: pg would turn a JS array into a Postgres array, not JSON.
    product.competitorOffers ? JSON.stringify(product.competitorOffers) : null,
    product.checkCadence,
    product.consecutiveStableChecks,
    product.consecutiveFailures ?? 0,
    product.lastError ?? null,
    product.lastFailedAt ?? null,
    product.lastFailureKind ?? null,
    product.lastCheckedAt,
    product.lastChangeAt ?? null,
    product.nextCheckAt,
    product.createdAt,
    product.updatedAt,
  ];
}

type PriceHistoryRow = QueryResultRow & {
  id: string;
  product_id: string;
  price: string;
  currency: string;
  checked_at: Date;
  source: PriceHistory["source"];
};

function toPriceHistory(row: PriceHistoryRow): PriceHistory {
  return {
    id: row.id,
    productId: row.product_id,
    price: Number(row.price),
    currency: row.currency,
    checkedAt: row.checked_at.toISOString(),
    source: row.source,
  };
}

const NOTIFICATION_COLUMN_LIST =
  "id, product_id, type, price, previous_price, target_price, message, created_at, read_at";

type NotificationRow = QueryResultRow & {
  id: string;
  product_id: string;
  type: NotificationType;
  price: string;
  previous_price: string | null;
  target_price: string | null;
  message: string;
  created_at: Date;
  read_at: Date | null;
};

function toNotification(row: NotificationRow): NotificationEvent {
  return withoutUndefined({
    id: row.id,
    productId: row.product_id,
    type: row.type,
    price: Number(row.price),
    previousPrice: toOptionalNumber(row.previous_price),
    targetPrice: toOptionalNumber(row.target_price),
    message: row.message,
    createdAt: row.created_at.toISOString(),
    readAt: toOptionalIso(row.read_at),
  });
}

type CheckFailureRow = QueryResultRow & {
  id: string;
  product_id: string;
  failed_at: Date;
  source: CheckSource;
  kind: CheckFailureKind;
  error: string;
};

function toCheckFailure(row: CheckFailureRow): CheckFailure {
  return {
    id: row.id,
    productId: row.product_id,
    failedAt: row.failed_at.toISOString(),
    source: row.source,
    kind: row.kind,
    error: row.error,
  };
}

function toOptionalNumber(value: string | null): number | undefined {
  return value === null ? undefined : Number(value);
}

function toOptionalIso(value: Date | null): string | undefined {
  return value ? value.toISOString() : undefined;
}

/** Optional fields are left out rather than set to undefined, matching stored JSON. */
function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}
