import type { CheckCadence, Product } from "@/lib/domain";

export const NEW_PRODUCT_CHECK_HOURS = 6;
const STABLE_PRODUCT_CHECK_HOURS = 24;
const WATCHED_PRODUCT_CHECK_HOURS = 6;
const STABLE_AFTER_CHECKS = 4;
// Failed checks retry after 1h, 2h, 4h, ... up to once a day.
const FAILED_CHECK_BACKOFF_HOURS = 1;
const MAX_FAILED_CHECK_BACKOFF_HOURS = 24;

export function getNextCadence(
  product: Pick<Product, "consecutiveStableChecks" | "targetPrice">,
  changed: boolean,
): CheckCadence {
  if (product.targetPrice) {
    return "watched";
  }

  if (changed) {
    return "new";
  }

  return product.consecutiveStableChecks >= STABLE_AFTER_CHECKS ? "stable" : "new";
}

export function getCadenceHours(cadence: CheckCadence): number {
  if (cadence === "stable") {
    return STABLE_PRODUCT_CHECK_HOURS;
  }

  if (cadence === "watched") {
    return WATCHED_PRODUCT_CHECK_HOURS;
  }

  return NEW_PRODUCT_CHECK_HOURS;
}

export function getFailureBackoffHours(consecutiveFailures: number): number {
  return Math.min(
    FAILED_CHECK_BACKOFF_HOURS * 2 ** Math.max(0, consecutiveFailures - 1),
    MAX_FAILED_CHECK_BACKOFF_HOURS,
  );
}

export function addHours(isoDate: string, hours: number): string {
  return new Date(new Date(isoDate).getTime() + hours * 60 * 60 * 1000).toISOString();
}
