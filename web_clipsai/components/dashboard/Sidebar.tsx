"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import {
  Scissors,
  Home,
  Film,
  Mic,
  LayoutGrid,
  Clock,
  Share2,
  Layers,
  ChevronDown,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import Logo from "../ui/Logo";

const navSections = [
  {
    items: [{ icon: Home, label: "Home", href: "/my-clips" }],
  },
  {
    title: "Create with AI",
    items: [
      { icon: Scissors, label: "Long to Shorts", href: "/my-clips/generate" },
      { icon: Film, label: "Video Studio", href: "/my-clips/studio" },
      { icon: Mic, label: "Voice Studio", href: "/my-clips/voice" },
      { icon: LayoutGrid, label: "All tools", href: "/my-clips/tools" },
    ],
  },
  {
    title: "Templates & projects",
    items: [
      { icon: Layers, label: "Templates", href: "/my-clips/templates" },
      {
        icon: Clock,
        label: "Recent projects",
        href: "/my-clips/recent-projects",
      },
      { icon: Share2, label: "Share and schedule", href: "/my-clips/share" },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <motion.aside
      initial={{ x: -220, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="w-[250px] shrink-0 h-screen bg-background flex flex-col overflow-hidden sticky top-0"
    >
      {/* ── Logo ──────────────────────────────────────────────────────────── */}
      <div className="px-4 py-4 flex items-center gap-2">
        <Logo href="/my-clips" />
      </div>

      {/* ── Create new button ─────────────────────────────────────────────── */}
      {/* <div className="px-3 pt-3 pb-1">
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="w-full flex items-center justify-center gap-2 h-9 rounded-lg bg-[#05F2F2] text-[13px] font-semibold text-[#111A20] hover:bg-[#00dada] transition-colors"
        >
          <span className="text-[16px] leading-none">+</span>
          Create new
        </motion.button>
      </div> */}

      {/* ── Nav sections ─────────────────────────────────────────────────── */}
      <nav className="flex-1 overflow-y-auto px-2 py-2 flex flex-col gap-4">
        {navSections.map((section, si) => (
          <motion.div
            key={si}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 * si + 0.1, duration: 0.25 }}
          >
            {section.title && (
              <p className="px-2 mb-1 text-[12px] font-bold text-gray-400 tracking-wider">
                {section.title}
              </p>
            )}
            <ul className="flex flex-col gap-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/my-clips" && pathname.startsWith(item.href));

                return (
                  <li key={item.href}>
                    <Link href={item.href}>
                      <motion.div
                        whileHover={{ x: 2 }}
                        transition={{ duration: 0.15 }}
                        className={cn(
                          "flex items-center gap-2.5 px-3 py-2 rounded-lg text-[14px] font-medium transition-colors cursor-pointer",
                          active
                            ? "bg-[#05F2F2]/15 text-[#111A20]"
                            : "text-gray-600 hover:bg-gray-50 hover:text-[#111A20]",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4 shrink-0",
                            active ? "text-[#111A20]" : "text-gray-400",
                          )}
                        />
                        {item.label}
                      </motion.div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        ))}
      </nav>

      {/* ── Spaces / User section ─────────────────────────────────────────── */}
      <div className="border-t border-gray-100 px-3 py-3">
        <p className="px-2 mb-2 text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
          Spaces
        </p>
        <div className="flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer">
          {user?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.avatar_url}
              alt="avatar"
              className="size-6 rounded-full object-cover shrink-0"
            />
          ) : (
            <span className="size-6 rounded-full bg-[#111A20] flex items-center justify-center text-[10px] font-bold text-white shrink-0">
              {(user?.name || user?.email || "U")[0].toUpperCase()}
            </span>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-[12px] font-semibold text-[#111A20] truncate">
              {user?.name || user?.email?.split("@")[0] || "My Space"}
            </p>
            <p className="text-[10px] text-gray-400">Default space</p>
          </div>
        </div>
        <button className="mt-1 w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors">
          <UserPlus className="size-3.5" />
          Invite members
        </button>
      </div>
    </motion.aside>
  );
}
