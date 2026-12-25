import { describe, expect, it } from "vitest";

import {
  DESIGN_TOKEN_CSS_VARIABLES,
  DESIGN_TOKENS,
  getDesignTokenStyle,
} from "@/lib/design-tokens";

describe("design tokens", () => {
  it("exposes Tailwind theme CSS variables from the token source", () => {
    expect(DESIGN_TOKEN_CSS_VARIABLES["--color-accent"]).toBe(DESIGN_TOKENS.color.accent);
    expect(DESIGN_TOKEN_CSS_VARIABLES["--radius-card"]).toBe(DESIGN_TOKENS.radius.card);
    expect(DESIGN_TOKEN_CSS_VARIABLES["--shadow-soft"]).toBe(DESIGN_TOKENS.shadow.soft);
  });

  it("returns a style object that can be attached to the root element", () => {
    expect(getDesignTokenStyle()).toMatchObject({
      "--color-page": DESIGN_TOKENS.color.page,
      "--color-ink": DESIGN_TOKENS.color.text,
      "--size-shell": DESIGN_TOKENS.size.shell,
    });
  });
});
