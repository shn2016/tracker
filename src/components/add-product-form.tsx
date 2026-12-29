"use client";

import { DollarSign, LinkIcon, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";

import { addProductAction, type ActionState } from "@/app/actions";
import { ActionToast } from "@/components/action-toast";
import { Button, TextField } from "@/components/ui";
import type { SiteId } from "@/lib/domain";
import { getSiteMetadata } from "@/lib/sites/metadata";

const initialState: ActionState = {};

export function AddProductForm({
  selectedSite,
}: {
  selectedSite?: SiteId;
}): React.JSX.Element {
  const router = useRouter();
  const [state, formAction] = useActionState(addProductAction, initialState);
  const placeholder = selectedSite
    ? getSiteMetadata(selectedSite).productUrlExample
    : "https://www.bunnings.com.au/...";

  useEffect(() => {
    if (!state.ok || !state.productId) {
      return;
    }

    router.refresh();
  }, [router, state.ok, state.productId]);

  return (
    <form action={formAction} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(130px,180px)_auto] sm:items-end">
        <TextField
          fieldClassName="url-field"
          icon={<LinkIcon aria-hidden="true" size={16} />}
          label="Product URL"
          name="url"
          placeholder={placeholder}
          required
          type="url"
        />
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
        <SubmitAddButton />
      </div>
      <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-sm font-bold text-muted">
        <input className="size-4 accent-current" name="replaceExisting" type="checkbox" />
        Replace if this URL is already tracked but now shows a different product
      </label>
      {state.message ? (
        <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />
      ) : null}
    </form>
  );
}

function SubmitAddButton(): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <Button
      className="w-full sm:w-auto"
      disabled={pending}
      icon={
        pending ? (
          <LoaderCircle aria-hidden="true" className="size-[18px] animate-spin" />
        ) : (
          <LinkIcon aria-hidden="true" size={18} />
        )
      }
      type="submit"
      variant="url"
    >
      Track URL
    </Button>
  );
}
