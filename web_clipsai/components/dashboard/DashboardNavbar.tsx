"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import {
  Bell,
  HelpCircle,
  LogOut,
  User,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  useNotificationsOptional,
  type JobNotification,
} from "@/context/NotificationsContext";

export function DashboardNavbar() {
  const { user, logout } = useAuth();
  const notifications = useNotificationsOptional();

  const [menuOpen, setMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  /** Items shown in the dropdown after opening the bell (snapshot before ack). */
  const [panelItems, setPanelItems] = useState<JobNotification[]>([]);

  const bellWrapRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifications?.unreadCount ?? 0;

  /** Close bell when clicking outside; opening the bell clears unread + “New” badges. */
  useEffect(() => {
    if (!bellOpen) return;

    function onPointerDown(e: MouseEvent) {
      const el = bellWrapRef.current;
      if (!el?.contains(e.target as Node)) {
        setBellOpen(false);
        setPanelItems([]);
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [bellOpen]);

  const toggleBell = () => {
    const next = !bellOpen;
    if (next) {
      setMenuOpen(false);
      const snapshot = notifications?.acknowledgeUnreadForPanel() ?? [];
      setPanelItems(snapshot);
    } else {
      setPanelItems([]);
    }
    setBellOpen(next);
  };

  return (
    <header className="h-[64px] w-full bg-background flex items-center justify-between px-6 md:px-10 gap-2 shrink-0">
      <div className="flex flex-col items-start">
        <p className=" text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            Powered by {process.env.NEXT_PUBLIC_APP_NAME}
        </p>
        <h1 className=" text-[24px] font-extrabold text-[#111A20]">
          AI Clip Generator
        </h1>
      </div>

      <div className="flex items-center justify-end gap-2">
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          className="h-8 px-4 rounded-lg text-[14px] font-bold text-black bg-linear-to-r from-[#05F2F2] to-[#44E1F2] hover:from-[#00dada] hover:to-[#00dada] transition-all shadow-sm"
        >
          Upgrade
        </motion.button>

        <motion.button
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
          className="size-10 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-[#111A20] transition-colors"
        >
          <HelpCircle className="size-5" />
        </motion.button>

        {/* Notifications */}
        <div className="relative ml-0" ref={bellWrapRef}>
          <motion.button
            type="button"
            aria-expanded={bellOpen}
            aria-haspopup="true"
            aria-label={unreadCount ? `Notifications (${unreadCount})` : "Notifications"}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            onClick={toggleBell}
            className="relative size-10 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-[#111A20] transition-colors"
          >
            <Bell className="size-5" />
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-[5px] text-[10px] font-bold tabular-nums text-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </motion.button>

          <AnimatePresence>
            {bellOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 top-full z-50 mt-2 w-[min(100vw-3rem,340px)] rounded-xl border border-gray-100 bg-white py-2 shadow-lg"
              >
                <p className="border-b border-gray-100 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Notifications
                </p>
                {panelItems.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[13px] text-gray-400">
                    No new notifications
                  </div>
                ) : (
                  <ul className="max-h-[min(70vh,380px)] divide-y divide-gray-50 overflow-y-auto">
                    {panelItems.map((item) => (
                      <li key={item.jobId} className="px-4 py-3">
                        <div className="flex gap-2.5">
                          {item.kind === "completed" ? (
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-500" />
                          ) : (
                            <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-500" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-[#111A20] leading-snug">
                              {item.kind === "completed"
                                ? "Your video processing is complete"
                                : "Video processing failed"}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[12px] text-gray-500">
                              {item.filename
                                ? `"${item.filename}" — see your clips in Recent projects.`
                                : "See your clips in Recent projects."}
                            </p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="border-t border-gray-50 px-4 py-2.5">
                  <Link
                    href="/my-clips/recent-projects"
                    onClick={() => {
                      setBellOpen(false);
                      setPanelItems([]);
                    }}
                    className="text-[13px] font-semibold text-[#0ea5a5] hover:underline"
                  >
                    Go to Recent projects →
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="relative ml-1">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              setMenuOpen(!menuOpen);
              setBellOpen(false);
              setPanelItems([]);
            }}
            className="flex items-center gap-1.5"
          >
            {user?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatar_url}
                alt="avatar"
                className="size-8 rounded-full object-cover ring-2 ring-[#44E1F2]/40"
              />
            ) : (
              <span className="size-8 rounded-full bg-[#111A20] flex items-center justify-center text-[12px] font-bold text-white ring-2 ring-[#44E1F2]/40">
                {(user?.name || user?.email || "U")[0].toUpperCase()}
              </span>
            )}
            <ChevronDown className="size-3.5 text-gray-400" />
          </motion.button>

          <AnimatePresence>
            {menuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 top-full mt-2 w-52 rounded-xl border border-gray-100 bg-white shadow-lg py-1 z-50"
              >
                <div className="px-4 py-3 border-b border-gray-100">
                  <p className="text-[13px] font-semibold text-[#111A20] truncate">
                    {user?.name || "User"}
                  </p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {user?.email}
                  </p>
                </div>
                <Link
                  href="/my-clips"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-gray-700 hover:bg-gray-50"
                >
                  <User className="size-4 text-gray-400" />
                  My Clips
                </Link>
                <hr className="my-1 border-gray-100" />
                <button
                  onClick={() => {
                    logout();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-red-500 hover:bg-red-50"
                >
                  <LogOut className="size-4" />
                  Sign out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
