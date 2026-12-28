import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Product } from "@/lib/domain";

const service = {
  addProductByIdentifier: vi.fn(),
  addProductByUrl: vi.fn(),
  deleteProduct: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  markNotificationRead: vi.fn(),
  markProductNotificationsRead: vi.fn(),
  refreshDueProducts: vi.fn(),
  refreshProduct: vi.fn(),
  updateTargetPrice: vi.fn(),
};
const revalidatePath = vi.fn();

vi.mock("@/lib/runtime", () => ({
  getTrackerService: () => service,
}));

vi.mock("next/cache", () => ({
  revalidatePath,
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

describe("checkDueProductsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the tracked product site when adding by URL", async () => {
    const { addProductAction } = await import("@/app/actions");
    service.addProductByUrl.mockResolvedValueOnce(createProduct("product-1", "chemist-warehouse"));
    const formData = new FormData();
    formData.set("url", "https://www.chemistwarehouse.com.au/buy/63126/test");

    await expect(addProductAction({}, formData)).resolves.toMatchObject({
      ok: true,
      message: "Product product-1 is now being tracked.",
      productId: "product-1",
      site: "chemist-warehouse",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("passes optional target price when adding by URL", async () => {
    const { addProductAction } = await import("@/app/actions");
    service.addProductByUrl.mockResolvedValueOnce(createProduct("product-1", "bunnings"));
    const formData = new FormData();
    formData.set("url", "https://www.bunnings.com.au/test_p123");
    formData.set("targetPrice", "250");

    await expect(addProductAction({}, formData)).resolves.toMatchObject({
      ok: true,
    });
    expect(service.addProductByUrl).toHaveBeenCalledWith({
      replaceExisting: false,
      targetPrice: 250,
      url: "https://www.bunnings.com.au/test_p123",
    });
  });

  it("returns the tracked product site when adding by SKU", async () => {
    const { addProductByIdentifierAction } = await import("@/app/actions");
    service.addProductByIdentifier.mockResolvedValueOnce(createProduct("product-2", "jb-hi-fi"));
    const formData = new FormData();
    formData.set("site", "jb-hi-fi");
    formData.set("identifier", "810882");

    await expect(addProductByIdentifierAction({}, formData)).resolves.toMatchObject({
      ok: true,
      message: "Product product-2 is now being tracked.",
      productId: "product-2",
      site: "jb-hi-fi",
    });
    expect(service.addProductByIdentifier).toHaveBeenCalledWith({
      identifier: "810882",
      site: "jb-hi-fi",
      targetPrice: undefined,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("updates and removes target prices", async () => {
    const { updateTargetPriceStateAction } = await import("@/app/actions");
    service.updateTargetPrice.mockResolvedValueOnce(createProduct("product-1"));
    const setFormData = new FormData();
    setFormData.set("productId", "product-1");
    setFormData.set("targetPrice", "300");

    await expect(updateTargetPriceStateAction({}, setFormData)).resolves.toMatchObject({
      ok: true,
      message: "Product product-1 target was set.",
    });
    expect(service.updateTargetPrice).toHaveBeenCalledWith("product-1", 300);

    service.updateTargetPrice.mockResolvedValueOnce(createProduct("product-1"));
    const removeFormData = new FormData();
    removeFormData.set("productId", "product-1");
    removeFormData.set("intent", "remove");

    await expect(updateTargetPriceStateAction({}, removeFormData)).resolves.toMatchObject({
      ok: true,
      message: "Product product-1 target was removed.",
    });
    expect(service.updateTargetPrice).toHaveBeenCalledWith("product-1", undefined);
  });

  it("marks notifications as read", async () => {
    const { markNotificationReadStateAction } = await import("@/app/actions");
    service.markNotificationRead.mockResolvedValueOnce({});
    const formData = new FormData();
    formData.set("notificationId", "notification-1");

    await expect(markNotificationReadStateAction({}, formData)).resolves.toEqual({
      ok: true,
      message: "Notification marked as read.",
    });
    expect(service.markNotificationRead).toHaveBeenCalledWith("notification-1");
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("returns to the home list after deleting a product opened from home", async () => {
    const { deleteProductAction } = await import("@/app/actions");
    const { redirect } = await import("next/navigation");
    const formData = new FormData();
    formData.set("productId", "product-1");
    formData.set("returnTo", "/");

    await deleteProductAction(formData);

    expect(service.deleteProduct).toHaveBeenCalledWith("product-1");
    expect(redirect).toHaveBeenCalledWith("/");
  });

  it.each(["//evil.example/x", "/\\evil.example/x", "https://evil.example/x"])(
    "never redirects off-site after deleting (returnTo %j)",
    async (returnTo) => {
      const { deleteProductAction } = await import("@/app/actions");
      const { redirect } = await import("next/navigation");
      const formData = new FormData();
      formData.set("productId", "product-1");
      formData.set("returnTo", returnTo);

      await deleteProductAction(formData);

      expect(service.deleteProduct).toHaveBeenCalledWith("product-1");
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it("marks all notifications as read and reports how many", async () => {
    const { markAllNotificationsReadStateAction } = await import("@/app/actions");
    service.markAllNotificationsRead.mockResolvedValueOnce(3);

    await expect(markAllNotificationsReadStateAction()).resolves.toEqual({
      ok: true,
      message: "3 notifications marked as read.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("marks a product's notifications read when its page opens", async () => {
    const { markProductNotificationsReadAction } = await import("@/app/actions");
    service.markProductNotificationsRead.mockResolvedValueOnce(2);
    const openedAt = "2026-04-29T08:00:00.000Z";

    await markProductNotificationsReadAction("product-1", openedAt);

    expect(service.markProductNotificationsRead).toHaveBeenCalledWith("product-1", openedAt);
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("skips revalidation when opening a product with nothing unread", async () => {
    const { markProductNotificationsReadAction } = await import("@/app/actions");
    service.markProductNotificationsRead.mockResolvedValueOnce(0);

    await markProductNotificationsReadAction("product-1");

    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("never throws from the product-page mark-read action", async () => {
    const { markProductNotificationsReadAction } = await import("@/app/actions");
    service.markProductNotificationsRead.mockRejectedValueOnce(new Error("lock timeout"));

    await expect(markProductNotificationsReadAction("product-1")).resolves.toBeUndefined();
  });

  it("refreshes competitor prices with explicit feedback", async () => {
    const { refreshCompetitorPricesStateAction } = await import("@/app/actions");
    service.refreshProduct.mockResolvedValueOnce(createProduct("product-1"));
    const formData = new FormData();
    formData.set("productId", "product-1");

    await expect(refreshCompetitorPricesStateAction({}, formData)).resolves.toEqual({
      ok: true,
      message: "Product product-1 competitor prices were checked.",
    });
    expect(service.refreshProduct).toHaveBeenCalledWith("product-1", "manual");
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith("/products/product-1");
  });

  it("reports when there are no due products", async () => {
    const { checkDueProductsAction } = await import("@/app/actions");
    service.refreshDueProducts.mockResolvedValueOnce({
      checked: 0,
      failed: [],
      succeeded: [],
    });

    await expect(checkDueProductsAction({}, new FormData())).resolves.toEqual({
      ok: true,
      message: "No due products to check.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("summarizes successful and failed due-product checks", async () => {
    const { checkDueProductsAction } = await import("@/app/actions");
    service.refreshDueProducts.mockResolvedValueOnce({
      checked: 2,
      failed: [
        {
          error: "Fetch failed",
          productId: "product-2",
          title: "Broken product",
          url: "https://www.jbhifi.com.au/products/broken",
        },
      ],
      succeeded: [createProduct("product-1")],
    });

    await expect(checkDueProductsAction({}, new FormData())).resolves.toEqual({
      ok: false,
      message: "Checked 2 due products. 1 refreshed, 1 failed.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith("/products/product-1");
    expect(revalidatePath).toHaveBeenCalledWith("/products/product-2");
  });
});

function createProduct(id: string, site: Product["site"] = "jb-hi-fi"): Product {
  const now = "2026-04-30T00:00:00.000Z";

  return {
    id,
    title: `Product ${id}`,
    url: `https://www.jbhifi.com.au/products/${id}`,
    site,
    sku: id,
    productId: id,
    currentPrice: 399,
    currency: "AUD",
    checkCadence: "new",
    consecutiveStableChecks: 0,
    createdAt: now,
    lastCheckedAt: now,
    nextCheckAt: now,
    updatedAt: now,
  };
}
