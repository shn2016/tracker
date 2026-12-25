import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Product } from "@/lib/domain";

const service = {
  addProductByIdentifier: vi.fn(),
  addProductByUrl: vi.fn(),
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
