"use client";

import clsx from "clsx";
import { ExternalLink, LoaderCircle, RefreshCw, Trash2, TriangleAlert, X } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

import {
  deleteProductAction,
  refreshCompetitorPricesStateAction,
  refreshProductStateAction,
  type ActionState,
} from "@/app/actions";
import { ActionToast } from "@/components/action-toast";
import type { DashboardProduct } from "@/lib/domain";
import { getSiteLabel } from "@/lib/sites/registry";

const initialState: ActionState = {};

type ProductActionVariant = "button" | "icon" | "menu";
type ProductDeleteConfirmMode = "inline" | "modal";

export function ProductListActions({
  product,
}: {
  product: DashboardProduct;
}): React.JSX.Element {
  return (
    <div className="pointer-events-auto flex shrink-0 items-center justify-end gap-1.5">
      <a
        aria-label="Open product"
        className={iconActionClassName}
        href={product.url}
        rel="noreferrer"
        target="_blank"
        title="Open product"
      >
        <ExternalLink aria-hidden="true" className="size-4" />
      </a>
      <ProductRefreshAction productId={product.id} variant="icon" />
      <ProductDeleteAction
        confirmMode="modal"
        productId={product.id}
        productTitle={product.title}
        retailerLabel={getSiteLabel(product.site)}
        variant="icon"
      />
    </div>
  );
}

export function ProductRefreshAction({
  label = "Refresh price",
  productId,
  variant = "button",
}: {
  label?: string;
  productId: string;
  variant?: ProductActionVariant;
}): React.JSX.Element {
  const [state, formAction] = useActionState(refreshProductStateAction, initialState);

  return (
    <form action={formAction} className={variant === "icon" ? "contents" : undefined}>
      <input name="productId" type="hidden" value={productId} />
      <RefreshSubmitButton label={label} variant={variant} />
      <ProductActionFeedback state={state} />
    </form>
  );
}

export function CompetitorRefreshAction({
  productId,
}: {
  productId: string;
}): React.JSX.Element {
  const [state, formAction] = useActionState(
    refreshCompetitorPricesStateAction,
    initialState,
  );

  return (
    <form action={formAction}>
      <input name="productId" type="hidden" value={productId} />
      <RefreshSubmitButton label="Refresh competitor prices" variant="button" />
      <ProductActionFeedback state={state} />
    </form>
  );
}

function RefreshSubmitButton({
  label,
  variant,
}: {
  label: string;
  variant: ProductActionVariant;
}): React.JSX.Element {
  const { pending } = useFormStatus();
  const isIcon = variant === "icon";

  return (
    <button
      aria-label={isIcon ? label : undefined}
      className={getActionClassName(variant)}
      disabled={pending}
      role={variant === "menu" ? "menuitem" : undefined}
      title={isIcon ? label : undefined}
      type="submit"
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <RefreshCw aria-hidden="true" className="size-4" />
      )}
      {isIcon ? <span className="sr-only">{label}</span> : label}
    </button>
  );
}

export function ProductDeleteAction({
  confirmMode = "inline",
  productTitle,
  productId,
  retailerLabel,
  returnTo,
  variant = "button",
}: {
  confirmMode?: ProductDeleteConfirmMode;
  productTitle: string;
  productId: string;
  retailerLabel: string;
  returnTo?: string;
  variant?: ProductActionVariant;
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const usesModal = confirmMode === "modal";
  const confirmationMessage = `Confirm deleting "${productTitle}" from ${retailerLabel}. This removes local price history and cannot be undone.`;

  useEffect(() => {
    if (!confirming || !usesModal) {
      return undefined;
    }

    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setConfirming(false);
      }
    };

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [confirming, usesModal]);

  return (
    <form
      action={deleteProductAction}
      className={
        variant === "icon" ? "contents" : variant === "button" ? "grid gap-2" : "grid gap-1"
      }
      onSubmit={(event) => {
        if (!confirming) {
          event.preventDefault();
          setConfirming(true);
        }
      }}
    >
      <input name="productId" type="hidden" value={productId} />
      {returnTo ? <input name="returnTo" type="hidden" value={returnTo} /> : null}
      <DeleteSubmitButton confirming={confirming && !usesModal} variant={variant} />
      {confirming && !usesModal ? (
        <button
          className={variant === "menu" ? cancelMenuItemClassName : cancelActionClassName}
          onClick={() => setConfirming(false)}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
          Cancel
        </button>
      ) : null}
      {confirming && !usesModal ? (
        <p className="m-0 inline-flex items-start gap-2 rounded-control border border-danger/25 bg-danger/10 px-3 py-2 text-xs font-bold leading-snug text-danger">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{confirmationMessage}</span>
        </p>
      ) : null}
      {confirming && usesModal ? (
        <DeleteConfirmModal
          message={confirmationMessage}
          onCancel={() => setConfirming(false)}
          productTitle={productTitle}
        />
      ) : null}
    </form>
  );
}

function DeleteConfirmModal({
  message,
  onCancel,
  productTitle,
}: {
  message: string;
  onCancel: () => void;
  productTitle: string;
}): React.JSX.Element {
  return (
    <div
      aria-labelledby="delete-product-title"
      aria-modal="true"
      className="fixed inset-0 z-[250] grid place-items-end bg-black/35 p-3 backdrop-blur-[2px] sm:place-items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
      role="dialog"
    >
      <div className="w-full max-w-md rounded-card border border-line bg-surface-solid p-4 shadow-soft sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-control border border-danger/25 bg-danger/10 text-danger">
            <TriangleAlert aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="m-0 text-lg font-black text-ink" id="delete-product-title">
              Delete product?
            </h2>
            <p className="mt-1 mb-0 break-words text-sm font-bold text-muted">
              {productTitle}
            </p>
          </div>
        </div>

        <p className="mt-4 mb-0 rounded-control border border-danger/25 bg-danger/10 px-3 py-2 text-sm font-bold leading-snug text-danger">
          {message}
        </p>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <ModalDeleteSubmitButton />
          <button className={modalCancelButtonClassName} onClick={onCancel} type="button">
            <X aria-hidden="true" className="size-4" />
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function ModalDeleteSubmitButton(): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <button className={modalDeleteButtonClassName} disabled={pending} type="submit">
      {pending ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <Trash2 aria-hidden="true" className="size-4" />
      )}
      Confirm delete
    </button>
  );
}

function DeleteSubmitButton({
  confirming,
  variant,
}: {
  confirming: boolean;
  variant: ProductActionVariant;
}): React.JSX.Element {
  const { pending } = useFormStatus();
  const isIcon = variant === "icon";

  return (
    <button
      aria-label={isIcon ? "Delete product" : undefined}
      className={clsx(
        getActionClassName(variant),
        "text-danger hover:border-danger hover:bg-danger/10",
      )}
      disabled={pending}
      role={variant === "menu" ? "menuitem" : undefined}
      title={isIcon ? "Delete product" : undefined}
      type="submit"
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <Trash2 aria-hidden="true" className="size-4" />
      )}
      {isIcon ? (
        <span className="sr-only">Delete product</span>
      ) : confirming ? (
        "Confirm delete"
      ) : (
        "Delete product"
      )}
    </button>
  );
}

function getActionClassName(variant: ProductActionVariant): string {
  if (variant === "icon") {
    return iconActionClassName;
  }

  if (variant === "menu") {
    return menuItemClassName;
  }

  return expandedActionClassName;
}

function ProductActionFeedback({
  state,
}: {
  state: ActionState;
}): React.JSX.Element | null {
  if (!state.message) {
    return null;
  }

  return <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />;
}

export const expandedActionClassName =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-line bg-surface-solid px-4 text-sm font-black text-ink no-underline shadow-tight transition hover:border-neutral-300 hover:bg-surface-muted hover:shadow-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300 disabled:cursor-wait disabled:opacity-60";

export const iconActionClassName =
  "inline-grid size-9 cursor-pointer place-items-center rounded-control border border-line bg-surface-solid text-ink no-underline shadow-tight transition hover:border-accent hover:bg-surface-muted hover:text-accent-strong focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15 disabled:cursor-wait disabled:opacity-60";

const cancelActionClassName =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-black text-muted shadow-tight transition hover:border-neutral-300 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300";

export const menuItemClassName =
  "flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-control px-3 text-left text-sm font-extrabold text-ink no-underline transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15 disabled:cursor-wait disabled:opacity-60";

const cancelMenuItemClassName =
  "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-control px-3 text-left text-sm font-extrabold text-muted transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15";

const modalDeleteButtonClassName =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-danger/35 bg-danger px-4 text-sm font-black text-white shadow-tight transition hover:bg-danger/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/20 disabled:cursor-wait disabled:opacity-70";

const modalCancelButtonClassName =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-black text-muted shadow-tight transition hover:border-neutral-300 hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-neutral-300";
