"use client";

import { useState, useEffect, useRef } from "react";
import { X, Mail, Eye, EyeOff, Scissors } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/lib/api";
import { cn } from "@/lib/utils";

type Mode = "buttons" | "login" | "register";

export function AuthModal() {
  const { isModalOpen, closeModal, login, register } = useAuth();

  const [mode, setMode] = useState<Mode>("buttons");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const overlayRef = useRef<HTMLDivElement>(null);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (!isModalOpen) {
      setTimeout(() => {
        setMode("buttons");
        setName("");
        setEmail("");
        setPassword("");
        setError(null);
      }, 300);
    }
  }, [isModalOpen]);

  // Close on Escape key
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [closeModal]);

  if (!isModalOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "register") {
        await register(name, email, password);
      } else {
        await login(email, password);
      }
      // Hard redirect: ensures the cookie is visible to Middleware before the
      // dashboard page loads and no React state race can bounce the user back.
      window.location.href = "/my-clips";
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    /* ── Backdrop ──────────────────────────────────────────────────────────── */
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === overlayRef.current) closeModal();
      }}
    >
      {/* ── Modal card ────────────────────────────────────────────────────── */}
      <div className="relative w-full max-w-[800px] max-h-[90vh] rounded-2xl overflow-hidden shadow-2xl flex">
        {/* ── Left panel — dark feature preview ───────────────────────────── */}
        <div className="hidden sm:flex w-[45%] shrink-0 flex-col justify-between bg-[#111A20] p-8 relative overflow-hidden">
          {/* Background blur blob */}
          <div className="absolute inset-0 overflow-hidden">
            <div className="absolute top-1/4 left-1/4 w-72 h-72 rounded-full bg-[#44E1F2]/10 blur-3xl" />
            <div className="absolute bottom-1/4 right-1/4 w-48 h-48 rounded-full bg-purple-500/10 blur-3xl" />
          </div>

          {/* Logo */}
          <div className="relative flex items-center gap-2">
            <Scissors className="size-5 text-[#44E1F2]" strokeWidth={2.5} />
            <span className="text-[17px] font-bold text-white tracking-tight">
              Clips<span className="text-[#44E1F2]">AI</span>
            </span>
          </div>

          {/* Feature preview card */}
          <div className="relative flex-1 flex items-center justify-center py-8">
            <div className="w-full rounded-xl overflow-hidden bg-white/5 border border-white/10 p-4">
              {/* Fake pipeline status */}
              <div className="flex items-center gap-2 mb-4">
                <div className="size-2 rounded-full bg-[#44E1F2] animate-pulse" />
                <span className="text-[12px] text-white/60">Processing pipeline</span>
              </div>
              <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden mb-4">
                <div className="h-full w-[72%] bg-[#44E1F2] rounded-full" />
              </div>
              {/* Fake clips */}
              {["How AI changes everything", "The viral moment at 4:32", "Key insight explained"].map((t, i) => (
                <div key={i} className="flex items-center gap-3 py-2.5 border-b border-white/5 last:border-0">
                  <div className="size-8 rounded-lg bg-[#44E1F2]/20 flex items-center justify-center shrink-0">
                    <span className="text-[10px] font-bold text-[#44E1F2]">{i + 1}</span>
                  </div>
                  <div>
                    <p className="text-[12px] text-white/80 font-medium leading-none mb-1">{t}</p>
                    <p className="text-[11px] text-white/40">
                      {[":45s", "1:12s", ":38s"][i]}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tagline */}
          <div className="relative">
            <p className="text-[18px] font-bold text-white leading-snug">
              Turn long videos into viral short clips.
            </p>
            {/* Slide indicators */}
            <div className="flex items-center gap-1.5 mt-4">
              <span className="h-1 w-6 rounded-full bg-[#44E1F2]" />
              <span className="h-1 w-2 rounded-full bg-white/20" />
              <span className="h-1 w-2 rounded-full bg-white/20" />
            </div>
          </div>
        </div>

        {/* ── Right panel — auth form ──────────────────────────────────────── */}
        <div className="flex-1 bg-white flex flex-col overflow-y-auto">
          {/* Close button */}
          <button
            onClick={closeModal}
            className="absolute top-4 right-4 z-10 size-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors"
          >
            <X className="size-4 text-gray-600" />
          </button>

          <div className="flex flex-col flex-1 p-8 sm:p-10 justify-center">
            <h2 className="text-[22px] font-bold text-[#111A20] mb-6 text-center">
              {mode === "buttons"
                ? "Welcome to ClipsAI"
                : mode === "login"
                ? "Sign in to ClipsAI"
                : "Create your account"}
            </h2>

            {/* ── Button mode ─────────────────────────────────────────────── */}
            {mode === "buttons" && (
              <div className="flex flex-col gap-3">
                {/* Google */}
                <a
                  href={`${API_URL}/auth/google`}
                  className="flex items-center justify-center gap-3 h-12 rounded-xl text-[15px] font-semibold text-white bg-[#111A20] hover:bg-[#1e2d38] transition-colors"
                >
                  {/* Google G SVG */}
                  <svg className="size-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Continue with Google
                </a>

                {/* Email */}
                <button
                  onClick={() => setMode("login")}
                  className="flex items-center justify-center gap-3 h-12 rounded-xl text-[15px] font-semibold text-[#111A20] bg-white border-2 border-gray-200 hover:border-gray-300 hover:bg-gray-50 transition-colors"
                >
                  <Mail className="size-5 text-gray-500" />
                  Continue with email
                </button>
              </div>
            )}

            {/* ── Email form (login / register) ────────────────────────────── */}
            {(mode === "login" || mode === "register") && (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                {mode === "register" && (
                  <div>
                    <label className="block text-[13px] font-medium text-gray-600 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      placeholder="Your name"
                      className="w-full h-11 px-4 rounded-xl border-2 border-gray-200 text-[14px] text-[#111A20] placeholder-gray-400 focus:outline-none focus:border-[#44E1F2] transition-colors"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[13px] font-medium text-gray-600 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="you@email.com"
                    className="w-full h-11 px-4 rounded-xl border-2 border-gray-200 text-[14px] text-[#111A20] placeholder-gray-400 focus:outline-none focus:border-[#44E1F2] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-gray-600 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      placeholder="••••••••"
                      className="w-full h-11 px-4 pr-11 rounded-xl border-2 border-gray-200 text-[14px] text-[#111A20] placeholder-gray-400 focus:outline-none focus:border-[#44E1F2] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="text-[13px] text-red-500 text-center bg-red-50 rounded-lg px-4 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className={cn(
                    "h-12 rounded-xl text-[15px] font-semibold text-[#111A20] bg-[#05F2F2] hover:bg-[#00dada] transition-colors mt-1",
                    submitting && "opacity-60 cursor-not-allowed"
                  )}
                >
                  {submitting
                    ? "Please wait…"
                    : mode === "login"
                    ? "Sign in"
                    : "Create account"}
                </button>

                {/* Toggle sign in / sign up */}
                <p className="text-center text-[13px] text-gray-500">
                  {mode === "login" ? (
                    <>
                      Don&apos;t have an account?{" "}
                      <button
                        type="button"
                        onClick={() => { setMode("register"); setError(null); }}
                        className="font-semibold text-[#111A20] underline underline-offset-2"
                      >
                        Sign up
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{" "}
                      <button
                        type="button"
                        onClick={() => { setMode("login"); setError(null); }}
                        className="font-semibold text-[#111A20] underline underline-offset-2"
                      >
                        Sign in
                      </button>
                    </>
                  )}
                </p>

                {/* Back */}
                <button
                  type="button"
                  onClick={() => { setMode("buttons"); setError(null); }}
                  className="text-[13px] text-gray-400 hover:text-gray-600 text-center"
                >
                  ← Other sign-in options
                </button>
              </form>
            )}

            {/* ── Terms ───────────────────────────────────────────────────── */}
            <p className="mt-6 text-[12px] text-gray-400 text-center leading-relaxed">
              By clicking Continue, you accept our{" "}
              <a href="#" className="underline hover:text-gray-600">
                Terms of Service
              </a>{" "}
              and{" "}
              <a href="#" className="underline hover:text-gray-600">
                Privacy Policy
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
