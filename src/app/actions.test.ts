import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Product } from "@/lib/domain";

const service = {
  addProductByUrl: vi.fn(),
  deleteProduct: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  markNotificationRead: vi.fn(),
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

describe("server actions", () => {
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

  it("only offers adding products by URL", async () => {
    const actions = await import("@/app/actions");

    expect(actions).not.toHaveProperty("addProductByIdentifierAction");
    expect(actions).not.toHaveProperty("markProductNotificationsReadAction");
  });

  it("reports why adding a product failed", async () => {
    const { addProductAction } = await import("@/app/actions");
    service.addProductByUrl.mockRejectedValueOnce(new Error("Unsupported retailer URL."));
    const formData = new FormData();
    formData.set("url", "https://example.com/x");

    await expect(addProductAction({}, formData)).resolves.toEqual({
      ok: false,
      message: "Unsupported retailer URL.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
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

  it("returns to the retailer view after deleting a product from its page", async () => {
    const { deleteProductAction } = await import("@/app/actions");
    const { redirect } = await import("next/navigation");
    const formData = new FormData();
    formData.set("productId", "product-1");
    formData.set("returnTo", "/?site=bunnings");

    await deleteProductAction(formData);

    expect(service.deleteProduct).toHaveBeenCalledWith("product-1");
    expect(redirect).toHaveBeenCalledWith("/?site=bunnings");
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

  it("marks the notifications that were shown as read and reports how many", async () => {
    const { markAllNotificationsReadStateAction } = await import("@/app/actions");
    service.markAllNotificationsRead.mockResolvedValueOnce(3);
    const formData = new FormData();
    formData.set("createdBefore", "2026-04-29T08:00:00.000Z");

    await expect(markAllNotificationsReadStateAction({}, formData)).resolves.toEqual({
      ok: true,
      message: "3 notifications marked as read.",
    });
    expect(service.markAllNotificationsRead).toHaveBeenCalledWith("2026-04-29T08:00:00.000Z");
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it.each([
    ["missing", undefined],
    ["not a date", "yesterday-ish"],
  ])("marks every notification read when the cutoff is %s", async (_label, createdBefore) => {
    const { markAllNotificationsReadStateAction } = await import("@/app/actions");
    service.markAllNotificationsRead.mockResolvedValueOnce(0);
    const formData = new FormData();
    if (createdBefore) {
      formData.set("createdBefore", createdBefore);
    }

    await expect(markAllNotificationsReadStateAction({}, formData)).resolves.toEqual({
      ok: true,
      message: "No unread notifications.",
    });
    expect(service.markAllNotificationsRead).toHaveBeenCalledWith(undefined);
  });

  it("reports a failure to mark notifications read", async () => {
    const { markNotificationReadStateAction } = await import("@/app/actions");
    service.markNotificationRead.mockRejectedValueOnce(new Error("Notification not found."));
    const formData = new FormData();
    formData.set("notificationId", "missing");

    await expect(markNotificationReadStateAction({}, formData)).resolves.toEqual({
      ok: false,
      message: "Notification not found.",
    });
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
      skipped: 0,
      succeeded: [],
    });

    await expect(checkDueProductsAction({}, new FormData())).resolves.toEqual({
      ok: true,
      message: "No due products to check.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/");
  });

  it("mentions paused products that were skipped", async () => {
    const { checkDueProductsAction } = await import("@/app/actions");
    service.refreshDueProducts.mockResolvedValueOnce({
      checked: 0,
      failed: [],
      skipped: 2,
      succeeded: [],
    });

    await expect(checkDueProductsAction({}, new FormData())).resolves.toEqual({
      ok: true,
      message: "No due products to check. 2 paused products skipped.",
    });
  });

  it("says when a failure just paused a product", async () => {
    const { checkDueProductsAction } = await import("@/app/actions");
    service.refreshDueProducts.mockResolvedValueOnce({
      checked: 1,
      failed: [
        {
          error: "Fetch failed with 404 Not Found.",
          paused: true,
          productId: "product-2",
          title: "Gone product",
          url: "https://www.jbhifi.com.au/products/gone",
        },
      ],
      skipped: 1,
      succeeded: [],
    });

    await expect(checkDueProductsAction({}, new FormData())).resolves.toEqual({
      ok: false,
      message:
        "Checked 1 due product. 0 refreshed, 1 failed. 1 product paused after repeated failures. 1 paused product skipped.",
    });
  });

  it("summarizes successful and failed due-product checks", async () => {
    const { checkDueProductsAction } = await import("@/app/actions");
    service.refreshDueProducts.mockResolvedValueOnce({
      checked: 2,
      failed: [
        {
          error: "Fetch failed",
          paused: false,
          productId: "product-2",
          title: "Broken product",
          url: "https://www.jbhifi.com.au/products/broken",
        },
      ],
      skipped: 0,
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
