/**
 * Unified token manager.
 *
 * Stores the JWT in BOTH:
 *   • localStorage  — read by the API client (fast, client-side)
 *   • a JS cookie   — read by Next.js Middleware (Edge runtime, no DOM)
 *
 * The cookie is NOT httpOnly so the client can set/delete it directly.
 * It is SameSite=Lax and Secure (in production) for basic CSRF protection.
 */

const TOKEN_KEY  = "clipsai_token";
const USER_KEY   = "clipsai_user";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

// ── Cookie helpers ────────────────────────────────────────────────────────────

function setCookie(value: string): void {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${TOKEN_KEY}=${value}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

function deleteCookie(): void {
  document.cookie = `${TOKEN_KEY}=; path=/; max-age=0; SameSite=Lax`;
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Save token (cookie + localStorage). Call after successful login/register. */
export function saveToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
  setCookie(token);
}

/** Read the token for API requests. */
export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

/** Remove token from all storage. Call on logout. */
export function clearToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  deleteCookie();
}

/** Save serialised user object to localStorage (for fast cache reads). */
export function saveUserCache<T>(user: T): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/** Read cached user object from localStorage. Returns null on any error. */
export function getUserCache<T>(): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
