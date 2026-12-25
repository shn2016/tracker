"use client";

import clsx from "clsx";
import { CheckCircle2, LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export type ActionToastTone = "danger" | "loading" | "success";

export function ActionToast({
  message,
  tone,
}: {
  message: string;
  tone: ActionToastTone;
}): React.JSX.Element | null {
  const Icon = tone === "danger" ? TriangleAlert : tone === "success" ? CheckCircle2 : LoaderCircle;
  const [dismissedMessage, setDismissedMessage] = useState<string>();
  const visible = dismissedMessage !== message;

  useEffect(() => {
    if (tone === "loading") {
      return undefined;
    }

    const timeout = window.setTimeout(() => setDismissedMessage(message), 3600);
    return () => window.clearTimeout(timeout);
  }, [message, tone]);

  if (!visible || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <p
      className={clsx(
        "fixed inset-x-3 bottom-3 z-[260] m-0 inline-flex items-center gap-2 rounded-card border bg-surface-solid px-3 py-2 text-sm font-extrabold shadow-soft sm:right-4 sm:left-auto sm:bottom-4 sm:max-w-[min(22rem,calc(100vw-2rem))]",
        tone === "danger" && "border-danger/35 text-danger",
        tone === "loading" && "border-line text-muted",
        tone === "success" && "border-accent/35 text-accent-strong",
      )}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon
        aria-hidden="true"
        className={clsx("size-4 shrink-0", tone === "loading" && "animate-spin")}
      />
      <span className="min-w-0">{message}</span>
    </p>,
    document.body,
  );
}
