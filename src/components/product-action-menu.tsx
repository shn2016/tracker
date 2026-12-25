"use client";

import clsx from "clsx";
import { ExternalLink, MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  ProductDeleteAction,
  ProductRefreshAction,
  menuItemClassName,
} from "@/components/product-actions";
import type { DashboardProduct } from "@/lib/domain";
import { getSiteLabel } from "@/lib/sites/registry";

export function ProductActionMenu({ product }: { product: DashboardProduct }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const closeOnOutsidePointer = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className={clsx("relative", open && "z-[230]")} ref={rootRef}>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Product actions"
        className="inline-grid size-9 cursor-pointer list-none place-items-center rounded-control border border-line bg-surface-solid text-ink shadow-tight transition hover:border-accent hover:text-accent-strong focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <MoreHorizontal aria-hidden="true" size={18} />
      </button>

      {open ? (
        <div
          className="absolute top-full right-0 z-[240] mt-2 w-56 max-w-[calc(100vw-2rem)] overflow-hidden rounded-card border border-line bg-surface-solid p-1 shadow-soft"
          role="menu"
        >
          <a
            className={menuItemClassName}
            href={product.url}
            rel="noreferrer"
            role="menuitem"
            target="_blank"
          >
            <ExternalLink aria-hidden="true" size={16} />
            Open product
          </a>
          <ProductRefreshAction productId={product.id} variant="menu" />
          <ProductDeleteAction
            productId={product.id}
            productTitle={product.title}
            retailerLabel={getSiteLabel(product.site)}
            variant="menu"
          />
        </div>
      ) : null}
    </div>
  );
}
