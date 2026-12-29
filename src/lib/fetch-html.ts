import { isIP } from "node:net";

import { HttpStatusError, ProductUnavailableError } from "@/lib/errors";

const TEXT_CONTENT_TYPES = ["text/html", "application/json", "text/plain"];

const REQUEST_HEADERS = {
  accept:
    "text/html,application/xhtml+xml,application/json,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "en-AU,en;q=0.9",
  "cache-control": "no-cache",
  pragma: "no-cache",
  "user-agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
};

export type FetchHtml = (url: string) => Promise<string>;

export const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
// Retail pages are large: The Good Guys pages exceeded 1.5 MB and a JB Hi-Fi page
// was 1.35 MB. The limit only guards against runaway responses.
export const DEFAULT_MAX_RESPONSE_BYTES = 5_000_000;
export const DEFAULT_MAX_REDIRECTS = 3;

type FetchProductHtmlOptions = {
  fetchImpl?: typeof fetch;
  maxRedirects?: number;
  maxBytes?: number;
  timeoutMs?: number;
};

export async function fetchProductHtml(
  url: string,
  {
    fetchImpl = fetch,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    maxBytes = DEFAULT_MAX_RESPONSE_BYTES,
    timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
  }: FetchProductHtmlOptions = {},
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const initialUrl = new URL(url);
  validateFetchUrl(initialUrl);
  let currentUrl = initialUrl;
  let redirectCount = 0;

  try {
    while (true) {
      const response = await fetchImpl(currentUrl.toString(), {
        headers: REQUEST_HEADERS,
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
      });

      if (!isRedirectResponse(response)) {
        if (!response.ok) {
          throw new HttpStatusError(response.status, response.statusText);
        }

        const contentType = response.headers.get("content-type") ?? "";
        if (contentType && !TEXT_CONTENT_TYPES.some((type) => contentType.includes(type))) {
          throw new Error(`Expected a text response, received ${contentType}.`);
        }

        return await readResponseTextWithLimit(response, maxBytes);
      }

      if (redirectCount >= maxRedirects) {
        throw new Error(`Too many redirects while fetching ${initialUrl.hostname}.`);
      }

      const location = response.headers.get("location");
      if (!location) {
        throw new Error(`Redirect response from ${currentUrl.hostname} did not include a location.`);
      }

      const nextUrl = new URL(location, currentUrl);
      validateFetchUrl(nextUrl);
      if (!isAllowedRedirectHost(initialUrl, nextUrl)) {
        throw new Error(`Redirect to disallowed host: ${nextUrl.hostname}.`);
      }

      // Retailers (e.g. JB Hi-Fi) answer removed product URLs with a redirect to the
      // homepage. Parsing that page as "the product" can only produce a wrong result.
      if (nextUrl.pathname === "/" && initialUrl.pathname !== "/") {
        throw new ProductUnavailableError(
          `${initialUrl.hostname} redirected this page to its homepage; the product may have been removed.`,
        );
      }

      currentUrl = nextUrl;
      redirectCount += 1;
    }
  } catch (error) {
    if (isAbortError(error)) {
      throw new Error(`Fetch timed out after ${timeoutMs}ms.`);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function isRedirectResponse(response: Response): boolean {
  return [301, 302, 303, 307, 308].includes(response.status);
}

function validateFetchUrl(url: URL): void {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`Unsupported redirect protocol: ${url.protocol}`);
  }

  const hostname = normalizeHostname(url.hostname);
  if (isInternalHostname(hostname)) {
    throw new Error("Redirect to internal host is not allowed.");
  }
}

function isAllowedRedirectHost(initialUrl: URL, nextUrl: URL): boolean {
  return getRedirectHostGroup(initialUrl.hostname) === getRedirectHostGroup(nextUrl.hostname);
}

function getRedirectHostGroup(hostname: string): string {
  return normalizeHostname(hostname).replace(/^www\./, "");
}

function isInternalHostname(hostname: string): boolean {
  if (
    hostname === "localhost" ||
    hostname === "localhost.localdomain" ||
    hostname === "metadata.google.internal" ||
    hostname.endsWith(".localhost")
  ) {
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

export async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const contentLength = response.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new Error(`Response body exceeds ${maxBytes} bytes.`);
  }

  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    receivedBytes += value.byteLength;
    if (receivedBytes > maxBytes) {
      await reader.cancel();
      throw new Error(`Response body exceeds ${maxBytes} bytes.`);
    }

    chunks.push(value);
  }

  const body = new Uint8Array(receivedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder().decode(body);
}

function isAbortError(error: unknown): boolean {
  return (
    typeof DOMException !== "undefined" &&
    error instanceof DOMException &&
    error.name === "AbortError"
  ) || (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}
