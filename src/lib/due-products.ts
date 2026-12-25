import type { Product } from "@/lib/domain";

type DueProduct = Pick<Product, "nextCheckAt"> | {
  nextCheckAt?: string;
};

export function countDueProducts(
  products: DueProduct[],
  now: Date = new Date(),
): number {
  return products.filter((product) => isProductDue(product, now)).length;
}

export function isProductDue(
  product: DueProduct,
  now: Date = new Date(),
): boolean {
  if (!product.nextCheckAt) {
    return true;
  }

  const nextCheckAt = new Date(product.nextCheckAt).getTime();
  return !Number.isFinite(nextCheckAt) || nextCheckAt <= now.getTime();
}
