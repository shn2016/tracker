import clsx from "clsx";

import type { SiteId } from "@/lib/domain";
import { getSiteLabel } from "@/lib/sites/registry";

export function RetailerLogo({
  className,
  site,
}: {
  className?: string;
  site: SiteId;
}): React.JSX.Element {
  const label = getLogoLabel(site);

  return (
    <span
      aria-label={getSiteLabel(site)}
      className={clsx(
        "inline-flex h-7 shrink-0 items-center justify-center rounded-[6px] border px-2 text-[0.68rem] font-black leading-none tracking-wide shadow-tight",
        getLogoClassName(site),
        className,
      )}
      title={getSiteLabel(site)}
    >
      {label}
    </span>
  );
}

function getLogoLabel(site: SiteId): string {
  if (site === "chemist-warehouse") {
    return "CW";
  }

  if (site === "jb-hi-fi") {
    return "JB Hi-Fi";
  }

  return "Bunnings";
}

function getLogoClassName(site: SiteId): string {
  if (site === "chemist-warehouse") {
    return "border-[#ffd200] bg-[#e1251b] text-white shadow-[inset_0_0_0_1px_rgb(255_210_0_/_80%)]";
  }

  if (site === "jb-hi-fi") {
    return "border-[#151515] bg-[#ffcf00] text-[#151515]";
  }

  return "border-[#007a3d] bg-[#007a3d] text-white";
}
