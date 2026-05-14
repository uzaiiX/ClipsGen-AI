"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowRight } from "lucide-react";

const features = [
  { id: "upload", label: "AI Detection" },
  { id: "transcribe", label: "Auto Captions" },
  { id: "detect", label: "Smart Crop" },
  { id: "export", label: "Multi-Format Export" },
  {
    id: "download",
    label: "Export & Download",
    active: true,
    arrow: true,
  },
];

const cardContent: Record<
  string,
  { title: string; desc: string; badge: string; image: string }
> = {
  upload: {
    title: "AI Clip Detection",
    desc: "Gemini AI scans your transcript and pinpoints the most viral, high-engagement moments automatically.",
    badge: "AI Powered",
    image:
      "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=500&auto=format&fit=crop",
  },
  transcribe: {
    title: "Word-Level Captions",
    desc: "WhisperX generates frame-perfect captions with speaker timestamps — ready to burn into your clips.",
    badge: "WhisperX",
    image:
      "https://images.unsplash.com/photo-1519389950473-47ba0277781c?w=500&auto=format&fit=crop",
  },
  detect: {
    title: "Smart YOLO Crop",
    desc: "YOLOv8 tracks subjects in every frame so your 16:9 video becomes a perfectly-framed 9:16 short.",
    badge: "YOLOv8",
    image:
      "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?w=500&auto=format&fit=crop",
  },
  export: {
    title: "Multi-Format Export",
    desc: "Export 9:16 clips for TikTok, 1:1 for Instagram, 16:9 for YouTube — all in one click.",
    badge: "FFmpeg",
    image:
      "https://images.unsplash.com/photo-1535016120720-40c646be5580?w=500&auto=format&fit=crop",
  },
  download: {
    title: "Instant Download",
    desc: "All clips plus word-level caption JSON files are available the moment processing completes.",
    badge: "Fast",
    image:
      "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=500&auto=format&fit=crop",
  },
};

const logos = [
  { name: "WhisperX", style: "font-bold tracking-tight" },
  { name: "TikTok", style: "font-semibold" },
  { name: "YouTube", style: "font-semibold" },
  { name: "Gemini", style: "font-semibold italic" },
  { name: "OpenAI", style: "font-semibold" },
];

export function SmartPipeline() {
  const [active, setActive] = useState("download");
  const card = cardContent[active];

  return (
    <section id="features" className="relative overflow-hidden">

      <div className="relative z-10 mx-auto max-w-7xl px-5 py-24">
        <div className="flex justify-around items-center">
          {/* ── Left: Big title ─────────────────────────────────────────── */}
          <div>
            <h2 className="text-4xl lg:text-5xl font-semibold text-[#111A20] leading-[1.15]">
              Smart Clips
              <br />
              Generator
            </h2>
          </div>

          {/* ── Center: Demo card ────────────────────────────────────────── */}
          <div className="rounded-2xl overflow-hidden shadow-lg border border-gray-100 bg-white">
            <div className="relative aspect-[4/3] bg-gray-50">
              <Image
                src={card.image}
                alt={card.title}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 420px"
              />
              {/* Badge top-right */}
              <span className="absolute top-3 right-3 px-3 py-1 rounded-full text-[11px] font-semibold bg-white/90 text-[#111A20] border border-gray-100 shadow-sm">
                {card.badge}
              </span>
            </div>
            <div className="p-5">
              {/* Caption pill — like CapCut's "Hello, Welcome to my channel" */}
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gray-50 border border-gray-100 mb-3">
                <span className="text-[13px] text-gray-700">
                  Clip detected:{" "}
                  <span className="font-semibold text-[#111A20] bg-[#D8DEFE] px-1.5 py-0.5 rounded-md">
                    viral moment
                  </span>
                </span>
              </div>
              <p className="text-[14px] font-semibold text-[#111A20]">{card.title}</p>
              <p className="mt-1 text-[13px] text-gray-500 leading-relaxed">{card.desc}</p>
            </div>
          </div>

          {/* ── Right: Feature tabs list ─────────────────────────────────── */}
          <ul className="flex flex-col gap-1">
            {features.map((f) => (
              <li key={f.id}>
                <button
                  onClick={() => setActive(f.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-[15px] transition-colors ${
                    active === f.id
                      ? "font-bold text-[#111A20]"
                      : "text-gray-400 hover:text-gray-600"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {f.label}
                    {active === f.id && (
                      <ArrowRight className="size-4 text-[#111A20]" />
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* ── Partner logos row ─────────────────────────────────────────── */}
        <div className="mt-16 flex flex-wrap items-center justify-center gap-10">
          {logos.map((logo) => (
            <span
              key={logo.name}
              className={`text-[16px] text-gray-300 select-none ${logo.style}`}
            >
              {logo.name}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
