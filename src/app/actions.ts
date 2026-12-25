"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { SiteId } from "@/lib/domain";
import { parseMoney } from "@/lib/money";
import { getTrackerService } from "@/lib/runtime";
import { parseSiteId } from "@/lib/sites/metadata";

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
    const product = await getTrackerService().addProductByUrl({ url, targetPrice });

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

export async function addProductByIdentifierAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const site = parseSiteId(String(formData.get("site") ?? ""));
    if (!site) {
      throw new Error("Choose a supported retailer.");
    }

    const identifier = String(formData.get("identifier") ?? "");
    const targetPrice = parseOptionalPrice(formData.get("targetPrice"));
    const product = await getTrackerService().addProductByIdentifier({
      site,
      identifier,
      targetPrice,
    });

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

    const succeeded = result.succeeded.length;
    const failed = result.failed.length;
    const checkedLabel = pluralize(result.checked, "due product");
    const succeededLabel = `${succeeded} refreshed`;
    const failedLabel = `${failed} failed`;

    if (result.checked === 0) {
      return {
        ok: true,
        message: "No due products to check.",
      };
    }

    return {
      ok: failed === 0,
      message:
        failed === 0
          ? `Checked ${checkedLabel}. ${succeededLabel}.`
          : `Checked ${checkedLabel}. ${succeededLabel}, ${failedLabel}.`,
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
  const returnTo = getSafeReturnPath(String(formData.get("returnTo") ?? ""));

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

function getSafeReturnPath(value: string): string | undefined {
  if (!value.startsWith("/") || value.startsWith("//")) {
    return undefined;
  }

  return value;
}

function revalidateDashboards(): void {
  revalidatePath("/");
}

function pluralize(count: number, label: string): string {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}
