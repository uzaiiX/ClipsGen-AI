"use client";

import Image from "next/image";
import { motion } from "motion/react";

const steps = [
  {
    number: "1",
    image: "/assets/asset02.png",
    title: "Paste a video link or upload your file",
    desc: "Paste a link from YouTube, TikTok, Twitch, Vimeo, Facebook, Dailymotion (and more), or upload a video from your device or Google Drive.",
  },
  {
    number: "2",
    image: "/assets/asset03.png",
    title: "AI creates 10+ viral clips in 30 seconds",
    desc: "Our AI finds the best moments automatically — the funny jokes, surprising reveals, emotional reactions. Turns your long video into multiple short clips that people actually watch.",
  },
  {
    number: "3",
    image: "/assets/asset01.png",
    title: "Share the clips everywhere",
    desc: "Get your clips ready for TikTok, Instagram Reels, YouTube Shorts. All perfectly sized, with captions included. Just share and post — no editing needed.",
  },
];

const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.18 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 40 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55 } },
};

export function HowToUse() {
  return (
    <section className="py-20 px-5">
      {/* ── Section title ─────────────────────────────────────────────────────── */}
      <motion.h2
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="text-center text-[22px] sm:text-[26px] lg:text-[30px] font-bold mb-14 max-w-2xl mx-auto leading-snug"
      >
        How to Use Our Long to Short Video Converter in 3 Steps
      </motion.h2>

      {/* ── Steps grid ────────────────────────────────────────────────────────── */}
      <motion.div
        variants={containerVariants}
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.2 }}
        className="mx-auto max-w-6xl grid grid-cols-1 sm:grid-cols-3 gap-10"
      >
        {steps.map((step) => (
          <motion.div
            key={step.number}
            variants={cardVariants}
            className="flex flex-col items-start"
          >
            {/* Image card */}
            <div className="w-full rounded-2xl overflow-hidden mb-6">
              <Image
                src={step.image}
                alt={step.title}
                width={480}
                height={300}
                className="w-full h-auto object-cover"
                priority={step.number === "1"}
              />
            </div>

            {/* Step badge */}
            <span className="mb-3 size-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-[13px] font-bold shrink-0">
              {step.number}
            </span>

            {/* Title */}
            <h3 className=" font-bold text-[16px] sm:text-[17px] leading-snug mb-2">
              {step.title}
            </h3>

            {/* Description */}
            <p className="text-muted-foreground text-[14px] leading-relaxed">
              {step.desc}
            </p>
          </motion.div>
        ))}
      </motion.div>
    </section>
  );
}
