/* eslint-disable @next/next/no-img-element */
import clsx from "clsx";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";

import {
  CompetitorRefreshAction,
  ProductDeleteAction,
  ProductRefreshAction,
  expandedActionClassName,
} from "@/components/product-actions";
import {
  PriceSparkline,
  ProductInsights,
  formatProductDisplayTime,
} from "@/components/product-card";
import { MarkProductNotificationsRead } from "@/components/mark-product-notifications-read";
import { RetailerLogo } from "@/components/retailer-logo";
import { UnavailableNotice } from "@/components/unavailable-badge";
import { TargetPriceEditor } from "@/components/target-price-editor";
import { getCompetitorsForSite } from "@/lib/competitor-prices";
import { getBrandStyle } from "@/lib/brand-styles";
import type { CompetitorOffer, DashboardProduct } from "@/lib/domain";
import { formatCurrency } from "@/lib/money";
import { getProductLookupLabel, getProductLookupValue } from "@/lib/product-identifiers";
import { getSiteLabel } from "@/lib/sites/registry";

export function ProductDetail({
  backHref = "/",
  openedAt,
  product,
}: {
  backHref?: string;
  /** When the page was rendered; notifications created after it stay unread. */
  openedAt?: string;
  product: DashboardProduct;
}): React.JSX.Element {
  const brandStyle = getBrandStyle(product.site);
  const lookupValue = getProductLookupValue(product);
  const lookupLabel = getProductLookupLabel(product);
  const latestHistory = product.history.slice(-6).reverse();

  return (
    <main className="mx-auto w-full max-w-[var(--size-shell)] px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <MarkProductNotificationsRead openedAt={openedAt} productId={product.id} />
      <section className="relative z-50 py-2">
        <Link
          className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 py-2 text-sm font-black text-ink no-underline shadow-tight transition hover:border-neutral-300 hover:bg-surface-solid focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300"
          href={backHref}
        >
          <ArrowLeft aria-hidden="true" size={16} />
          Back
        </Link>
      </section>

      <section
        className={clsx(
          "mt-5 grid gap-5 rounded-card border border-line bg-surface p-4 shadow-soft ring-1 ring-neutral-300/60 backdrop-blur sm:grid-cols-[220px_minmax(0,1fr)] md:p-5",
          brandStyle.cardClassName,
        )}
      >
        <div className="grid max-h-64 min-h-44 place-items-center overflow-hidden rounded-card border border-line bg-white sm:aspect-square sm:max-h-none">
          {product.imageUrl ? (
            <img
              alt=""
              className="max-h-60 w-full object-contain p-3 mix-blend-multiply sm:h-full sm:max-h-none"
              src={product.imageUrl}
            />
          ) : (
            <span className="text-sm font-extrabold text-muted">No image</span>
          )}
        </div>

        <div className="grid min-w-0 content-start gap-5">
          <div>
            <RetailerLogo site={product.site} />
            <h1 className="mt-3 mb-0 break-words text-3xl leading-tight font-black text-ink md:text-4xl">
              {product.title}
            </h1>
            <p className="mt-3 mb-0 text-sm font-bold text-muted">
              {lookupLabel} {lookupValue ?? "Missing"} / Checked{" "}
              {formatProductDisplayTime(product.lastCheckedAt)}
            </p>
          </div>

          <UnavailableNotice product={product} />

          <ProductInsights product={product} lookupValue={lookupValue} />

          <TargetPriceEditor
            currency={product.currency}
            currentPrice={product.currentPrice}
            productId={product.id}
            targetPrice={product.targetPrice}
          />

          <div className="flex flex-wrap gap-2" aria-label="Product actions">
            <a
              className={expandedActionClassName}
              href={product.url}
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink aria-hidden="true" size={17} />
              Open product
            </a>
            <ProductRefreshAction productId={product.id} />
            <ProductDeleteAction
              confirmMode="modal"
              productId={product.id}
              productTitle={product.title}
              retailerLabel={getSiteLabel(product.site)}
              returnTo={backHref}
            />
          </div>
        </div>
      </section>

      <CompetitorOffersPanel product={product} />

      <section className="mt-5 grid gap-4 rounded-card border border-line bg-surface p-4 shadow-tight backdrop-blur md:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="m-0 text-xs font-black uppercase text-accent-strong">
              Price trend
            </p>
            <h2 className="m-0 mt-1 text-xl font-black text-ink">
              {formatCurrency(product.currentPrice, product.currency)} now
            </h2>
          </div>
          <p className="m-0 text-sm font-bold text-muted">
            Lowest {formatCurrency(product.lowestPrice, product.currency)}
          </p>
        </div>

        <div className="rounded-card border border-line bg-surface-solid p-3">
          <PriceSparkline history={product.history} currency={product.currency} />
        </div>

        <div className="grid gap-2">
          {latestHistory.map((entry) => (
            <div
              className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface-solid px-3 py-2 text-sm"
              key={entry.id}
            >
              <span className="font-bold text-muted">{formatProductDisplayTime(entry.checkedAt)}</span>
              <strong className="font-black text-ink">
                {formatCurrency(entry.price, entry.currency)}
              </strong>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function CompetitorOffersPanel({
  product,
}: {
  product: DashboardProduct;
}): React.JSX.Element | null {
  const competitors = getCompetitorsForSite(product.site);
  if (!competitors.length) {
    return null;
  }

  const offersByRetailer = new Map(
    product.competitorOffers?.map((offer) => [offer.retailerId, offer]) ?? [],
  );

  return (
    <section className="mt-5 grid gap-4 rounded-card border border-line bg-surface p-4 shadow-tight backdrop-blur md:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="m-0 text-xs font-black uppercase text-accent-strong">
            Competitor prices
          </p>
          <h2 className="m-0 mt-1 text-xl font-black text-ink">
            Nearby market check
          </h2>
        </div>
        <p className="m-0 text-sm font-bold text-muted">
          {product.competitorCheckedAt
            ? `Checked ${formatProductDisplayTime(product.competitorCheckedAt)}`
            : "Not checked yet"}
        </p>
        <CompetitorRefreshAction productId={product.id} />
      </div>

      <div className="grid gap-2 md:grid-cols-3">
        {competitors.map((competitor) => (
          <CompetitorOfferCard
            key={competitor.id}
            label={competitor.label}
            offer={offersByRetailer.get(competitor.id)}
          />
        ))}
      </div>
    </section>
  );
}

function CompetitorOfferCard({
  label,
  offer,
}: {
  label: string;
  offer?: CompetitorOffer;
}): React.JSX.Element {
  const priceLabel =
    offer?.status === "found" && typeof offer.price === "number"
      ? formatCurrency(offer.price, offer.currency)
      : offer?.status === "error"
        ? "Check failed"
        : "No match";
  const detailLabel =
    offer?.status === "found"
      ? offer.title
      : offer?.status === "error"
        ? offer.error
        : offer?.status === "not-found"
          ? "No matching product found at this retailer."
          : "Refresh this product to search this retailer.";

  return (
    <div className="grid gap-3 rounded-card border border-line bg-surface-solid p-3">
      <div>
        <span className="block text-[0.68rem] font-black tracking-wide text-muted uppercase">
          {label}
        </span>
        <strong className="mt-1 block text-lg font-black text-ink">{priceLabel}</strong>
      </div>
      {detailLabel ? (
        <p className="m-0 line-clamp-2 text-sm font-bold text-muted" title={detailLabel}>
          {detailLabel}
        </p>
      ) : null}
      {offer?.url ? (
        <a
          className="inline-flex min-h-9 w-fit cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-black text-ink no-underline transition hover:border-neutral-300 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300"
          href={offer.url}
          rel="noreferrer"
          target="_blank"
        >
          <ExternalLink aria-hidden="true" size={15} />
          Open
        </a>
      ) : null}
    </div>
  );
}
