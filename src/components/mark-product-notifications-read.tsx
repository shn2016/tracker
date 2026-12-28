"use client";

import { useEffect, useRef } from "react";

import { markProductNotificationsReadAction } from "@/app/actions";

/**
 * Opening a product page counts as seeing the notifications it had *at that moment*.
 *
 * - Runs in an effect (not during server render), so link prefetches never mark anything.
 * - Always mounted and runs once per page visit. `openedAt` is kept from the first render:
 *   a price drop caused by refreshing on this page re-renders it with a newer timestamp,
 *   and that notification must stay unread rather than be cleared straight away.
 */
export function MarkProductNotificationsRead({
  openedAt,
  productId,
}: {
  openedAt?: string;
  productId: string;
}): null {
  const firstOpenedAt = useRef(openedAt);

  useEffect(() => {
    void markProductNotificationsReadAction(productId, firstOpenedAt.current);
  }, [productId]);

  return null;
}
