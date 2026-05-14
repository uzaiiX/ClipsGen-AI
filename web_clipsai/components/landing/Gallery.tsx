"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { useAuth } from "@/context/AuthContext";

// Fan pattern: outer cards tallest, center shortest — all bottom-aligned
const clips = [
  {
    id: 1,
    src: "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=500&auto=format&fit=crop&q=80",
    views: "873K",
    h: 440,
    w: 260,
  },
  {
    id: 2,
    src: "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=500&auto=format&fit=crop&q=80",
    views: "934K",
    h: 340,
    w: 220,
  },
  {
    id: 3,
    src: "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=500&auto=format&fit=crop&q=80",
    views: "293K",
    h: 285,
    w: 210,
  },
  {
    id: 4,
    src: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500&auto=format&fit=crop&q=80",
    views: "129K",
    h: 340,
    w: 220,
  },
  {
    id: 5,
    src: "https://images.unsplash.com/photo-1488716820095-cbe80883c496?w=500&auto=format&fit=crop&q=80",
    views: "243K",
    h: 440,
    w: 260,
  },
];

export function Gallery() {
  const { user, openModal } = useAuth();

  function handleCTA() {
    if (user) window.location.href = "/my-clips";
    else openModal();
  }

  return (
    <section id="gallery" className=" py-20 overflow-hidden">
      <div className="mx-auto container px-5">

        {/* ── Header ─────────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.5 }}
          className="text-center -mb-12"
        >
          <h2 className="text-[30px] sm:text-[36px] lg:text-[42px] font-bold text-[#111A20] leading-tight">
          Clips for Every Platform
          </h2>
          <p className="mt-3 text-[15px] text-gray-500 max-w-md mx-auto leading-relaxed">
          From AI-generated clip detection to smart cropping, find the
          perfect short for every social platform.
          </p>
          <div className="mt-7">
            <button
              onClick={handleCTA}
              className="h-11 px-8 rounded-2xl text-[14px] font-semibold text-white bg-[#111A20] hover:bg-[#1e2d38] transition-colors shadow-sm"
            >
              Try online
            </button>
          </div>
        </motion.div>

        {/* ── Fan cards — all bottom-aligned, outer tallest ───────────── */}
        <div className="flex items-end justify-center gap-3">
          {clips.map((clip, i) => (
            <motion.div
              key={clip.id}
              initial={{ opacity: 0, y: 50 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              style={{ height: clip.h, width: clip.w }}
              className="relative shrink-0 rounded-2xl overflow-hidden group cursor-pointer"
            >
              <Image
                src={clip.src}
                alt={`Template ${clip.id}`}
                fill
                className="object-cover object-top group-hover:scale-105 transition-transform duration-500"
                sizes="220px"
              />
              {/* Gradient overlay — always faint at bottom, stronger on hover */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-70 group-hover:opacity-90 transition-opacity duration-300" />

              {/* View count badge */}
              <div className="absolute bottom-3 left-3 flex items-center gap-1">
                <svg width="11" height="11" viewBox="0 0 14 14" fill="none" className="opacity-90">
                  <path d="M2 2L12 12M12 2L2 12" stroke="white" strokeWidth="2.2" strokeLinecap="round"/>
                </svg>
                <span className="text-[12px] font-semibold text-white drop-shadow-sm">
                  {clip.views}
                </span>
              </div>
            </motion.div>
          ))}
        </div>

      </div>
    </section>
  );
}
