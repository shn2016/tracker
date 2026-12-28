/* eslint-disable @next/next/no-img-element */
import Link from "next/link";

import { ProductListActions } from "@/components/product-actions";
import { formatProductDisplayTime } from "@/components/product-card";
import { RetailerLogo } from "@/components/retailer-logo";
import { UnavailableBadge } from "@/components/unavailable-badge";
import type { DashboardProduct } from "@/lib/domain";
import { formatCurrency } from "@/lib/money";
import { getProductLookupValue } from "@/lib/product-identifiers";

export function ProductTable({
  identifierLabel = "Identifier",
  products,
  returnHref,
}: {
  identifierLabel?: string;
  products: DashboardProduct[];
  returnHref?: string;
}): React.JSX.Element {
  return (
    <div className="hidden overflow-visible rounded-card border border-line bg-surface shadow-tight backdrop-blur xl:block">
      <table className="w-full border-collapse text-left">
        <thead className="border-b border-line bg-surface-solid text-xs font-black tracking-wide text-muted uppercase">
          <tr>
            <th className="px-4 py-3">Product</th>
            <th className="px-4 py-3">Retailer</th>
            <th className="px-4 py-3">{identifierLabel}</th>
            <th className="px-4 py-3">Current</th>
            <th className="px-4 py-3">Lowest</th>
            <th className="px-4 py-3">Checked</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <ProductRow key={product.id} product={product} returnHref={returnHref} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductRow({
  product,
  returnHref,
}: {
  product: DashboardProduct;
  returnHref?: string;
}): React.JSX.Element {
  const lookupValue = getProductLookupValue(product);
  const productHref = returnHref
    ? `/products/${product.id}?${new URLSearchParams({ from: returnHref }).toString()}`
    : `/products/${product.id}`;

  return (
    <tr className="border-b border-line transition last:border-b-0 hover:bg-surface-muted">
      <td className="min-w-[22rem] px-4 py-3">
        <Link
          className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-3 text-ink no-underline"
          href={productHref}
        >
          <span className="grid size-16 place-items-center overflow-hidden rounded-control border border-line bg-white">
            {product.imageUrl ? (
              <img
                alt=""
                className="h-full w-full object-contain p-1.5 mix-blend-multiply"
                src={product.imageUrl}
              />
            ) : null}
          </span>
          <span className="grid min-w-0 gap-1">
            <strong className="block truncate text-sm font-black">{product.title}</strong>
            <UnavailableBadge product={product} />
          </span>
        </Link>
      </td>
      <td className="px-4 py-3">
        <RetailerLogo site={product.site} />
      </td>
      <td className="px-4 py-3">
        <strong className="block text-sm font-black text-ink">{lookupValue ?? "Missing"}</strong>
      </td>
      <td className="px-4 py-3 text-sm font-black text-ink">
        {formatCurrency(product.currentPrice, product.currency)}
      </td>
      <td className="px-4 py-3 text-sm font-black text-ink">
        {formatCurrency(product.lowestPrice, product.currency)}
      </td>
      <td className="px-4 py-3 text-sm font-bold text-muted">
        {formatProductDisplayTime(product.lastCheckedAt)}
      </td>
      <td className="px-4 py-3">
        <ProductListActions product={product} />
      </td>
    </tr>
  );
}
