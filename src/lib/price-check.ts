import { addHours, getCadenceHours, getNextCadence } from "@/lib/check-schedule";
import type { CheckSource, NotificationEvent, PriceHistory, Product } from "@/lib/domain";
import { formatCurrency, roundPrice } from "@/lib/money";

export type PriceCheckRecords = {
  history: PriceHistory;
  notifications: NotificationEvent[];
};

/**
 * Applies a successful price observation to `product` (mutating it) and returns the
 * history entry and notifications to save alongside it.
 */
export function applyPriceCheck({
  product,
  price,
  currency,
  checkedAt,
  source,
  cadenceHours = (hours) => hours,
}: {
  product: Product;
  price: number;
  currency: string;
  checkedAt: string;
  source: CheckSource;
  /** Turns cadence hours into the actual delay (the service adds jitter). */
  cadenceHours?: (hours: number) => number;
}): PriceCheckRecords {
  const previousPrice = product.currentPrice;
  const roundedPrice = roundPrice(price);
  const changed = previousPrice !== roundedPrice;
  const notifications: NotificationEvent[] = [];

  product.currentPrice = roundedPrice;
  product.currency = currency;
  product.lastCheckedAt = checkedAt;
  product.updatedAt = checkedAt;
  product.consecutiveStableChecks = changed ? 0 : product.consecutiveStableChecks + 1;
  // A successful check ends any failure streak, and with it a paused schedule.
  delete product.consecutiveFailures;
  delete product.lastError;
  delete product.lastFailedAt;
  delete product.lastFailureKind;

  if (changed) {
    product.lastChangeAt = checkedAt;
  }

  if (roundedPrice < previousPrice) {
    notifications.push(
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
    notifications.push(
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
  product.nextCheckAt = addHours(checkedAt, cadenceHours(getCadenceHours(product.checkCadence)));

  return {
    history: createHistory(product, roundedPrice, checkedAt, source),
    notifications,
  };
}

export function createHistory(
  product: Pick<Product, "currency" | "id">,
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

export function createNotification({
  product,
  type,
  price,
  previousPrice,
  targetPrice,
  createdAt,
}: {
  product: Pick<Product, "currency" | "id" | "title">;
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

  const notification: NotificationEvent = {
    id: crypto.randomUUID(),
    productId: product.id,
    type,
    price,
    message,
    createdAt,
  };
  if (previousPrice !== undefined) {
    notification.previousPrice = previousPrice;
  }
  if (targetPrice !== undefined) {
    notification.targetPrice = targetPrice;
  }

  return notification;
}
