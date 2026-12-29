import { describe, expect, it } from "vitest";

import type { Product } from "@/lib/domain";
import { applyPriceCheck, createHistory, createNotification } from "@/lib/price-check";
import { minimalProduct } from "@/lib/repository/contract";

const CHECKED_AT = "2026-04-29T10:00:00.000Z";

function check(product: Product, price: number) {
  return applyPriceCheck({ product, price, currency: "AUD", checkedAt: CHECKED_AT, source: "manual" });
}

describe("applyPriceCheck", () => {
  it("records an unchanged price and counts it towards the stable cadence", () => {
    const product = minimalProduct("p", { currentPrice: 99, consecutiveStableChecks: 3 });

    const { history, notifications } = check(product, 99);

    expect(notifications).toEqual([]);
    expect(history).toMatchObject({ productId: "p", price: 99, checkedAt: CHECKED_AT, source: "manual" });
    expect(product).toMatchObject({
      checkCadence: "stable",
      consecutiveStableChecks: 4,
      lastCheckedAt: CHECKED_AT,
      nextCheckAt: "2026-04-30T10:00:00.000Z",
    });
    expect(product.lastChangeAt).toBeUndefined();
  });

  it("notifies about a price drop and resets the cadence", () => {
    const product = minimalProduct("p", { currentPrice: 99, consecutiveStableChecks: 8 });

    const { notifications } = check(product, 89.999);

    expect(product).toMatchObject({
      currentPrice: 90,
      checkCadence: "new",
      consecutiveStableChecks: 0,
      lastChangeAt: CHECKED_AT,
      nextCheckAt: "2026-04-29T16:00:00.000Z",
    });
    expect(notifications).toEqual([
      expect.objectContaining({
        type: "price-drop",
        price: 90,
        previousPrice: 99,
        message: "Product p dropped from $99.00 to $90.00.",
      }),
    ]);
  });

  it("does not notify about a price rise", () => {
    const product = minimalProduct("p", { currentPrice: 99 });

    expect(check(product, 120).notifications).toEqual([]);
    expect(product.lastChangeAt).toBe(CHECKED_AT);
  });

  it("notifies once when the price first reaches the target", () => {
    const product = minimalProduct("p", { currentPrice: 99, targetPrice: 80 });

    expect(check(product, 79).notifications.map((n) => n.type)).toEqual([
      "price-drop",
      "target-reached",
    ]);
    // Already at the target: a further drop is just a drop.
    expect(check(product, 75).notifications.map((n) => n.type)).toEqual(["price-drop"]);
    expect(product.checkCadence).toBe("watched");
  });

  it("clears the failure streak, which resumes paused checks", () => {
    const product = minimalProduct("p", {
      consecutiveFailures: 3,
      lastError: "Fetch failed with 404 Not Found.",
      lastFailedAt: "2026-04-29T09:00:00.000Z",
      lastFailureKind: "unavailable",
    });

    check(product, 99);

    expect(product).not.toHaveProperty("consecutiveFailures");
    expect(product).not.toHaveProperty("lastError");
    expect(product).not.toHaveProperty("lastFailedAt");
    expect(product).not.toHaveProperty("lastFailureKind");
  });

  it("lets the caller adjust the delay to the next check", () => {
    const product = minimalProduct("p");

    applyPriceCheck({
      product,
      price: 99,
      currency: "AUD",
      checkedAt: CHECKED_AT,
      source: "scheduled",
      cadenceHours: (hours) => hours + 1,
    });

    expect(product.nextCheckAt).toBe("2026-04-29T17:00:00.000Z");
  });
});

describe("createHistory", () => {
  it("rounds the price and uses the product's currency", () => {
    expect(createHistory({ id: "p", currency: "NZD" }, 10.005, CHECKED_AT, "initial")).toMatchObject({
      productId: "p",
      price: 10.01,
      currency: "NZD",
      source: "initial",
    });
  });
});

describe("createNotification", () => {
  it("describes a target being reached, leaving out unset prices", () => {
    const notification = createNotification({
      product: { id: "p", title: "Drill", currency: "AUD" },
      type: "target-reached",
      price: 70,
      targetPrice: 75,
      createdAt: CHECKED_AT,
    });

    expect(notification).toMatchObject({
      message: "Drill reached your target of $75.00.",
      targetPrice: 75,
    });
    expect(notification).not.toHaveProperty("previousPrice");
  });
});
