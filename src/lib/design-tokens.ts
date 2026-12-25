import type { CSSProperties } from "react";

type CssVariableName = `--${string}`;

export const DESIGN_TOKENS = {
  color: {
    page: "#f7f9f6",
    pageWash: "#eef5f1",
    text: "#17201d",
    textSoft: "#34413d",
    muted: "#62736e",
    line: "#d8e0dc",
    lineStrong: "#bdccc5",
    surface: "rgb(255 255 255 / 78%)",
    surfaceSolid: "#ffffff",
    surfaceMuted: "#f1f5f2",
    accent: "#0f766e",
    accentStrong: "#115e59",
    accentSoft: "#dcefeb",
    warm: "#b7791f",
    danger: "#b42318",
  },
  radius: {
    control: "8px",
    card: "8px",
    pill: "999px",
  },
  shadow: {
    soft: "0 18px 56px rgb(23 32 29 / 9%)",
    tight: "0 10px 28px rgb(23 32 29 / 8%)",
  },
  size: {
    shell: "1240px",
    control: "48px",
    controlCompact: "42px",
  },
} as const;

export const DESIGN_TOKEN_CSS_VARIABLES = {
  "--color-page": DESIGN_TOKENS.color.page,
  "--color-page-wash": DESIGN_TOKENS.color.pageWash,
  "--color-ink": DESIGN_TOKENS.color.text,
  "--color-ink-soft": DESIGN_TOKENS.color.textSoft,
  "--color-muted": DESIGN_TOKENS.color.muted,
  "--color-line": DESIGN_TOKENS.color.line,
  "--color-line-strong": DESIGN_TOKENS.color.lineStrong,
  "--color-surface": DESIGN_TOKENS.color.surface,
  "--color-surface-solid": DESIGN_TOKENS.color.surfaceSolid,
  "--color-surface-muted": DESIGN_TOKENS.color.surfaceMuted,
  "--color-accent": DESIGN_TOKENS.color.accent,
  "--color-accent-strong": DESIGN_TOKENS.color.accentStrong,
  "--color-accent-soft": DESIGN_TOKENS.color.accentSoft,
  "--color-warm": DESIGN_TOKENS.color.warm,
  "--color-danger": DESIGN_TOKENS.color.danger,
  "--radius-control": DESIGN_TOKENS.radius.control,
  "--radius-card": DESIGN_TOKENS.radius.card,
  "--radius-pill": DESIGN_TOKENS.radius.pill,
  "--shadow-soft": DESIGN_TOKENS.shadow.soft,
  "--shadow-tight": DESIGN_TOKENS.shadow.tight,
  "--size-shell": DESIGN_TOKENS.size.shell,
  "--size-control": DESIGN_TOKENS.size.control,
  "--size-control-compact": DESIGN_TOKENS.size.controlCompact,
} satisfies Record<CssVariableName, string>;

export function getDesignTokenStyle(): CSSProperties {
  return DESIGN_TOKEN_CSS_VARIABLES as CSSProperties;
}
