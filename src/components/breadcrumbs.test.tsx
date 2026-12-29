import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Breadcrumbs } from "@/components/breadcrumbs";

describe("Breadcrumbs", () => {
  it("links every level but the current page, which is marked instead", () => {
    const html = renderToStaticMarkup(
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Bunnings", href: "/?site=bunnings" },
          { label: "DeWalt Drill" },
        ]}
      />,
    );

    expect(html).toContain('<nav aria-label="Breadcrumb">');
    expect(html.match(/<li/g)).toHaveLength(3);
    expect(html.match(/<a /g)).toHaveLength(2);
    expect(html).toMatch(/href="\/"[^>]*><svg[^>]*lucide-house.*?<\/svg>Home<\/a>/);
    expect(html).toMatch(/href="\/\?site=bunnings"[^>]*>Bunnings<\/a>/);
    expect(html).toMatch(/<span aria-current="page"[^>]*>DeWalt Drill<\/span>/);
    // A separator between each pair of levels.
    expect(html.match(/lucide-chevron-right/g)).toHaveLength(2);
  });
});
