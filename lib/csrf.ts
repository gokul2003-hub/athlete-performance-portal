/**
 * CSRF protection for mutation route handlers.
 * Defence in depth: SameSite=Lax session cookie + Origin/Referer host check.
 */
import { ApiError, ERROR_CODES } from "./errors";

export function assertSameOrigin(request: Request): void {
  const expectedHost = new URL(request.url).host;
  const origin = request.headers.get("origin");
  if (origin) {
    let host: string;
    try {
      host = new URL(origin).host;
    } catch {
      throw new ApiError(403, ERROR_CODES.FORBIDDEN, "Invalid request origin");
    }
    if (host !== expectedHost) {
      throw new ApiError(403, ERROR_CODES.FORBIDDEN, "Cross-origin request blocked");
    }
    return;
  }
  // No Origin header (non-browser client or same-origin navigational POST).
  const referer = request.headers.get("referer");
  if (referer) {
    let host: string;
    try {
      host = new URL(referer).host;
    } catch {
      throw new ApiError(403, ERROR_CODES.FORBIDDEN, "Invalid request origin");
    }
    if (host !== expectedHost) {
      throw new ApiError(403, ERROR_CODES.FORBIDDEN, "Cross-origin request blocked");
    }
  }
  // Missing Origin AND Referer: allow (curl/scripts). Browsers send Origin on
  // cross-site POSTs, so cross-site attacks are still blocked.
}

/**
 * Client IP for per-IP rate limits.
 *
 * Forwarded headers are client-controllable unless a proxy you control sets
 * them, so they are only honoured when TRUST_PROXY=1 is set explicitly
 * (BUG-003). In that mode the LAST X-Forwarded-For hop is used — that is the
 * entry appended by our own proxy; earlier hops are attacker-supplied.
 * Without a trusted proxy every request shares one "unknown" bucket
 * (fail-closed: limits still apply, just globally).
 */
export function clientIp(request: Request): string {
  if (process.env.TRUST_PROXY !== "1") return "unknown";
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const hops = fwd
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean);
    const last = hops[hops.length - 1];
    if (last) return last;
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}
