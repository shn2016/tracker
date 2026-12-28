"use client";

import { Barcode, DollarSign, LinkIcon, LoaderCircle, ScanBarcode, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

import {
  addProductAction,
  addProductByIdentifierAction,
  type ActionState,
} from "@/app/actions";
import { ActionToast } from "@/components/action-toast";
import { CustomSelect } from "@/components/custom-select";
import { Button, TextField } from "@/components/ui";
import type { SiteId } from "@/lib/domain";
import { getSiteMetadata, SITE_NAV_ITEMS } from "@/lib/sites/metadata";

const initialState: ActionState = {};

export function AddProductForm({
  activeSite,
  selectedSite,
}: {
  activeSite?: SiteId;
  selectedSite?: SiteId;
}): React.JSX.Element {
  const router = useRouter();
  const [state, formAction] = useActionState(addProductAction, initialState);
  const [identifierState, identifierFormAction] = useActionState(
    addProductByIdentifierAction,
    initialState,
  );
  const contextSite = activeSite ?? selectedSite;
  const defaultSite = contextSite ?? SITE_NAV_ITEMS[0].id;
  const siteOptions = SITE_NAV_ITEMS.map((site) => ({
    value: site.id,
    label: site.label,
  }));
  const activeMetadata = contextSite ? getSiteMetadata(contextSite) : undefined;

  useEffect(() => {
    if (!state.ok || !state.productId) {
      return;
    }

    router.refresh();
  }, [router, state.ok, state.productId]);

  useEffect(() => {
    if (!identifierState.ok || !identifierState.productId) {
      return;
    }

    router.refresh();
  }, [identifierState.ok, identifierState.productId, router]);

  return (
    <div className="grid gap-4">
      <form action={formAction} className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(130px,180px)_auto] sm:items-end">
          <TextField
            fieldClassName="url-field"
            icon={<LinkIcon aria-hidden="true" size={16} />}
            label="Product URL"
            name="url"
            placeholder={activeMetadata?.productUrlExample ?? "https://www.bunnings.com.au/..."}
            required
            type="url"
          />
          <TargetPriceField />
          <SubmitAddButton label="Track URL" />
        </div>
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-sm font-bold text-muted">
          <input className="size-4 accent-current" name="replaceExisting" type="checkbox" />
          Replace if this URL is already tracked but now shows a different product
        </label>
        <FormToast state={state} />
      </form>

      <form action={identifierFormAction} className="grid gap-3">
        <SkuTrackingFields
          defaultSite={defaultSite}
          key={defaultSite}
          siteOptions={siteOptions}
        />
        <FormToast state={identifierState} />
      </form>
    </div>
  );
}

function SkuTrackingFields({
  defaultSite,
  siteOptions,
}: {
  defaultSite: SiteId;
  siteOptions: Array<{
    label: string;
    value: SiteId;
  }>;
}): React.JSX.Element {
  const [siteValue, setSiteValue] = useState<SiteId>(defaultSite);
  const identifierLabel = getSiteMetadata(siteValue).identifierLabel;

  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(150px,210px)_minmax(180px,1fr)] sm:items-end lg:grid-cols-[minmax(150px,210px)_minmax(220px,1fr)_minmax(130px,180px)_auto]">
      <CustomSelect
        fieldClassName="site-field"
        icon={<Store aria-hidden="true" size={16} />}
        label="Retailer"
        name="site"
        onValueChange={(value) => setSiteValue(value as SiteId)}
        options={siteOptions}
        required
        value={siteValue}
      />
      <TextField
        fieldClassName="identifier-field"
        icon={<Barcode aria-hidden="true" size={16} />}
        label={identifierLabel}
        name="identifier"
        placeholder={getIdentifierPlaceholder(siteValue)}
        required
      />
      <TargetPriceField />
      <SubmitAddButton
        label={`Track ${identifierLabel}`}
        variant="sku"
      />
    </div>
  );
}

function TargetPriceField(): React.JSX.Element {
  return (
    <TextField
      fieldClassName="target-price-field"
      icon={<DollarSign aria-hidden="true" size={16} />}
      inputMode="decimal"
      label="Target"
      min="0.01"
      name="targetPrice"
      placeholder="Optional"
      step="0.01"
      type="number"
    />
  );
}

function FormToast({
  state,
}: {
  state: ActionState;
}): React.JSX.Element | null {
  if (!state.message) {
    return null;
  }

  return <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />;
}

function SubmitAddButton({
  label,
  variant = "url",
}: {
  label: string;
  variant?: "sku" | "url";
}): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <Button
      className="w-full sm:w-auto"
      disabled={pending}
      icon={
        pending ? (
          <LoaderCircle aria-hidden="true" className="size-[18px] animate-spin" />
        ) : variant === "url" ? (
          <LinkIcon aria-hidden="true" size={18} />
        ) : (
          <ScanBarcode aria-hidden="true" size={18} />
        )
      }
      type="submit"
      variant={variant}
    >
      {label}
    </Button>
  );
}

function getIdentifierPlaceholder(site: SiteId): string {
  if (site === "chemist-warehouse") {
    return "2674772";
  }

  if (site === "jb-hi-fi") {
    return "810882";
  }

  return "0375784";
}
