import type { SiteId } from "@/lib/domain";

export type BrandStyle = {
  badgeClassName: string;
  cardClassName: string;
  navActiveClassName: string;
};

export const BRAND_STYLES: Record<SiteId, BrandStyle> = {
  bunnings: {
    badgeClassName: "border-[#007a3d] bg-[#007a3d] text-white",
    cardClassName: "border-l-4 border-l-[#007a3d]",
    navActiveClassName: "bg-[#007a3d] text-white shadow-tight",
  },
  "chemist-warehouse": {
    badgeClassName: "border-[#ffd200] bg-[#e1251b] text-white shadow-[inset_0_0_0_1px_rgb(255_210_0_/_72%)]",
    cardClassName: "border-l-4 border-l-[#e1251b]",
    navActiveClassName: "border border-[#ffd200] bg-[#e1251b] text-white shadow-tight",
  },
  "jb-hi-fi": {
    badgeClassName: "border-[#ffcf00] bg-[#ffcf00] text-[#151515]",
    cardClassName: "border-l-4 border-l-[#ffcf00]",
    navActiveClassName: "bg-[#ffcf00] text-[#151515] shadow-tight",
  },
};

export function getBrandStyle(site: SiteId): BrandStyle {
  return BRAND_STYLES[site];
}
