const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "msclkid",
]);

export function canonicalizeProductUrl(input: string): string {
  const url = new URL(input.trim());

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only http and https product links are supported.");
  }

  url.hash = "";

  for (const key of Array.from(url.searchParams.keys())) {
    if (key.toLowerCase().startsWith("utm_") || TRACKING_PARAMS.has(key)) {
      url.searchParams.delete(key);
    }
  }

  url.hostname = url.hostname.toLowerCase();
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";

  return url.toString();
}
