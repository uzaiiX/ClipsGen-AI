"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const DASHBOARD_REDIRECT = "/my-clips?from_page=landing_page";

/**
 * Landing route only: logged-in users are sent to the dashboard (CapCut-style).
 * Guests see the marketing page once auth has finished hydrating.
 */
export function LandingLoggedInGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (user) {
      router.replace(DASHBOARD_REDIRECT);
    }
  }, [loading, user, router]);

  if (loading || user) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="size-8 animate-spin text-[#44E1F2]" aria-label="Loading" />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
