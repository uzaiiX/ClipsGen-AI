"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { Quote } from "lucide-react";

const testimonials = [
  {
    id: 1,
    quote:
      "The auto editing feature is like magic! I uploaded like 10 random clips from my trip and it put together a really nice summary video with music and everything. Saved me a ton of work!",
    name: "Sarah Johnson",
    avatar: "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=80&h=80&auto=format&fit=crop&q=80",
    // teal → blue-green gradient matching screenshot card 1
    gradient: "linear-gradient(135deg, #3dd6c8 0%, #1a9e7a 40%, #145c42 100%)",
    rotate: -5,
  },
  {
    id: 2,
    quote:
      "Had to write a review just for the templates. It's not just a bunch of cookie-cutter designs, either. I love that I can pick a classic, clean one or let the AI generate something totally unique for my project. Never starting from a blank screen again.",
    name: "Olivia Turner",
    avatar: "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=80&h=80&auto=format&fit=crop&q=80",
    // very dark navy/black matching screenshot card 2
    gradient: "linear-gradient(145deg, #0f1923 0%, #1a2d1e 60%, #0a1a10 100%)",
    rotate: -2,
  },
  {
    id: 3,
    quote:
      "It's super stable, never crashes mid-edit. The basic tools are all there and easy to find, trimming is easy, the controls actually make sense. Honestly just a solid tool that does the job perfectly.",
    name: "PixelPantry",
    avatar: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=80&h=80&auto=format&fit=crop&q=80",
    // sunset yellow-orange-red matching screenshot card 3
    gradient: "linear-gradient(160deg, #f7d86a 0%, #f4873a 50%, #e84040 100%)",
    rotate: 2,
  },
  {
    id: 4,
    quote:
      "Wasn't sure what to expect from the image generator, but it totally surprised me. Got a custom background for my vlog in no time, and it actually looked awesome.",
    name: "Jayden_M",
    avatar: "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=80&h=80&auto=format&fit=crop&q=80",
    // pink → purple matching screenshot card 4
    gradient: "linear-gradient(145deg, #f9a8d4 0%, #e879c8 45%, #a855f7 100%)",
    rotate: 5,
  },
];

const stats = [
  { value: "100M+", label: "Videos Processed" },
  { value: "100K+", label: "Creators" },
  { value: "4.7",   label: "App Store Rating" },
  { value: "20+",   label: "Languages" },
];

export function Testimonials() {
  return (
    <section className=" py-24 overflow-hidden">
      <div className="mx-auto container px-5">

        {/* ── Section header ────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.5 }}
          className="text-center mb-16"
        >
          <h2 className="text-[30px] sm:text-[38px] font-bold text-[#111A20]">
            Voice of Our Users
          </h2>
          <p className="mt-3 text-[15px] text-muted-foreground max-w-sm mx-auto">
            ClipsAI is loved worldwide by creators who ship viral content faster.
          </p>
        </motion.div>

        {/* ── Fanned overlapping cards ──────────────────────────────────── */}
        {/* 
          - Each card has an initial rotation
          - Cards overlap via negative left margin (except first)
          - On hover: rotate to 0, scale up, z-index:50
          - transform-origin: bottom center for natural fan pivot
        */}
        <div className="flex items-center justify-center">
          <div className="flex items-end justify-center">
            {testimonials.map((t, i) => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 60 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                whileHover={{ rotate: 0, scale: 1.06, zIndex: 50, y: -12 }}
                style={{
                  background: t.gradient,
                  rotate: t.rotate,
                  transformOrigin: "bottom center",
                  marginLeft: i === 0 ? 0 : "-2rem",
                  zIndex: i + 1,
                }}
                className="relative w-[240px] sm:w-[300px] min-h-[350px] rounded-3xl p-6 flex flex-col justify-between cursor-pointer shadow-xl"
              >
                {/* Large opening quote */}
                <div>
                  <span className="block text-5xl leading-none font-serif text-white/50 mb-3 select-none">
                    <Quote />
                  </span>
                  <p className="text-base leading-relaxed text-white/90">
                    {t.quote}
                  </p>
                </div>

                {/* Author row */}
                <div className="mt-6 flex items-center gap-3">
                  <div className="size-9 rounded-full overflow-hidden border-2 border-white/30 shrink-0">
                    <Image
                      src={t.avatar}
                      alt={t.name}
                      width={36}
                      height={36}
                      className="object-cover w-full h-full"
                    />
                  </div>
                  <span className="text-[13px] font-semibold text-white drop-shadow-sm">
                    {t.name}
                  </span>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* ── Stats row ─────────────────────────────────────────────────── */}
        {/* <div className="mt-20 grid grid-cols-2 sm:grid-cols-4 gap-6 text-center">
          {stats.map((s) => (
            <div key={s.label}>
              <p className="text-4xl font-extrabold text-[#111A20]">{s.value}</p>
              <p className="mt-1 text-[13px] text-gray-500">{s.label}</p>
            </div>
          ))}
        </div> */}
      </div>
    </section>
  );
}
