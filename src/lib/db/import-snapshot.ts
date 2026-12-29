import { z } from "zod";

import { SUPPORTED_SITES, type TrackerData } from "@/lib/domain";
import type { TrackerRepository } from "@/lib/repository/types";

const isoDate = z.iso.datetime({ offset: true });
const price = z.number().nonnegative();

const competitorOfferSchema = z.object({
  checkedAt: isoDate,
  currency: z.string(),
  error: z.string().optional(),
  price: price.optional(),
  retailerId: z.string(),
  retailerLabel: z.string(),
  status: z.enum(["error", "found", "not-found"]),
  title: z.string().optional(),
  url: z.string().optional(),
});

const productSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  url: z.string().min(1),
  site: z.enum(SUPPORTED_SITES),
  imageUrl: z.string().optional(),
  sku: z.string().optional(),
  productId: z.string().optional(),
  currentPrice: price,
  currency: z.string(),
  targetPrice: z.number().positive().optional(),
  competitorCheckedAt: isoDate.optional(),
  competitorOffers: z.array(competitorOfferSchema).optional(),
  checkCadence: z.enum(["new", "stable", "watched"]),
  consecutiveStableChecks: z.number().int().nonnegative(),
  lastCheckedAt: isoDate,
  lastChangeAt: isoDate.optional(),
  nextCheckAt: isoDate,
  consecutiveFailures: z.number().int().nonnegative().optional(),
  lastError: z.string().optional(),
  lastFailedAt: isoDate.optional(),
  lastFailureKind: z.enum(["unavailable", "error"]).optional(),
  createdAt: isoDate,
  updatedAt: isoDate,
});

const priceHistorySchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  price,
  currency: z.string(),
  checkedAt: isoDate,
  source: z.enum(["initial", "manual", "scheduled"]),
});

const notificationSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  type: z.enum(["price-drop", "target-reached"]),
  price,
  previousPrice: price.optional(),
  targetPrice: price.optional(),
  message: z.string(),
  createdAt: isoDate,
  readAt: isoDate.optional(),
});

const checkFailureSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  failedAt: isoDate,
  source: z.enum(["manual", "scheduled"]),
  kind: z.enum(["unavailable", "error"]),
  error: z.string(),
});

/** The JSON file format the tracker used before Postgres (`data/tracker.local.json`). */
const snapshotSchema = z.object({
  version: z.literal(1).default(1),
  products: z.array(productSchema).default([]),
  priceHistory: z.array(priceHistorySchema).default([]),
  notifications: z.array(notificationSchema).default([]),
  checkFailures: z.array(checkFailureSchema).default([]),
});

/** Validates a parsed JSON snapshot; throws a readable error naming the bad fields. */
export function parseTrackerSnapshot(value: unknown): TrackerData {
  const result = snapshotSchema.safeParse(value);
  if (!result.success) {
    throw new Error(`Invalid tracker data file:\n${z.prettifyError(result.error)}`);
  }

  return result.data;
}

export type ImportResult = {
  products: number;
  priceHistory: number;
  notifications: number;
  checkFailures: number;
  /** Products already in the database (same id), left untouched with their records. */
  skippedProducts: number;
  /** Records whose product is not in the file. */
  skippedOrphans: number;
};

/**
 * Copies a snapshot into the repository in one transaction. Safe to re-run: products
 * that already exist (by id) are skipped together with their history, notifications,
 * and failures, so nothing is duplicated or overwritten.
 */
export async function importTrackerData(
  repository: TrackerRepository,
  data: TrackerData,
): Promise<ImportResult> {
  return repository.transaction(async (transaction) => {
    const existingIds = new Set((await transaction.listProducts()).map((product) => product.id));
    const fileProductIds = new Set(data.products.map((product) => product.id));
    const products = data.products.filter((product) => !existingIds.has(product.id));
    const importedIds = new Set(products.map((product) => product.id));
    const belongsToImported = (entry: { productId: string }) => importedIds.has(entry.productId);

    const priceHistory = data.priceHistory.filter(belongsToImported);
    const notifications = data.notifications.filter(belongsToImported);
    const checkFailures = data.checkFailures.filter(belongsToImported);
    const skippedOrphans = [
      ...data.priceHistory,
      ...data.notifications,
      ...data.checkFailures,
    ].filter((entry) => !fileProductIds.has(entry.productId)).length;

    for (const product of products) {
      await transaction.insertProduct(product);
    }
    await transaction.insertPriceHistory(priceHistory);
    await transaction.insertNotifications(notifications);
    for (const failure of checkFailures) {
      await transaction.insertCheckFailure(failure);
    }

    return {
      products: products.length,
      priceHistory: priceHistory.length,
      notifications: notifications.length,
      checkFailures: checkFailures.length,
      skippedProducts: data.products.length - products.length,
      skippedOrphans,
    };
  });
}
