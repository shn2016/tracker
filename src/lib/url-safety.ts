import { isIP } from "node:net";

import type { SiteId } from "@/lib/domain";
import { getAdapterForUrl } from "@/lib/sites/registry";

const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
]);

export function assertSafeRetailerProductUrl(input: string | URL): SiteId {
  const url = typeof input === "string" ? new URL(input) : input;
  const hostname = normalizeHostname(url.hostname);

  if (isInternalHostname(hostname)) {
    throw new Error("Internal product URLs are not allowed.");
  }

  const adapter = getAdapterForUrl(url);
  if (!isAllowedRetailerHostname(adapter.site, hostname)) {
    throw new Error(
      "Unsupported site. Paste a Bunnings, JB Hi-Fi, or Chemist Warehouse product URL.",
    );
  }

  if (!isProductPath(adapter.site, url.pathname)) {
    throw new Error(
      "Paste a direct Bunnings, JB Hi-Fi, or Chemist Warehouse product URL.",
    );
  }

  return adapter.site;
}

function isAllowedRetailerHostname(site: SiteId, hostname: string): boolean {
  if (site === "bunnings") {
    return hostname === "bunnings.com.au" || hostname === "www.bunnings.com.au";
  }

  if (site === "chemist-warehouse") {
    return (
      hostname === "chemistwarehouse.com.au" || hostname === "www.chemistwarehouse.com.au"
    );
  }

  return hostname === "jbhifi.com.au" || hostname === "www.jbhifi.com.au";
}

function isProductPath(site: SiteId, pathname: string): boolean {
  if (site === "bunnings") {
    return /_p[0-9]+$/i.test(pathname);
  }

  if (site === "chemist-warehouse") {
    return pathname.toLowerCase().startsWith("/buy/");
  }

  return pathname.toLowerCase().startsWith("/products/");
}

function isInternalHostname(hostname: string): boolean {
  if (LOCAL_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost")) {
    return true;
  }

  if (isIP(hostname) === 4) {
    return isPrivateIpv4(hostname);
  }

  if (isIP(hostname) === 6) {
    return isPrivateIpv6(hostname);
  }

  return false;
}

function isPrivateIpv4(hostname: string): boolean {
  const octets = hostname.split(".").map(Number);
  const [first, second, third] = octets;

  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }

  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 192 && second === 0 && third === 0) ||
    (first === 198 && (second === 18 || second === 19)) ||
    first >= 224
  );
}

function isPrivateIpv6(hostname: string): boolean {
  const normalized = hostname.toLowerCase();

  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80") ||
    normalized.startsWith("::ffff:127.") ||
    normalized.startsWith("::ffff:10.") ||
    normalized.startsWith("::ffff:192.168.") ||
    normalized.startsWith("::ffff:169.254.")
  );
}

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "");
}
