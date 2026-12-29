import { describe, expect, it } from "vitest";

import {
  classifyCheckFailure,
  getErrorMessage,
  HttpStatusError,
  ProductNotFoundError,
  ProductUnavailableError,
} from "@/lib/errors";

describe("classifyCheckFailure", () => {
  it.each([404, 410])("treats HTTP %s as the product being gone", (status) => {
    expect(classifyCheckFailure(new HttpStatusError(status, "Gone"))).toBe("unavailable");
  });

  it("treats an explicit unavailable error as the product being gone", () => {
    expect(classifyCheckFailure(new ProductUnavailableError("Replaced."))).toBe("unavailable");
  });

  it.each([
    ["a 403", new HttpStatusError(403, "Forbidden")],
    ["a 500", new HttpStatusError(500, "Internal Server Error")],
    ["a timeout", new DOMException("The operation timed out.", "TimeoutError")],
    ["a parse failure", new Error("Could not find a price.")],
    ["a non-error", "boom"],
  ])("treats %s as unable to check", (_label, error) => {
    expect(classifyCheckFailure(error)).toBe("error");
  });
});

describe("error types", () => {
  it("describe themselves", () => {
    const http = new HttpStatusError(404, "Not Found");
    expect(http).toBeInstanceOf(Error);
    expect(http.status).toBe(404);
    expect(http.message).toBe("Fetch failed with 404 Not Found.");
    expect(http.name).toBe("HttpStatusError");
    expect(new ProductNotFoundError().message).toBe("Product not found.");
    expect(new ProductUnavailableError("Gone.").name).toBe("ProductUnavailableError");
  });
});

describe("getErrorMessage", () => {
  it("prefers the error message, then a string, then the fallback", () => {
    expect(getErrorMessage(new Error("Nope."))).toBe("Nope.");
    expect(getErrorMessage("Plain text")).toBe("Plain text");
    expect(getErrorMessage(new Error(""))).toBe("Unknown error.");
    expect(getErrorMessage(undefined, "Try again.")).toBe("Try again.");
    expect(getErrorMessage({ message: "not an Error" })).toBe("Unknown error.");
  });
});
