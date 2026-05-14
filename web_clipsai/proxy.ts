import { type NextRequest, NextResponse } from "next/server";

/**
 * Edge Middleware — runs before every matching request.
 *
 * Protected routes: /my-clips/** and /console/**
 *
 * The token is stored as a plain (non-httpOnly) cookie named "clipsai_token"
 * by lib/token.ts on the client after a successful login. Middleware reads it
 * here on every request to decide whether to allow access or redirect.
 *
 * Note: We only check for the presence of the cookie (not its validity).
 * Token validity is still verified by the backend on every API call.
 * If the token is expired, the /auth/me check in AuthContext will clear it
 * and the user will be redirected to home on the next navigation.
 */

const PROTECTED_PREFIXES = ["/my-clips", "/console"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some((prefix) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) return NextResponse.next();

  const token = request.cookies.get("clipsai_token")?.value;

  if (!token) {
    // Redirect to home with a hint so the landing page can open the auth modal
    const loginUrl = new URL("/", request.url);
    loginUrl.searchParams.set("auth", "required");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  /*
   * Match all /my-clips and /console routes.
   * Exclude Next.js internals and static files so they are never blocked.
   */
  matcher: [
    "/my-clips",
    "/my-clips/(.*)",
    "/console",
    "/console/(.*)",
  ],
};
