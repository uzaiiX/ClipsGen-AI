"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Scissors } from "lucide-react";
import { saveTokenFromCallback } from "@/context/AuthContext";

function CallbackHandler() {
  const params = useSearchParams();

  useEffect(() => {
    const token = params.get("token");
    const error = params.get("auth_error");

    if (error) {
      window.location.replace("/?auth_error=1");
      return;
    }

    if (token) {
      saveTokenFromCallback(token);
      // Hard redirect so the cookie is written before Middleware checks it
      window.location.replace("/my-clips");
      return;
    }

    window.location.replace("/");
  }, [params]);

  return null;
}

export default function AuthCallbackPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white gap-4">
      <div className="flex items-center gap-2">
        <Scissors className="size-6 text-[#44E1F2]" strokeWidth={2.5} />
        <span className="text-[18px] font-bold text-[#111A20]">
          Clips<span className="text-[#44E1F2]">AI</span>
        </span>
      </div>
      <div className="flex items-center gap-3 text-gray-500">
        <span className="size-4 rounded-full border-2 border-[#44E1F2] border-t-transparent animate-spin" />
        <span className="text-[14px]">Signing you in…</span>
      </div>

      {/* useSearchParams must be inside Suspense */}
      <Suspense>
        <CallbackHandler />
      </Suspense>
    </div>
  );
}
