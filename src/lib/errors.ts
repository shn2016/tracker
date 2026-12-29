import type { CheckFailureKind } from "@/lib/domain";

/** A retailer answered with a non-success HTTP status. */
export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    statusText: string,
  ) {
    super(`Fetch failed with ${status} ${statusText}.`);
    this.name = "HttpStatusError";
  }
}

/** The retailer indicates the tracked product is gone (removed, replaced, redirected away). */
export class ProductUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProductUnavailableError";
  }
}

/** The tracked product id does not exist (e.g. it was deleted in another tab). */
export class ProductNotFoundError extends Error {
  constructor() {
    super("Product not found.");
    this.name = "ProductNotFoundError";
  }
}

const GONE_STATUSES = new Set([404, 410]);

export function classifyCheckFailure(error: unknown): CheckFailureKind {
  if (error instanceof ProductUnavailableError) {
    return "unavailable";
  }

  if (error instanceof HttpStatusError && GONE_STATUSES.has(error.status)) {
    return "unavailable";
  }

  return "error";
}

export function getErrorMessage(error: unknown, fallback = "Unknown error."): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return typeof error === "string" && error ? error : fallback;
}
