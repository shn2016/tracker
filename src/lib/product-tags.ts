import { isProductCheckPaused, type DashboardProduct } from "@/lib/domain";

export const PRODUCT_TAG_OPTIONS = [
  {
    value: "price-dropped",
    label: "Price dropped",
  },
  {
    value: "new-lows",
    label: "New lows",
  },
  {
    value: "paused-products",
    label: "Paused products",
  },
  {
    value: "at-target",
    label: "At target",
  },
] as const;

export type ProductTag = (typeof PRODUCT_TAG_OPTIONS)[number]["value"];

export function parseProductTag(value: string | null | undefined): ProductTag | undefined {
  return PRODUCT_TAG_OPTIONS.find((option) => option.value === value)?.value;
}

type TaggableProduct = Pick<
  DashboardProduct,
  "consecutiveFailures" | "currentPrice" | "history" | "lastFailureKind" | "targetPrice"
>;

/** The latest check is lower than the check before it. */
export function hasPriceDropped(product: TaggableProduct): boolean {
  const [previous, latest] = getLatestTwoChecks(product);
  return previous !== undefined && latest !== undefined && latest.price < previous.price;
}

/** The price just dropped, and the latest check is the lowest price on record. */
export function isNewLow(product: TaggableProduct): boolean {
  if (!hasPriceDropped(product)) {
    return false;
  }

  const [, latest] = getLatestTwoChecks(product);
  return product.history.every((entry) => latest!.price <= entry.price);
}

/** Automatic checks stopped: shown as "No longer available" or "Unable to check". */
export function isPausedProduct(product: TaggableProduct): boolean {
  return isProductCheckPaused(product);
}

export function isAtTarget(product: TaggableProduct): boolean {
  return product.targetPrice !== undefined && product.currentPrice <= product.targetPrice;
}

export function productMatchesTag(product: TaggableProduct, tag: ProductTag | undefined): boolean {
  if (tag === "price-dropped") {
    return hasPriceDropped(product);
  }

  if (tag === "new-lows") {
    return isNewLow(product);
  }

  if (tag === "paused-products") {
    return isPausedProduct(product);
  }

  if (tag === "at-target") {
    return isAtTarget(product);
  }

  return true;
}

function getLatestTwoChecks(
  product: TaggableProduct,
): [TaggableProduct["history"][number] | undefined, TaggableProduct["history"][number] | undefined] {
  const checks = [...product.history].sort((left, right) =>
    left.checkedAt.localeCompare(right.checkedAt),
  );
  return [checks.at(-2), checks.at(-1)];
}
