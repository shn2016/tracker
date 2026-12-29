import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CheckStatusBadge, CheckStatusNotice } from "@/components/check-status";
import type { Product } from "@/lib/domain";

type StatusFields = Pick<
  Product,
  "consecutiveFailures" | "lastError" | "lastFailedAt" | "lastFailureKind"
>;

describe("CheckStatusBadge", () => {
  it.each([
    [{}, undefined],
    [{ consecutiveFailures: 0 }, undefined],
    [{ consecutiveFailures: 2, lastFailureKind: "unavailable" }, "Check failed"],
    [{ consecutiveFailures: 3, lastFailureKind: "unavailable" }, "No longer available"],
    [{ consecutiveFailures: 4, lastFailureKind: "error" }, "Unable to check"],
    [{ consecutiveFailures: 3 }, "Unable to check"],
  ] satisfies Array<[StatusFields, string | undefined]>)("labels %j as %s", (product, label) => {
    const html = renderToStaticMarkup(<CheckStatusBadge product={product} />);

    expect(html).toEqual(label ? expect.stringContaining(label) : "");
  });

  it("puts the last error in the tooltip", () => {
    const html = renderToStaticMarkup(
      <CheckStatusBadge product={{ consecutiveFailures: 1, lastError: "Timed out" }} />,
    );

    expect(html).toContain('title="Last error: Timed out"');
  });
});

describe("CheckStatusNotice", () => {
  it("renders nothing while checks succeed", () => {
    expect(renderToStaticMarkup(<CheckStatusNotice product={{}} />)).toBe("");
  });

  it("counts down to the pause while checks are failing", () => {
    const html = renderToStaticMarkup(
      <CheckStatusNotice product={{ consecutiveFailures: 2, lastFailureKind: "error" }} />,
    );

    expect(html).toContain("The last 2 checks failed");
    expect(html).toContain("Automatic checks pause after 1 more failure in a row.");
    expect(html).not.toContain("Recent failed checks");
  });

  it("says checks are paused and how to resume them", () => {
    const html = renderToStaticMarkup(
      <CheckStatusNotice product={{ consecutiveFailures: 3, lastFailureKind: "unavailable" }} />,
    );

    expect(html).toContain("No longer available: automatic checks paused");
    expect(html).toContain("a successful check resumes automatic checks");
  });
});
