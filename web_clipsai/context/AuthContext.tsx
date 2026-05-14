"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { api } from "@/lib/api";
import {
  saveToken,
  getToken,
  clearToken,
  saveUserCache,
  getUserCache,
} from "@/lib/token";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
  avatar_url?: string | null;
  google_id?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  /** True only while the initial token-verification call is in-flight. */
  loading: boolean;
  isModalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  register: (name: string, email: string, password: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

// ── Context ───────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Start with null — keeps SSR/client initial render identical (no hydration mismatch).
  // Cache is applied inside useEffect (client-only).
  const [user, setUser]         = useState<AuthUser | null>(null);
  const [loading, setLoading]   = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // ── Initial auth check ───────────────────────────────────────────────────
  useEffect(() => {
    const token = getToken();

    if (!token) {
      setLoading(false);
      return;
    }

    // Optimistically show cached user so the UI renders immediately
    const cached = getUserCache<AuthUser>();
    if (cached) setUser(cached);

    // Verify token with server in the background
    api
      .get<AuthUser>("/auth/me")
      .then((u) => {
        setUser(u);
        saveUserCache(u);
      })
      .catch(() => {
        // Token is invalid or expired — wipe everything
        clearToken();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // ── Persist helper ───────────────────────────────────────────────────────
  const _persist = useCallback((token: string, u: AuthUser) => {
    saveToken(token);   // writes cookie + localStorage
    saveUserCache(u);
    setUser(u);
  }, []);

  // ── Auth actions ─────────────────────────────────────────────────────────
  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await api.post<{ access_token: string; user: AuthUser }>(
        "/auth/register",
        { name, email, password }
      );
      _persist(res.access_token, res.user);
    },
    [_persist]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<{ access_token: string; user: AuthUser }>(
        "/auth/login",
        { email, password }
      );
      _persist(res.access_token, res.user);
    },
    [_persist]
  );

  const logout = useCallback(() => {
    clearToken();   // removes cookie + localStorage
    setUser(null);
    // Hard redirect to home so Middleware sees the deleted cookie immediately
    window.location.href = "/";
  }, []);

  const openModal  = useCallback(() => setIsModalOpen(true),  []);
  const closeModal = useCallback(() => setIsModalOpen(false), []);

  return (
    <AuthContext.Provider
      value={{ user, loading, isModalOpen, openModal, closeModal, register, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ── Called by the Google OAuth callback page ──────────────────────────────────

/**
 * Saves the token received in the OAuth redirect URL.
 * After calling this, redirect with window.location so the full page
 * reloads and the Middleware picks up the newly-set cookie.
 */
export function saveTokenFromCallback(token: string): void {
  saveToken(token);
}
