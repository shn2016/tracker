import { AlertTriangle } from "lucide-react";

import { isProductUnavailable, type Product } from "@/lib/domain";

/**
 * Shown once a product's last several scheduled checks all failed (e.g. the retailer
 * removed it): its stored price is no longer current and must not read as if it were.
 */
export function UnavailableBadge({
  product,
}: {
  product: Pick<Product, "consecutiveFailures" | "lastError">;
}): React.JSX.Element | null {
  if (!isProductUnavailable(product)) {
    return null;
  }

  return (
    <span
      className="inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-pill border border-red-300 bg-red-50 px-2 text-[0.7rem] font-black leading-none text-red-700"
      title={product.lastError ? `Last error: ${product.lastError}` : undefined}
    >
      <AlertTriangle aria-hidden="true" size={12} />
      Unavailable
    </span>
  );
}

/** Explains the badge on the product page, where there is room for the reason. */
export function UnavailableNotice({
  product,
}: {
  product: Pick<Product, "consecutiveFailures" | "lastError" | "lastFailedAt">;
}): React.JSX.Element | null {
  if (!isProductUnavailable(product)) {
    return null;
  }

  return (
    <p
      className="m-0 rounded-card border border-red-300 bg-red-50 px-3 py-2 text-sm font-bold text-red-700"
      role="status"
    >
      The last {product.consecutiveFailures} checks failed, so the price below may be out of
      date. {product.lastError ? `Last error: ${product.lastError}` : null}
    </p>
  );
}
