"use client";

import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { DashboardNavbar } from "@/components/dashboard/DashboardNavbar";
import { cn } from "@/lib/utils";

export default function MyClipsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const isEditor = pathname.includes("/my-clips/editor/");

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* ── Left sidebar (sticky) ─────────────────────────────────────────── */}
      {!isEditor && <Sidebar />}

      {/* ── Right: top navbar + scrollable content ───────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {!isEditor && <DashboardNavbar />}
        <main className={cn(
          "flex-1",
          isEditor ? "overflow-hidden" : "overflow-y-auto"
        )}>
          {children}
        </main>
      </div>
    </div>
  );
}
