import clsx from "clsx";
import { CircleAlert, CloudOff, PackageX, type LucideIcon } from "lucide-react";

import { formatProductDisplayTime } from "@/components/product-card";
import {
  getProductCheckStatus,
  PAUSE_CHECKS_AFTER_FAILURES,
  type CheckFailure,
  type CheckFailureKind,
  type Product,
  type ProductCheckStatus,
} from "@/lib/domain";

type CheckStatusProduct = Pick<
  Product,
  "consecutiveFailures" | "lastError" | "lastFailedAt" | "lastFailureKind"
>;

type FailedStatus = Exclude<ProductCheckStatus, "ok">;

const STATUS_DISPLAY: Record<
  FailedStatus,
  { icon: LucideIcon; label: string; toneClassName: string }
> = {
  failing: {
    icon: CircleAlert,
    label: "Check failed",
    toneClassName: "border-amber-300 bg-amber-50 text-amber-800",
  },
  unavailable: {
    icon: PackageX,
    label: "No longer available",
    toneClassName: "border-red-300 bg-red-50 text-red-700",
  },
  unreachable: {
    icon: CloudOff,
    label: "Unable to check",
    toneClassName: "border-red-300 bg-red-50 text-red-700",
  },
};

/**
 * Flags a product whose recent checks failed. Once checks are paused (after
 * PAUSE_CHECKS_AFTER_FAILURES in a row) its stored price is no longer current and must
 * not read as if it were.
 */
export function CheckStatusBadge({
  product,
}: {
  product: CheckStatusProduct;
}): React.JSX.Element | null {
  const status = getProductCheckStatus(product);
  if (status === "ok") {
    return null;
  }

  const { icon: Icon, label, toneClassName } = STATUS_DISPLAY[status];

  return (
    <span
      className={clsx(
        "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-pill border px-2 text-[0.7rem] font-black leading-none",
        toneClassName,
      )}
      data-check-status={status}
      title={product.lastError ? `Last error: ${product.lastError}` : undefined}
    >
      <Icon aria-hidden="true" size={12} />
      {label}
    </span>
  );
}

/** Explains the badge on the product page, where there is room for the reason and history. */
export function CheckStatusNotice({
  product,
  recentFailures = [],
}: {
  product: CheckStatusProduct;
  recentFailures?: CheckFailure[];
}): React.JSX.Element | null {
  const status = getProductCheckStatus(product);
  if (status === "ok") {
    return null;
  }

  const { icon: Icon, label, toneClassName } = STATUS_DISPLAY[status];
  const failures = product.consecutiveFailures ?? 0;

  return (
    <section
      aria-label="Check status"
      className={clsx("grid gap-2 rounded-card border px-3 py-3 text-sm font-bold", toneClassName)}
      data-check-status={status}
      role="status"
    >
      <p className="m-0 flex items-center gap-2 text-base font-black">
        <Icon aria-hidden="true" size={18} />
        {status === "failing" ? label : `${label}: automatic checks paused`}
      </p>
      <p className="m-0">{describeStatus(status, failures)}</p>
      {product.lastError ? <p className="m-0">Last error: {product.lastError}</p> : null}
      {recentFailures.length ? (
        <details className="group">
          <summary className="cursor-pointer font-black">
            Recent failed checks ({recentFailures.length})
          </summary>
          <ul className="m-0 mt-2 grid list-none gap-1.5 p-0">
            {recentFailures.map((failure) => (
              <li
                className="grid gap-0.5 rounded-control border border-current/20 bg-white/60 px-2.5 py-1.5"
                key={failure.id}
              >
                <span className="text-xs font-black uppercase">
                  {formatProductDisplayTime(failure.failedAt)} · {formatSource(failure.source)} ·{" "}
                  {formatFailureKind(failure.kind)}
                </span>
                <span className="break-words">{failure.error}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function describeStatus(status: FailedStatus, failures: number): string {
  if (status === "failing") {
    const remaining = PAUSE_CHECKS_AFTER_FAILURES - failures;
    return `The last ${pluralizeChecks(failures)} failed, so the price below may be out of date. Automatic checks pause after ${remaining} more ${remaining === 1 ? "failure" : "failures"} in a row.`;
  }

  const reason = status === "unavailable"
    ? "the retailer no longer shows this product"
    : "the retailer page could not be checked";

  return `The last ${pluralizeChecks(failures)} failed because ${reason}. "Check due" now skips this product and the price below may be out of date. Refresh the price to try again; a successful check resumes automatic checks.`;
}

function pluralizeChecks(count: number): string {
  return count === 1 ? "check" : `${count} checks`;
}

function formatSource(source: CheckFailure["source"]): string {
  return source === "manual" ? "Manual refresh" : "Scheduled check";
}

function formatFailureKind(kind: CheckFailureKind): string {
  return kind === "unavailable" ? "Not available" : "Check error";
}
