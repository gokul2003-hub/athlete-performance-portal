/**
 * Route protection.
 * - Unauthenticated access to the browsing area redirects to /login (with ?next=).
 * - Authenticated users are bounced off /login and /register — except when the
 *   login page was opened with ?expired=1 (session revoked server-side), which
 *   would otherwise ping-pong against app/(portal)/layout.tsx's redirect.
 * - Public: /, /login, /register, /api/auth/*, static assets.
 */
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/constants";
import { verifySessionToken } from "@/lib/session-token";

const PUBLIC_EXACT = new Set(["/", "/login", "/register"]);
const PUBLIC_PREFIXES = ["/api/auth", "/videos"];

function isPublic(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session && !isPublic(pathname)) {
    const loginUrl = new URL("/login", request.url);
    const next = `${pathname}${search}`;
    if (next && next !== "/") loginUrl.searchParams.set("next", next);
    return NextResponse.redirect(loginUrl);
  }

  if (session && (pathname === "/login" || pathname === "/register")) {
    // ?expired=1 is only ever set by our own revoked-session redirect; letting
    // it through avoids an infinite bounce between /login and the portal.
    if (pathname === "/login" && request.nextUrl.searchParams.has("expired")) {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/districts", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Skip Next internals, API and *real* asset suffixes only. (The old
  // "any path containing a dot" exclusion silently skipped auth for dotted
  // routes — BUG-011.)
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|css|js|map|txt|mp4|webp|woff2?|ttf)$).*)",
  ],
};
