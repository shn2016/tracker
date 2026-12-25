import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";

describe("retailer route redirects", () => {
  it("redirects legacy retailer slugs to query filters", async () => {
    const redirects = await nextConfig.redirects?.();

    expect(redirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "/bunnings",
          destination: "/?site=bunnings",
        }),
        expect.objectContaining({
          source: "/cw",
          destination: "/?site=chemist-warehouse",
        }),
        expect.objectContaining({
          source: "/jb-hi-fi",
          destination: "/?site=jb-hi-fi",
        }),
      ]),
    );
  });
});
