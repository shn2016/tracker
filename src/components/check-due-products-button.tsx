"use client";

import { LoaderCircle, RefreshCw } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { checkDueProductsAction, type ActionState } from "@/app/actions";
import { ActionToast } from "@/components/action-toast";
import { Button } from "@/components/ui";

const initialState: ActionState = {};

export function CheckDueProductsButton({
  dueCount,
}: {
  dueCount: number;
}): React.JSX.Element {
  const [state, formAction] = useActionState(checkDueProductsAction, initialState);

  return (
    <form action={formAction} className="contents">
      <CheckDueSubmitButton dueCount={dueCount} />
      {state.message ? (
        <ActionToast message={state.message} tone={state.ok ? "success" : "danger"} />
      ) : null}
    </form>
  );
}

function CheckDueSubmitButton({
  dueCount,
}: {
  dueCount: number;
}): React.JSX.Element {
  const { pending } = useFormStatus();

  return (
    <Button
      className="min-h-10 px-3"
      disabled={pending}
      icon={
        pending ? (
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <RefreshCw aria-hidden="true" size={16} />
        )
      }
      type="submit"
      variant="secondary"
    >
      <span>Check due</span>
      <span className="rounded-pill border border-line bg-surface px-2 py-1 text-[0.68rem] leading-none text-muted">
        {dueCount} due
      </span>
    </Button>
  );
}
