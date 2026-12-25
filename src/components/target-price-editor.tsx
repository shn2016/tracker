"use client";

import { DollarSign, LoaderCircle, Target, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";

import {
  updateTargetPriceStateAction,
  type ActionState,
} from "@/app/actions";
import { ActionToast } from "@/components/action-toast";
import { Button } from "@/components/ui";
import { formatCurrency } from "@/lib/money";

const initialState: ActionState = {};

export function TargetPriceEditor({
  currency,
  currentPrice,
  productId,
  targetPrice,
}: {
  currency: string;
  currentPrice: number;
  productId: string;
  targetPrice?: number;
}): React.JSX.Element {
  const router = useRouter();
  const [state, formAction] = useActionState(updateTargetPriceStateAction, initialState);
  const reached = targetPrice !== undefined && currentPrice <= targetPrice;

  useEffect(() => {
    if (!state.ok) {
      return;
    }

    router.refresh();
  }, [router, state.ok, state.message]);

  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface-solid p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="block text-[0.68rem] font-black tracking-wide text-muted uppercase">
            Target price
          </span>
          <strong className="mt-1 block text-lg font-black text-ink">
            {targetPrice !== undefined
              ? formatCurrency(targetPrice, currency)
              : "Not set"}
          </strong>
          <p className="m-0 mt-1 text-sm font-bold text-muted">
            {targetPrice !== undefined
              ? reached
                ? "Current price is at or below target."
                : "We will flag this when the current price reaches target."
              : "Set target to watch this product more closely."}
          </p>
        </div>
        {targetPrice !== undefined ? (
          <form action={formAction}>
            <input name="productId" type="hidden" value={productId} />
            <input name="intent" type="hidden" value="remove" />
            <RemoveTargetButton />
          </form>
        ) : null}
      </div>

      <form
        action={formAction}
        className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
      >
        <input name="productId" type="hidden" value={productId} />
        <input name="intent" type="hidden" value="set" />
        <label className="grid gap-2">
          <span className="inline-flex items-center gap-2 text-sm font-extrabold text-muted">
            <DollarSign aria-hidden="true" size={16} />
            {targetPrice === undefined ? "Set target" : "Edit target"}
          </span>
          <input
            className="min-h-11 w-full rounded-control border border-line bg-surface px-3.5 text-base text-ink outline-none transition placeholder:text-muted/55 focus:border-accent focus:ring-4 focus:ring-accent/15 sm:text-sm"
            defaultValue={targetPrice ?? ""}
            inputMode="decimal"
            min="0.01"
            name="targetPrice"
            placeholder="Target price"
            step="0.01"
            type="number"
          />
        </label>
        <SetTargetButton hasTarget={targetPrice !== undefined} />
      </form>

      {state.message ? (
        <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />
      ) : null}
    </section>
  );
}

function SetTargetButton({
  hasTarget,
}: {
  hasTarget: boolean;
}): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <Button
      className="w-full sm:w-auto"
      disabled={pending}
      icon={pending ? (
        <LoaderCircle aria-hidden="true" className="size-[17px] animate-spin" />
      ) : (
        <Target aria-hidden="true" size={17} />
      )}
      type="submit"
      variant="primary"
    >
      {hasTarget ? "Update target" : "Set target"}
    </Button>
  );
}

function RemoveTargetButton(): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <button
      className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-3 text-sm font-black text-muted transition hover:border-danger hover:bg-surface-muted hover:text-danger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/15 disabled:cursor-wait disabled:opacity-60"
      disabled={pending}
      type="submit"
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <X aria-hidden="true" size={16} />
      )}
      Remove target
    </button>
  );
}
