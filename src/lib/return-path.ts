const INTERNAL_ORIGIN = "http://tracker.local";

/**
 * Returns `value` as a same-origin path, or undefined if it could leave the app.
 *
 * Prefix checks alone are not enough: browsers treat `\` like `/`, so `/\evil.com/x`
 * passes a "starts with / but not //" test yet navigates to evil.com. Parsing with the
 * URL API and comparing origins catches every such form, and re-serializing the path
 * means no backslash ever reaches an href or a redirect.
 */
export function getSafeInternalPath(value: string | undefined): string | undefined {
  if (!value?.startsWith("/")) {
    return undefined;
  }

  let url: URL;
  try {
    url = new URL(value, INTERNAL_ORIGIN);
  } catch {
    return undefined;
  }

  if (url.origin !== INTERNAL_ORIGIN) {
    return undefined;
  }

  return `${url.pathname}${url.search}${url.hash}`;
}
