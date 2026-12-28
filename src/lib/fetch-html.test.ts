import { describe, expect, it } from "vitest";

import { fetchProductHtml, readResponseTextWithLimit } from "@/lib/fetch-html";

describe("fetchProductHtml", () => {
  it("times out slow requests", async () => {
    await expect(
      fetchProductHtml("https://www.bunnings.com.au/product_p123", {
        fetchImpl: async (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Request aborted.", "AbortError"));
            });
          }),
        timeoutMs: 1,
      }),
    ).rejects.toThrow(/timed out/);
  });

  it("rejects oversized response bodies while streaming", async () => {
    const response = new Response("abcdef", {
      headers: {
        "content-type": "text/html",
      },
    });

    await expect(readResponseTextWithLimit(response, 3)).rejects.toThrow(
      /exceeds 3 bytes/,
    );
  });

  it("rejects non-text responses", async () => {
    await expect(
      fetchProductHtml("https://www.bunnings.com.au/product_p123", {
        fetchImpl: async () =>
          new Response("binary", {
            headers: {
              "content-type": "application/octet-stream",
            },
          }),
      }),
    ).rejects.toThrow(/Expected a text response/);
  });

  it("follows safe redirects manually", async () => {
    const fetchedUrls: string[] = [];

    const html = await fetchProductHtml("https://www.bunnings.com.au/old-product_p123", {
      fetchImpl: async (input) => {
        fetchedUrls.push(String(input));
        if (String(input).includes("old-product")) {
          return new Response(null, {
            status: 302,
            headers: {
              location: "https://bunnings.com.au/new-product_p123",
            },
          });
        }

        return new Response("<main>ok</main>", {
          headers: {
            "content-type": "text/html",
          },
        });
      },
    });

    expect(html).toBe("<main>ok</main>");
    expect(fetchedUrls).toEqual([
      "https://www.bunnings.com.au/old-product_p123",
      "https://bunnings.com.au/new-product_p123",
    ]);
  });

  it("rejects a product URL that redirects to the retailer's homepage", async () => {
    // JB Hi-Fi answers removed products with `302 Location: https://www.jbhifi.com.au/`.
    await expect(
      fetchProductHtml("https://www.jbhifi.com.au/products/removed-product", {
        fetchImpl: async () =>
          new Response(null, {
            status: 302,
            headers: { location: "https://www.jbhifi.com.au/" },
          }),
      }),
    ).rejects.toThrow(/redirected this page to its homepage/);
  });

  it("rejects redirects to disallowed hosts", async () => {
    await expect(
      fetchProductHtml("https://www.bunnings.com.au/product_p123", {
        fetchImpl: async () =>
          new Response(null, {
            status: 302,
            headers: {
              location: "https://example.com/steal",
            },
          }),
      }),
    ).rejects.toThrow(/disallowed host/);
  });

  it("rejects redirects to internal hosts", async () => {
    await expect(
      fetchProductHtml("https://www.bunnings.com.au/product_p123", {
        fetchImpl: async () =>
          new Response(null, {
            status: 302,
            headers: {
              location: "http://127.0.0.1:3000/private",
            },
          }),
      }),
    ).rejects.toThrow(/internal host/);
  });

  it("rejects redirect loops past the configured limit", async () => {
    await expect(
      fetchProductHtml("https://www.bunnings.com.au/product_p123", {
        fetchImpl: async (input) =>
          new Response(null, {
            status: 302,
            headers: {
              location: String(input).includes("next=1")
                ? "https://www.bunnings.com.au/product_p123?next=2"
                : "https://www.bunnings.com.au/product_p123?next=1",
            },
          }),
        maxRedirects: 1,
      }),
    ).rejects.toThrow(/Too many redirects/);
  });
});
