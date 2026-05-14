"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { useAuth } from "@/context/AuthContext";

const features = [
  {
    image: "/assets/01.png",
    tag: "AI Powered",
    title: "Long to Short Video Converter: 10+ Viral Clips in 30 Seconds",
    desc: "Stop wasting hours editing. Our free long to short video converter transforms your content in just 30 seconds flat. Upload once, get 10+ viral shorts ready for TikTok, Instagram, YouTube. The fastest way to convert long video to short video.",
    cta: "Convert My Video Now",
    imageRight: true,
  },
  {
    image: "/assets/02.png",
    tag: "Smart Ranking",
    title: "YouTube Video to Shorts Converter with Smart Viral Ranking",
    desc: "Our YouTube video to shorts converter analyzes every clip and ranks them by viral potential — putting your most engaging content front and center. No more digging through hours of footage to find the gold. Your best moments are always ready to post first.",
    cta: "Rank My Clips",
    imageRight: false,
  },
  {
    image: "/assets/03.png",
    tag: "AI Prompts",
    title: "Find Moments with AI Prompts: You're the Director",
    desc: "Tell our video to shorts converter exactly what you want: \"find the funniest moments\", \"get all product mentions\", \"extract expert tips\". Our AI understands your prompts with precision, extracting exactly the moments you need.",
    cta: "Try Custom Prompts",
    imageRight: true,
  },
  {
    image: "/assets/04.png",
    tag: "Multi-Layout",
    title: "Multi-Layout Intelligence: Perfect Format for Every Scene",
    desc: "Automatically choose the best layout for your content. Split-screen doubles the view for two-person conversations, Picture-in-Picture keeps your gameplay full-screen while showing your reactions, 3-screen layout displays host and two guests simultaneously, and 4-screen layout fits all podcast members. AI detects your content type and applies the perfect layout automatically.",
    cta: "Try Smart Reframe",
    imageRight: false,
  },
  {
    image: "/assets/05.png",
    tag: "Auto Captions",
    title: "Auto Subtitle & Animated Caption: Watch Time Booster",
    desc: "98% accurate auto-generated subtitles synchronized perfectly with your speech. Add eye-catching animated captions that highlight key words and emotions. Transform any clip into a professional, scroll-stopping video that keeps viewers engaged — zero design skills required.",
    cta: "Style My Clips",
    imageRight: true,
  },
  {
    image: "/assets/06.png",
    tag: "Publishing",
    title: "Bulk Edit & Autopilot Publishing",
    desc: "Select multiple clips in your Library and transform them instantly with Bulk Edit — resize & reframe with Auto Reframe, apply templates, or update subtitle fonts, colors, animations, and styles across all selected videos at once. Then connect your YouTube, Instagram, TikTok accounts to publish directly or schedule posts weeks ahead using our built-in Calendar. Turn one long podcast or livestream into a fully planned social media campaign on autopilot.",
    cta: "Start Publishing",
    imageRight: false,
  },
];

// ── Fade-in variants ──────────────────────────────────────────────────────────

const fadeUp = {
  hidden: { opacity: 0, y: 36 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55 } },
};

const fadeLeft = {
  hidden: { opacity: 0, x: -36 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.55 } },
};

const fadeRight = {
  hidden: { opacity: 0, x: 36 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.55 } },
};

export function FeaturesShowcase() {
  const { user, openModal } = useAuth();

  function handleCTA() {
    if (user) {
      window.location.href = "/my-clips";
    } else {
      openModal();
    }
  }

  return (
    <section id="features" className="py-6">
      {features.map((f, i) => {
        const textBlock = (
          <motion.div
            variants={f.imageRight ? fadeLeft : fadeRight}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.25 }}
            className="flex flex-col justify-center gap-5"
          >
            {/* Tag pill */}
            <span className="inline-flex w-fit items-center px-3 py-1 rounded-full bg-[#D8DEFE] text-[#111A20] text-[12px] font-semibold tracking-wide">
              {f.tag}
            </span>

            {/* Title */}
            <h3 className="text-[22px] sm:text-[26px] font-bold text-[#111A20] leading-snug">
              {f.title}
            </h3>

            {/* Description */}
            <p className="text-muted-foreground text-[15px] leading-relaxed">
              {f.desc}
            </p>

            {/* CTA button */}
            <button
              onClick={handleCTA}
              className="mt-1 w-fit h-10 px-6 rounded-lg bg-primary hover:bg-primary/80 text-primary-foreground text-[14px] font-semibold transition-colors shadow-sm cursor-pointer"
            >
              {f.cta}
            </button>
          </motion.div>
        );

        const imageBlock = (
          <motion.div
            variants={f.imageRight ? fadeRight : fadeLeft}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.25 }}
            className="flex items-center justify-center"
          >
            <div className="rounded-2xl overflow-hidden w-full max-w-[520px]">
              <Image
                src={f.image}
                alt={f.title}
                width={520}
                height={340}
                className="w-full h-auto object-cover"
                priority={i === 0}
              />
            </div>
          </motion.div>
        );

        return (
          <div
            key={i}
            className="mx-auto container px-5 py-16 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center"
          >
            {f.imageRight ? (
              <>
                {textBlock}
                {imageBlock}
              </>
            ) : (
              <>
                {imageBlock}
                {textBlock}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
