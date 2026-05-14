"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { Scissors, ChevronDown, Menu, X, LogOut, LayoutDashboard, Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import Image from "next/image";
import Logo from "../ui/Logo";

const navItems = [
  { label: "Features", href: "#features" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Templates", href: "#gallery" },
  { label: "Discover", href: "#" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user, loading, openModal, logout } = useAuth();
  const searchParams = useSearchParams();

  // Middleware sets ?auth=required when an unauthenticated user hits a protected route
  useEffect(() => {
    if (searchParams.get("auth") === "required") {
      openModal();
    }
  }, [searchParams, openModal]);

  // Transparent at top → white on scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed top-0 inset-x-0 z-110 transition-all duration-300",
        scrolled
          ? "bg-white"
          : "bg-transparent"
      )}
    >
      <nav className="mx-auto container px-5 h-[64px] flex items-center justify-between gap-6">
       
       <div className="flex items-center gap-6">
       {/* Logo */}
        <Logo href="/" />

        {/* Desktop nav */}
        <ul className="hidden md:flex items-center gap-1 flex-1 justify-center">
          {navItems.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className="flex items-center gap-1 px-4 py-2 text-sm font-medium text-gray-700 hover:text-[#111A20] rounded-md hover:bg-gray-50 transition-colors"
              >
                {item.label}
                <ChevronDown className="size-3.5 text-gray-400" />
              </Link>
            </li>
          ))}
        </ul>
        </div>

        {/* Desktop right CTAs */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          {user ? (
            /* ── Logged-in: avatar + dropdown ──────────────────────────── */
            <div className="relative">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full border border-gray-200 hover:bg-gray-50 transition-colors"
              >
                {user.avatar_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={user.avatar_url}
                    alt={user.name || "avatar"}
                    className="size-7 rounded-full object-cover"
                  />
                ) : (
                  <span className="size-7 rounded-full bg-[#111A20] flex items-center justify-center text-[12px] font-bold text-white">
                    {(user.name || user.email)[0].toUpperCase()}
                  </span>
                )}
                <span className="text-[14px] font-medium text-[#111A20] max-w-[100px] truncate">
                  {user.name || user.email}
                </span>
                <ChevronDown className="size-3.5 text-gray-400" />
              </button>

              {/* Dropdown */}
              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-48 rounded-xl border border-gray-100 bg-white shadow-lg py-1 z-50">
                  <Link
                    href="/my-clips"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2.5 text-[14px] text-gray-700 hover:bg-gray-50"
                  >
                    <LayoutDashboard className="size-4 text-gray-500" />
                    My Clips
                  </Link>
                  <hr className="my-1 border-gray-100" />
                  <button
                    onClick={() => { logout(); setUserMenuOpen(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[14px] text-red-500 hover:bg-red-50"
                  >
                    <LogOut className="size-4" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : loading ? (
            /* ── Verifying token — tiny spinner, no layout shift ────────── */
            <div className="size-7 flex items-center justify-center">
              <Loader2 className="size-4 text-gray-300 animate-spin" />
            </div>
          ) : (
            /* ── Guest ──────────────────────────────────────────────────── */
            <>
            <button
                onClick={openModal}
                className="h-9 px-5 font-semibold text-primary-foreground"
              >
                Login
              </button>

              <button
                onClick={openModal}
                className="h-9 px-5 rounded-lg font-semibold text-white bg-[#111A20] hover:bg-[#1e2d38] transition-colors"
              >
                Sign up
              </button>
            </>
          )}
        </div>

        {/* Mobile toggle */}
        <button
          className="md:hidden p-2 rounded-lg text-gray-600"
          onClick={() => setOpen(!open)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </nav>

      {/* Mobile menu — always white background so it reads clearly */}
      <div
        className={cn(
          "md:hidden border-t border-gray-100 bg-white overflow-hidden transition-all duration-200",
          open ? "max-h-96 py-3" : "max-h-0"
        )}
      >
        <div className="px-4 flex flex-col gap-1">
          {navItems.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setOpen(false)}
              className="px-4 py-3 text-[14px] font-medium text-gray-700 rounded-lg hover:bg-gray-50"
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-3 mt-2 border-t border-gray-100 flex flex-col gap-2">
            {user ? (
              <>
                <Link href="/my-clips" onClick={() => setOpen(false)}>
                  <button className="w-full h-10 rounded-lg text-[14px] font-semibold text-[#111A20] border border-gray-200">
                    Dashboard
                  </button>
                </Link>
                <button
                  onClick={() => { logout(); setOpen(false); }}
                  className="w-full h-10 rounded-lg text-[14px] font-semibold text-red-500 border border-red-100"
                >
                  Sign out
                </button>
              </>
            ) : !loading ? (
              <button
                onClick={() => { openModal(); setOpen(false); }}
                className="w-full h-10 rounded-lg text-[14px] font-semibold text-white bg-[#111A20]"
              >
                Try online
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
