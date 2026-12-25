import type { SiteId } from "@/lib/domain";

export type ParsedProduct = {
  title: string;
  price: number;
  currency: string;
  imageUrl?: string;
  sku?: string;
  productId?: string;
};

export type SiteAdapter = {
  site: SiteId;
  label: string;
  match(url: URL): boolean;
  parse(html: string, url: URL): ParsedProduct;
};
