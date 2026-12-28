/* eslint-disable @next/next/no-img-element */
import clsx from "clsx";
import { Bell } from "lucide-react";
import Link from "next/link";

import { ProductListActions } from "@/components/product-actions";
import { RetailerLogo } from "@/components/retailer-logo";
import { UnavailableBadge } from "@/components/unavailable-badge";
import { getBrandStyle } from "@/lib/brand-styles";
import type { DashboardProduct, PriceHistory } from "@/lib/domain";
import { formatCurrency } from "@/lib/money";
import { getProductLookupLabel, getProductLookupValue } from "@/lib/product-identifiers";
import { formatBriefRelativeTime } from "@/lib/relative-time";

export function ProductCard({
  product,
  returnHref,
}: {
  product: DashboardProduct;
  returnHref?: string;
}): React.JSX.Element {
  const brandStyle = getBrandStyle(product.site);
  const lookupValue = getProductLookupValue(product);
  const productHref = returnHref
    ? `/products/${product.id}?${new URLSearchParams({ from: returnHref }).toString()}`
    : `/products/${product.id}`;

  return (
    <article
      className={clsx(
        "group relative cursor-pointer rounded-card border border-line bg-surface p-2.5 shadow-tight transition hover:border-neutral-300 hover:bg-surface-muted hover:shadow-soft hover:ring-1 hover:ring-neutral-300 has-[button[aria-expanded=true]]:z-[220] sm:p-4",
        brandStyle.cardClassName,
      )}
    >
      <Link
        aria-label={`Open ${product.title}`}
        className="absolute inset-0 z-0 rounded-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300"
        href={productHref}
      />

      <div className="pointer-events-none relative z-10 grid grid-cols-[96px_minmax(0,1fr)] gap-3 md:grid-cols-[150px_minmax(0,1fr)] md:gap-4">
        <div
          aria-hidden="true"
          className="grid h-24 w-24 self-center place-items-center overflow-hidden rounded-card border border-line bg-white text-sm font-extrabold text-muted transition group-hover:bg-neutral-50 md:h-auto md:w-auto md:aspect-square"
        >
          {product.imageUrl ? (
            <img
              className="h-full w-full object-contain p-2 mix-blend-multiply"
              src={product.imageUrl}
              alt=""
            />
          ) : (
            <span>No image</span>
          )}
        </div>

        <div className="grid min-w-0 gap-3 md:gap-4">
          <div className="grid min-w-0 gap-2">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-1.5">
                <RetailerLogo site={product.site} />
                <UnavailableBadge product={product} />
                <span
                  className="inline-flex h-6 min-w-0 max-w-[5.5rem] items-center rounded-pill border border-line bg-surface-solid px-2 text-[0.7rem] font-black leading-none text-muted transition group-hover:bg-neutral-50 sm:h-7 sm:max-w-[12rem] sm:px-2.5 sm:text-xs"
                  title={`${getProductLookupLabel(product)} ${lookupValue ?? "Missing"}`}
                >
                  <span className="truncate">{lookupValue ?? "Missing"}</span>
                </span>
              </div>
              <div className="pointer-events-auto flex shrink-0 items-center gap-2">
                {product.notificationCount > 0 ? (
                  <span
                    className="inline-flex h-9 items-center gap-1.5 rounded-pill border border-line bg-surface-solid px-2.5 text-xs font-extrabold text-warm"
                    title="Unread local notification events"
                  >
                    <Bell aria-hidden="true" size={14} />
                    {product.notificationCount}
                  </span>
                ) : null}
                <ProductListActions product={product} />
              </div>
            </div>
            <h2 className="m-0 break-words text-sm leading-snug font-black text-ink sm:text-base">
              {product.title}
            </h2>
          </div>

          <ProductCardInsights product={product} />
        </div>
      </div>
    </article>
  );
}

function ProductCardInsights({ product }: { product: DashboardProduct }): React.JSX.Element {
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2">
      <Insight label="Current" value={formatCurrency(product.currentPrice, product.currency)} />
      <Insight label="Lowest" value={formatCurrency(product.lowestPrice, product.currency)} />
      <Insight
        className="col-span-2 sm:col-span-1"
        label="Check date"
        value={formatProductDisplayTime(product.lastCheckedAt)}
      />
    </div>
  );
}

export function ProductInsights({
  product,
  lookupValue,
}: {
  product: DashboardProduct;
  lookupValue?: string;
}): React.JSX.Element {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <Insight label="Current" value={formatCurrency(product.currentPrice, product.currency)} />
      <Insight label="Lowest" value={formatCurrency(product.lowestPrice, product.currency)} />
      <Insight label="Next check" value={formatBriefRelativeTime(product.nextCheckAt)} />
      <Insight label={getProductLookupLabel(product)} value={lookupValue ?? "Missing"} />
      <Insight label="Check date" value={formatProductDisplayTime(product.lastCheckedAt)} />
    </div>
  );
}

function Insight({
  className,
  label,
  value,
}: {
  className?: string;
  label: string;
  value: string;
}): React.JSX.Element {
  return (
    <div
      className={clsx(
        "min-w-0 rounded-card border border-line bg-surface-solid p-2 transition group-hover:bg-neutral-50 sm:p-2.5",
        className,
      )}
    >
      <span className="block text-[0.68rem] font-black tracking-wide text-muted uppercase">
        {label}
      </span>
      <strong
        className="mt-1 block break-words text-sm leading-snug font-black text-ink"
        title={value}
      >
        {value}
      </strong>
    </div>
  );
}

export function PriceSparkline({
  history,
  currency,
}: {
  history: PriceHistory[];
  currency: string;
}): React.JSX.Element {
  const points = history.slice(-20);
  const values = points.map((point) => point.price);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const hasEnoughData = points.length >= 3;
  const hasMovement = max !== min;
  const range = hasMovement ? max - min : Math.max(max * 0.04, 1);
  const width = 640;
  const height = 180;
  const padding = {
    bottom: 34,
    left: 74,
    right: 18,
    top: 18,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const startPrice = values[0] ?? 0;
  const endPrice = values.at(-1) ?? 0;
  const delta = endPrice - startPrice;
  const deltaLabel =
    delta === 0
      ? "No change"
      : `${delta > 0 ? "+" : ""}${formatCurrency(delta, currency)}`;
  const minIndex = values.indexOf(min);
  const maxIndex = values.indexOf(max);
  const coordinates = points.map((point, index) => {
    const x =
      padding.left +
      (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth);
    const y = hasMovement
      ? padding.top + plotHeight - ((point.price - min) / range) * plotHeight
      : padding.top + plotHeight / 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const message = !hasEnoughData
    ? "Need at least 3 checks before the trend becomes useful."
    : hasMovement
      ? `Latest movement: ${deltaLabel}.`
      : `Price has stayed flat at ${formatCurrency(max, currency)} across the recorded checks.`;
  const upperLabel = formatCurrency(hasMovement ? max : max + range / 2, currency);
  const lowerLabel = formatCurrency(hasMovement ? min : Math.max(min - range / 2, 0), currency);
  const minCoordinate = coordinates[minIndex]?.split(",");
  const maxCoordinate = coordinates[maxIndex]?.split(",");
  const firstCheckedAt = points[0]?.checkedAt;
  const latestCheckedAt = points.at(-1)?.checkedAt;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-extrabold text-muted">
          {hasMovement
            ? `Range ${formatCurrency(min, currency)} to ${formatCurrency(max, currency)}`
            : `Stable at ${formatCurrency(max, currency)}`}
        </span>
        <strong
          className={clsx(
            "font-black",
            delta > 0 && "text-warm",
            delta < 0 && "text-accent-strong",
            delta === 0 && "text-muted",
          )}
        >
          {deltaLabel}
        </strong>
      </div>

      <svg
        className="h-44 w-full overflow-visible"
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        <title>Recent price history</title>
        {[0, 0.5, 1].map((ratio) => {
          const y = padding.top + plotHeight * ratio;

          return (
            <line
              className="stroke-line"
              key={ratio}
              strokeDasharray={ratio === 0.5 ? "6 8" : undefined}
              strokeWidth="1"
              x1={padding.left}
              x2={width - padding.right}
              y1={y}
              y2={y}
            />
          );
        })}
        <line
          className="stroke-line"
          strokeWidth="1.5"
          x1={padding.left}
          x2={padding.left}
          y1={padding.top}
          y2={height - padding.bottom}
        />
        {coordinates.length > 1 ? (
          <polyline
            className={clsx(hasEnoughData && hasMovement ? "stroke-accent" : "stroke-muted")}
            fill="none"
            points={coordinates.join(" ")}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={hasEnoughData && hasMovement ? "5" : "3"}
            strokeDasharray={hasEnoughData && hasMovement ? undefined : "8 8"}
          />
        ) : (
          <circle
            className="fill-muted"
            cx={padding.left + plotWidth / 2}
            cy={padding.top + plotHeight / 2}
            r="5"
          />
        )}
        {coordinates.map((coordinate) => {
          const [x, y] = coordinate.split(",");

          return <circle className="fill-accent" cx={x} cy={y} key={coordinate} r="4" />;
        })}
        {hasMovement && maxCoordinate ? (
          <>
            <circle
              className="fill-warm"
              cx={maxCoordinate[0]}
              cy={maxCoordinate[1]}
              r="6"
            />
            <text
              className="fill-warm text-[13px] font-black"
              textAnchor="middle"
              x={maxCoordinate[0]}
              y={Math.max(Number(maxCoordinate[1]) - 10, 14)}
            >
              High
            </text>
          </>
        ) : null}
        {hasMovement && minCoordinate ? (
          <>
            <circle
              className="fill-accent"
              cx={minCoordinate[0]}
              cy={minCoordinate[1]}
              r="6"
            />
            <text
              className="fill-accent text-[13px] font-black"
              textAnchor="middle"
              x={minCoordinate[0]}
              y={Math.min(Number(minCoordinate[1]) + 20, height - padding.bottom - 4)}
            >
              Low
            </text>
          </>
        ) : null}
        {hasMovement ? (
          <>
            <text className="fill-muted text-[13px] font-bold" x="0" y={padding.top + 4}>
              {upperLabel}
            </text>
            <text
              className="fill-muted text-[13px] font-bold"
              x="0"
              y={height - padding.bottom + 4}
            >
              {lowerLabel}
            </text>
          </>
        ) : (
          <text className="fill-muted text-[13px] font-bold" x="0" y={padding.top + 4}>
            Visual scale
          </text>
        )}
        <text
          className="fill-muted text-[13px] font-bold"
          x={padding.left}
          y={height - 8}
        >
          First check
        </text>
        <text
          className="fill-muted text-[13px] font-bold"
          textAnchor="end"
          x={width - padding.right}
          y={height - 8}
        >
          Latest
        </text>
      </svg>

      <p className="m-0 rounded-card border border-line bg-surface-solid px-3 py-2 text-sm font-bold text-muted">
        {message}
      </p>

      <div className="grid gap-2 text-sm sm:grid-cols-3">
        <TrendStat label="Checks" value={String(points.length)} />
        <TrendStat label="Highest" value={formatCurrency(max, currency)} />
        <TrendStat label="Lowest" value={formatCurrency(min, currency)} />
        {firstCheckedAt ? (
          <TrendStat label="Started" value={formatProductDisplayTime(firstCheckedAt)} />
        ) : null}
        {latestCheckedAt ? (
          <TrendStat label="Latest check" value={formatProductDisplayTime(latestCheckedAt)} />
        ) : null}
      </div>
    </div>
  );
}

function TrendStat({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="rounded-card border border-line bg-surface-solid px-3 py-2">
      <span className="block text-[0.68rem] font-black tracking-wide text-muted uppercase">
        {label}
      </span>
      <strong className="mt-1 block text-sm font-black text-ink">{value}</strong>
    </div>
  );
}

export function formatProductDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  const parts = new Intl.DateTimeFormat("en-AU", {
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    timeZone: "Australia/Melbourne",
    year: "numeric",
  }).formatToParts(date);
  const valueByType = new Map(parts.map((part) => [part.type, part.value]));
  const year = valueByType.get("year") ?? "0000";
  const month = valueByType.get("month") ?? "00";
  const day = valueByType.get("day") ?? "00";
  const hour = valueByType.get("hour") ?? "00";
  const minute = valueByType.get("minute") ?? "00";

  return `${year}-${month}-${day} ${hour}:${minute}`;
}

export function formatProductDisplayTime(
  isoDate: string,
  now: Date = new Date(),
): string {
  return formatRelativePastTime(isoDate, now);
}

function formatRelativePastTime(isoDate: string, now: Date): string {
  const timestamp = new Date(isoDate).getTime();
  const diffMs = now.getTime() - timestamp;

  if (!Number.isFinite(diffMs)) {
    return "Unknown time";
  }

  if (diffMs < 0) {
    return formatRelativeFutureTime(Math.abs(diffMs));
  }

  if (diffMs < 60 * 1000) {
    return "<1m ago";
  }

  if (diffMs < 60 * 60 * 1000) {
    return `${Math.floor(diffMs / (60 * 1000))}m ago`;
  }

  if (diffMs < 24 * 60 * 60 * 1000) {
    return `${Math.floor(diffMs / (60 * 60 * 1000))}h ago`;
  }

  return `${Math.floor(diffMs / (24 * 60 * 60 * 1000))}d ago`;
}

function formatRelativeFutureTime(diffMs: number): string {
  if (diffMs < 60 * 1000) {
    return "in <1m";
  }

  if (diffMs < 60 * 60 * 1000) {
    return `in ${Math.ceil(diffMs / (60 * 1000))}m`;
  }

  if (diffMs < 24 * 60 * 60 * 1000) {
    return `in ${Math.ceil(diffMs / (60 * 60 * 1000))}h`;
  }

  return `in ${Math.ceil(diffMs / (24 * 60 * 60 * 1000))}d`;
}
