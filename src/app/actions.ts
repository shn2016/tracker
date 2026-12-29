"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { SiteId } from "@/lib/domain";
import { parseMoney } from "@/lib/money";
import { getSafeInternalPath } from "@/lib/return-path";
import { getTrackerService } from "@/lib/runtime";
import type { RefreshDueProductsResult } from "@/lib/tracker-service";

export type ActionState = {
  ok?: boolean;
  message?: string;
  productId?: string;
  site?: SiteId;
};

export async function addProductAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const url = String(formData.get("url") ?? "");
    const targetPrice = parseOptionalPrice(formData.get("targetPrice"));
    const replaceExisting = formData.get("replaceExisting") === "on";
    const product = await getTrackerService().addProductByUrl({ url, targetPrice, replaceExisting });

    revalidateDashboards();
    return {
      ok: true,
      message: `${product.title} is now being tracked.`,
      productId: product.id,
      site: product.site,
    };
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error, "Something went wrong while adding the product."),
    };
  }
}

export async function refreshProductStateAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const productId = String(formData.get("productId") ?? "");
    const product = await getTrackerService().refreshProduct(productId, "manual");

    revalidateDashboards();
    revalidatePath(`/products/${productId}`);
    return {
      ok: true,
      message: `${product.title} was refreshed.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error, "Something went wrong while refreshing the product."),
    };
  }
}

export async function refreshCompetitorPricesStateAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const productId = String(formData.get("productId") ?? "");
    const product = await getTrackerService().refreshProduct(productId, "manual");

    revalidateDashboards();
    revalidatePath(`/products/${productId}`);
    return {
      ok: true,
      message: `${product.title} competitor prices were checked.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error, "Something went wrong while checking competitor prices."),
    };
  }
}

export async function checkDueProductsAction(
  _previousState: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  void _previousState;
  void _formData;

  try {
    const result = await getTrackerService().refreshDueProducts();

    revalidateDashboards();
    for (const product of result.succeeded) {
      revalidatePath(`/products/${product.id}`);
    }
    for (const product of result.failed) {
      revalidatePath(`/products/${product.productId}`);
    }

    return {
      ok: result.failed.length === 0,
      message: describeDueCheck(result),
    };
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error, "Something went wrong while checking due products."),
    };
  }
}

export async function refreshProductAction(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  await getTrackerService().refreshProduct(productId, "manual");
  revalidateDashboards();
  revalidatePath(`/products/${productId}`);
}

export async function updateTargetPriceStateAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const productId = String(formData.get("productId") ?? "");
    const intent = String(formData.get("intent") ?? "set");
    const targetPrice = intent === "remove"
      ? undefined
      : parseOptionalPrice(formData.get("targetPrice"));

    if (intent !== "remove" && targetPrice === undefined) {
      throw new Error("Enter a target price.");
    }

    const product = await getTrackerService().updateTargetPrice(productId, targetPrice);

    revalidateDashboards();
    revalidatePath(`/products/${productId}`);
    return {
      ok: true,
      message: targetPrice
        ? `${product.title} target was set.`
        : `${product.title} target was removed.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error, "Something went wrong while updating the target."),
    };
  }
}

export async function markNotificationReadStateAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const notificationId = String(formData.get("notificationId") ?? "");
    await getTrackerService().markNotificationRead(notificationId);

    revalidateDashboards();
    return {
      ok: true,
      message: "Notification marked as read.",
    };
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error, "Something went wrong while updating notifications."),
    };
  }
}

export async function deleteProductAction(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const returnTo = getSafeInternalPath(String(formData.get("returnTo") ?? ""));

  await getTrackerService().deleteProduct(productId);
  revalidateDashboards();
  revalidatePath(`/products/${productId}`);

  if (returnTo) {
    redirect(returnTo);
  }
}

function parseOptionalPrice(value: FormDataEntryValue | null): number | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const parsed = parseMoney(value) ?? Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error("Target price must be a positive number.");
  }

  return parsed;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
}

export async function markAllNotificationsReadStateAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    // Only what the user was looking at: anything that arrived since stays unread.
    const createdBefore = parseOptionalTimestamp(formData.get("createdBefore"));
    const marked = await getTrackerService().markAllNotificationsRead(createdBefore);

    revalidateDashboards();
    return {
      ok: true,
      message: marked
        ? `${pluralize(marked, "notification")} marked as read.`
        : "No unread notifications.",
    };
  } catch (error) {
    return {
      ok: false,
      message: getErrorMessage(error, "Something went wrong while updating notifications."),
    };
  }
}

function describeDueCheck(result: RefreshDueProductsResult): string {
  const paused = result.skipped
    ? ` ${pluralize(result.skipped, "paused product")} skipped.`
    : "";

  if (result.checked === 0) {
    return `No due products to check.${paused}`;
  }

  const failed = result.failed.length;
  const newlyPaused = result.failed.filter((failure) => failure.paused).length;
  const outcome = failed === 0
    ? `${result.succeeded.length} refreshed.`
    : `${result.succeeded.length} refreshed, ${failed} failed.`;
  const pausedNow = newlyPaused
    ? ` ${pluralize(newlyPaused, "product")} paused after repeated failures.`
    : "";

  return `Checked ${pluralize(result.checked, "due product")}. ${outcome}${pausedNow}${paused}`;
}

function parseOptionalTimestamp(value: FormDataEntryValue | null): string | undefined {
  if (typeof value !== "string" || !value) {
    return undefined;
  }

  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? undefined : time.toISOString();
}

function revalidateDashboards(): void {
  revalidatePath("/");
}

function pluralize(count: number, label: string): string {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}
