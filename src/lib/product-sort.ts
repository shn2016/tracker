import type { DashboardProduct } from "@/lib/domain";

export const PRODUCT_SORT_OPTIONS = [
  {
    value: "checked-desc",
    label: "Recently updated",
  },
  {
    value: "created-desc",
    label: "Recently added",
  },
  {
    value: "price-asc",
    label: "Price: low to high",
  },
  {
    value: "price-desc",
    label: "Price: high to low",
  },
] as const;

export type ProductSort = (typeof PRODUCT_SORT_OPTIONS)[number]["value"];

export const DEFAULT_PRODUCT_SORT: ProductSort = "checked-desc";

export function parseProductSort(value: string | null | undefined): ProductSort {
  return PRODUCT_SORT_OPTIONS.some((option) => option.value === value)
    ? (value as ProductSort)
    : DEFAULT_PRODUCT_SORT;
}

export function compareDashboardProducts(sort: ProductSort) {
  return (left: DashboardProduct, right: DashboardProduct): number => {
    if (sort === "created-desc") {
      return compareIsoDesc(left.createdAt, right.createdAt);
    }

    if (sort === "price-asc") {
      return left.currentPrice - right.currentPrice || compareIsoDesc(left.lastCheckedAt, right.lastCheckedAt);
    }

    if (sort === "price-desc") {
      return right.currentPrice - left.currentPrice || compareIsoDesc(left.lastCheckedAt, right.lastCheckedAt);
    }

    return compareIsoDesc(left.lastCheckedAt, right.lastCheckedAt);
  };
}

function compareIsoDesc(left: string, right: string): number {
  return right.localeCompare(left);
}
