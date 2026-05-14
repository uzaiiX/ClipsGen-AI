import { Sidebar } from "@/components/dashboard/Sidebar";
import { DashboardNavbar } from "@/components/dashboard/DashboardNavbar";

export default function MyClipsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* ── Left sidebar (sticky) ─────────────────────────────────────────── */}
      <Sidebar />

      {/* ── Right: top navbar + scrollable content ───────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
      <DashboardNavbar />
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
