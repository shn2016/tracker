import { describe, expect, it } from "vitest";

import { authorizeApiMutationRequest } from "@/lib/api-auth";

describe("authorizeApiMutationRequest", () => {
  it("allows local development requests when no token is configured", () => {
    const request = new Request("http://localhost/api/products", { method: "POST" });

    expect(authorizeApiMutationRequest(request, "")).toEqual({ ok: true });
  });

  it("requires a bearer token when configured", () => {
    const request = new Request("http://localhost/api/products", { method: "POST" });

    expect(authorizeApiMutationRequest(request, "secret-token")).toEqual({
      ok: false,
      status: 401,
      error: "Missing API token.",
    });
  });

  it("rejects invalid bearer tokens", () => {
    const request = new Request("http://localhost/api/products", {
      headers: {
        authorization: "Bearer wrong-token",
      },
      method: "POST",
    });

    expect(authorizeApiMutationRequest(request, "secret-token")).toEqual({
      ok: false,
      status: 403,
      error: "Invalid API token.",
    });
  });

  it("accepts the configured bearer token", () => {
    const request = new Request("http://localhost/api/products", {
      headers: {
        authorization: "Bearer secret-token",
      },
      method: "POST",
    });

    expect(authorizeApiMutationRequest(request, "secret-token")).toEqual({ ok: true });
  });
});
