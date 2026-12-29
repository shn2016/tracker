import { isProductCheckPaused, type Product } from "@/lib/domain";

type DueProduct = Partial<Pick<Product, "consecutiveFailures" | "lastFailureKind" | "nextCheckAt">>;

export function countDueProducts(
  products: DueProduct[],
  now: Date = new Date(),
): number {
  return products.filter((product) => isProductDue(product, now)).length;
}

/**
 * A product is due once its next check time has passed (a missing or invalid time counts
 * as due). Paused products, the ones whose last few checks all failed, are never due:
 * only a manual refresh can bring them back.
 */
export function isProductDue(
  product: DueProduct,
  now: Date = new Date(),
): boolean {
  if (isProductCheckPaused(product)) {
    return false;
  }

  if (!product.nextCheckAt) {
    return true;
  }

  const nextCheckAt = new Date(product.nextCheckAt).getTime();
  return !Number.isFinite(nextCheckAt) || nextCheckAt <= now.getTime();
}
