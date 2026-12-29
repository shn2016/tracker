export type Migration = {
  /** Applied in id order; never rename or edit one that has shipped. Add a new one. */
  id: string;
  sql: string;
};

/*
 * Kept as TypeScript (not .sql files) so the Next.js build bundles them and the
 * migration runner needs no file-system lookups wherever it runs.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    id: "0001_initial_schema",
    sql: `
      CREATE TABLE products (
        id text PRIMARY KEY,
        title text NOT NULL,
        url text NOT NULL UNIQUE,
        site text NOT NULL CHECK (site IN ('bunnings', 'jb-hi-fi', 'chemist-warehouse')),
        image_url text,
        sku text,
        retailer_product_id text,
        current_price numeric(12, 2) NOT NULL,
        currency text NOT NULL,
        target_price numeric(12, 2) CHECK (target_price > 0),
        competitor_checked_at timestamptz,
        competitor_offers jsonb,
        check_cadence text NOT NULL CHECK (check_cadence IN ('new', 'stable', 'watched')),
        consecutive_stable_checks integer NOT NULL DEFAULT 0,
        consecutive_failures integer NOT NULL DEFAULT 0,
        last_error text,
        last_failed_at timestamptz,
        last_failure_kind text CHECK (last_failure_kind IN ('unavailable', 'error')),
        last_checked_at timestamptz NOT NULL,
        last_change_at timestamptz,
        next_check_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL,
        updated_at timestamptz NOT NULL
      );

      CREATE INDEX products_site_idx ON products (site);
      CREATE INDEX products_next_check_at_idx ON products (next_check_at);

      CREATE TABLE price_history (
        id text PRIMARY KEY,
        product_id text NOT NULL REFERENCES products (id) ON DELETE CASCADE,
        price numeric(12, 2) NOT NULL,
        currency text NOT NULL,
        checked_at timestamptz NOT NULL,
        source text NOT NULL CHECK (source IN ('initial', 'manual', 'scheduled'))
      );

      CREATE INDEX price_history_product_checked_at_idx ON price_history (product_id, checked_at);

      CREATE TABLE notifications (
        id text PRIMARY KEY,
        product_id text NOT NULL REFERENCES products (id) ON DELETE CASCADE,
        type text NOT NULL CHECK (type IN ('price-drop', 'target-reached')),
        price numeric(12, 2) NOT NULL,
        previous_price numeric(12, 2),
        target_price numeric(12, 2),
        message text NOT NULL,
        created_at timestamptz NOT NULL,
        read_at timestamptz
      );

      CREATE INDEX notifications_created_at_idx ON notifications (created_at DESC);
      CREATE INDEX notifications_unread_product_idx ON notifications (product_id) WHERE read_at IS NULL;

      CREATE TABLE check_failures (
        id text PRIMARY KEY,
        product_id text NOT NULL REFERENCES products (id) ON DELETE CASCADE,
        failed_at timestamptz NOT NULL,
        source text NOT NULL CHECK (source IN ('manual', 'scheduled')),
        kind text NOT NULL CHECK (kind IN ('unavailable', 'error')),
        error text NOT NULL
      );

      CREATE INDEX check_failures_product_failed_at_idx ON check_failures (product_id, failed_at DESC);
    `,
  },
];
