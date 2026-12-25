import { describe, expect, it } from "vitest";

import { BRAND_STYLES, getBrandStyle } from "@/lib/brand-styles";
import { SUPPORTED_SITES } from "@/lib/domain";

describe("brand styles", () => {
  it("defines a distinct style for every supported site", () => {
    expect(Object.keys(BRAND_STYLES).sort()).toEqual([...SUPPORTED_SITES].sort());
    expect(new Set(Object.values(BRAND_STYLES).map((style) => style.badgeClassName)).size).toBe(
      SUPPORTED_SITES.length,
    );
  });

  it("uses brand-specific accents for card, badge, and active nav states", () => {
    const bunnings = getBrandStyle("bunnings");

    expect(bunnings.badgeClassName).toContain("bg-[#007a3d]");
    expect(bunnings.cardClassName).toContain("border-l-[#007a3d]");
    expect(bunnings.navActiveClassName).toContain("bg-[#007a3d]");
    expect(getBrandStyle("chemist-warehouse").badgeClassName).toContain("border-[#ffd200]");
    expect(getBrandStyle("chemist-warehouse").badgeClassName).toContain("bg-[#e1251b]");
  });
});
