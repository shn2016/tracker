import { timingSafeEqual } from "node:crypto";

export type ApiAuthorizationResult =
  | {
      ok: true;
    }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
    };

export function authorizeApiMutationRequest(
  request: Pick<Request, "headers">,
  configuredToken = process.env.TRACKER_API_TOKEN,
): ApiAuthorizationResult {
  const token = configuredToken?.trim();

  // Local development remains open unless TRACKER_API_TOKEN is explicitly configured.
  if (!token) {
    return { ok: true };
  }

  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      error: "Missing API token.",
    };
  }

  const providedToken = header.slice("Bearer ".length).trim();
  if (!safeTokenEquals(providedToken, token)) {
    return {
      ok: false,
      status: 403,
      error: "Invalid API token.",
    };
  }

  return { ok: true };
}

function safeTokenEquals(providedToken: string, configuredToken: string): boolean {
  const provided = Buffer.from(providedToken);
  const configured = Buffer.from(configuredToken);

  if (provided.length !== configured.length) {
    return false;
  }

  return timingSafeEqual(provided, configured);
}
