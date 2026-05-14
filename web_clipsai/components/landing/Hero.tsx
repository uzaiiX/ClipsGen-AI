"use client";
import { useState, useRef, useEffect } from "react";
import { Scissors } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAuth } from "@/context/AuthContext";




// ── Reusable pill CTA button ───────────────────────────────────────────────────

function PillCTA({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 bg-gradient-to-r from-primary to-primary/50 rounded-full px-2 py-2 cursor-pointer"
    >
      {/* Icon circle */}
      <span className="size-14 rounded-full bg-white flex items-center justify-center shrink-0">
        <Scissors className="size-[20px] text-[#111A20]" strokeWidth={2.8} />
      </span>
      {/* Label */}
      <span className="flex-1 text-base font-semibold text-[#111A20] text-left">
        Convert Videos to Viral Clips
      </span>
      {/* Inner dark pill button */}
      <span className="shrink-0 h-14 px-5 rounded-full bg-primary-foreground hover:bg-primary-foreground/90 transition-colors text-white text-base font-bold flex items-center">
        Try online for free
      </span>
    </button>
  );
}

export function Hero() {
  const { user, openModal } = useAuth();

  // Track when the in-hero pill button leaves the viewport
  const heroCTARef = useRef<HTMLDivElement>(null);
  const [showSticky, setShowSticky] = useState(false);

  useEffect(() => {
    const el = heroCTARef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => setShowSticky(!entry.isIntersecting),
      { threshold: 0 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  function handleCTA() {
    if (user) {
      window.location.href = "/my-clips";
    } else {
      openModal();
    }
  }

  return (
    <section className="relative flex flex-col items-center justify-center overflow-hidden bg-white pt-16">
      {/* ── Soft colour blobs (CapCut-style lavender gradient bg) ────────── */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden min-h-screen">
        {/* Top-right pink blob */}
        <div className="absolute -top-24 right-[-10%] w-[600px] h-[600px] rounded-full bg-pink-200/60 blur-[120px]" />
        {/* Center-right lavender blob */}
        <div className="absolute top-[10%] right-[5%] w-[500px] h-[500px] rounded-full bg-[#D8DEFE]/80 blur-[100px]" />
        {/* Left lavender blob */}
        <div className="absolute top-[20%] left-[-5%] w-[450px] h-[450px] rounded-full bg-[#D8DEFE]/60 blur-[100px]" />
        {/* Bottom lavender blob */}
        {/* <div className="absolute bottom-0 left-[20%] w-[600px] h-[400px] rounded-full bg-blue-100/50 blur-[100px]" /> */}
      </div>

      {/* ── Centered hero content ─────────────────────────────────────────── */}
      <div className="relative min-h-screen z-10 flex flex-col justify-center items-center text-center px-5 max-w-5xl mx-auto">
        <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold text-[#111A20] leading-[1.1] tracking-tight">
        Long to Short Video Converter -
          {" "}
          <span className="text-[#44E1F2]"> Free</span>{" "}
          AI <br/> Tool
        </h1>

        <p className="mt-6 text-[17px] text-gray-500 leading-relaxed max-w-5xl">
        Convert long videos into viral short clips with our <span className="font-bold text-primary">FREE</span> AI video to shorts converter. Transform YouTube videos and long content into ready-to-post Shorts for TikTok, Instagram, and YouTube in seconds.
        </p>

        {/* ── Pill CTA (hero, tracked for sticky visibility) ──────────── */}
        <div ref={heroCTARef} className="mt-8 w-full flex justify-center px-4">
          <PillCTA onClick={handleCTA} />
        </div>

        <p className="mt-3 text-[13px] text-gray-400">No credit card required · Free forever</p>
      </div>

      {/* ── Sticky floating pill — slides up from bottom when hero CTA is gone ── */}
      <AnimatePresence>
        {showSticky && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="fixed bottom-6 inset-x-0 z-[100] flex justify-center px-5 pointer-events-none"
          >
            <div className="pointer-events-auto">
              <PillCTA onClick={handleCTA} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
