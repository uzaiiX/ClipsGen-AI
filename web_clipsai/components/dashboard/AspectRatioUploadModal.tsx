"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export type AspectRatioValue = "9:16" | "1:1" | "4:3" | "original";

const OPTIONS: Array<{
  value: AspectRatioValue;
  label: string;
  hint: string;
}> = [
  { value: "9:16", label: "9:16", hint: "Shorts, Reels, TikTok" },
  { value: "1:1", label: "1:1", hint: "Square" },
  { value: "4:3", label: "4:3", hint: "Classic" },
  { value: "original", label: "Original", hint: "Keep framing" },
];

function RatioShape({ ratio }: { ratio: AspectRatioValue }) {
  if (ratio === "9:16") {
    return (
      <div className="flex h-16 w-full items-center justify-center">
        <div className="h-14 w-[39px] rounded-md border-2 border-[#44E1F2] bg-[#44E1F2]/10 shadow-inner" />
      </div>
    );
  }
  if (ratio === "1:1") {
    return (
      <div className="flex h-16 w-full items-center justify-center">
        <div className="size-14 rounded-md border-2 border-[#44E1F2] bg-[#44E1F2]/10 shadow-inner" />
      </div>
    );
  }
  if (ratio === "4:3") {
    return (
      <div className="flex h-16 w-full items-center justify-center">
        <div className="h-10 w-[53px] rounded-md border-2 border-[#44E1F2] bg-[#44E1F2]/10 shadow-inner" />
      </div>
    );
  }
  return (
    <div className="flex h-16 w-full items-center justify-center px-1">
      <div className="h-9 min-w-[48px] rounded-md border-2 border-dashed border-gray-400 bg-gray-50/90" />
    </div>
  );
}

type Props = {
  open: boolean;
  file: File | null;
  youtubeUrl?: string;
  onCancel: () => void;
  onStart: (aspectRatio: AspectRatioValue, language: string, targetClipsRange: string) => void;
};

export function AspectRatioUploadModal({ open, file, youtubeUrl, onCancel, onStart }: Props) {
  const [selected, setSelected] = useState<AspectRatioValue>("9:16");
  const [language, setLanguage] = useState<string>("auto");
  const [targetClipsRange, setTargetClipsRange] = useState<string>("3 to 8");
  /** Blob URL must be created in an effect — useMemo + revoke breaks under React Strict Mode (cached URL gets revoked). */
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewUnavailable, setPreviewUnavailable] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      setPreviewUnavailable(false);
      if (!file) {
        setPreviewUrl(null);
        return;
      }
      objectUrl = URL.createObjectURL(file);
      setPreviewUrl(objectUrl);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setPreviewUrl(null);
    };
  }, [file]);

  const videoId = youtubeUrl ? (youtubeUrl.includes("v=") ? youtubeUrl.split("v=")[1].split("&")[0] : youtubeUrl.split("/").pop()?.split("?")[0]) : null;
  const youtubeThumbnail = videoId ? `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg` : null;

  const filename = file?.name ?? (youtubeUrl ? "YouTube Video" : "");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="aspect-ratio-upload-modal"
          className="fixed inset-0 z-[150] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <button
            type="button"
            aria-label="Dismiss"
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={onCancel}
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="aspect-modal-title"
            className="relative w-full max-w-[520px] rounded-2xl border border-gray-200 bg-white p-6 shadow-xl"
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 id="aspect-modal-title" className="text-lg font-bold text-[#111A20]">
                  Choose aspect ratio
                </h2>
                <p className="mt-1 truncate text-[13px] text-gray-500" title={youtubeUrl || filename}>
                  {youtubeUrl || filename}
                </p>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="shrink-0 rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="size-5" />
              </button>
            </div>

            {previewUnavailable ? (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-center">
                <p className="text-[13px] font-medium text-amber-900">
                  Preview isn&apos;t available for this file in your browser.
                </p>
                <p className="mt-1 text-[12px] text-amber-800/80">
                  Upload &amp; start still works — common with some MOV / codec combinations.
                </p>
              </div>
            ) : previewUrl ? (
              <div className="mb-4 overflow-hidden rounded-xl border border-gray-200 bg-[#0f1419] shadow-inner">
                <video
                  key={previewUrl}
                  src={previewUrl}
                  className="mx-auto max-h-[min(240px,40vh)] w-full object-contain"
                  controls
                  playsInline
                  preload="auto"
                  aria-label={`Preview of ${filename}`}
                  onError={() => setPreviewUnavailable(true)}
                />
              </div>
            ) : youtubeThumbnail ? (
              <div className="mb-4 overflow-hidden rounded-xl border border-gray-200 bg-[#0f1419] shadow-inner">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={youtubeThumbnail}
                  alt="YouTube Preview"
                  className="mx-auto max-h-[min(240px,40vh)] w-full object-contain"
                  onError={(e) => {
                    // Fallback to high quality if maxres isn't available
                    (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
                  }}
                />
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSelected(opt.value)}
                  className={cn(
                    "rounded-xl border-2 p-3 text-left transition-colors",
                    selected === opt.value
                      ? "border-[#44E1F2] bg-[#44E1F2]/8 ring-1 ring-[#44E1F2]/30"
                      : "border-gray-200 bg-gray-50/50 hover:border-gray-300"
                  )}
                >
                  <RatioShape ratio={opt.value} />
                  <p className="mt-2 text-center text-[13px] font-semibold text-[#111A20]">{opt.label}</p>
                  <p className="text-center text-[10px] leading-tight text-gray-400">{opt.hint}</p>
                </button>
              ))}
            </div>

            <div className="mt-5">
              <label htmlFor="language-select" className="mb-2 block text-[13px] font-semibold text-[#111A20]">
                Spoken Language
              </label>
              <select
                id="language-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-gray-50/50 p-2.5 text-[13px] text-[#111A20] focus:border-[#44E1F2] focus:outline-none focus:ring-1 focus:ring-[#44E1F2]/30"
              >
                <option value="auto">Auto Detect</option>
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="it">Italian</option>
                <option value="pt">Portuguese</option>
                <option value="hi">Hindi</option>
                <option value="ur">Urdu</option>
                <option value="zh">Chinese</option>
                <option value="ja">Japanese</option>
                <option value="ko">Korean</option>
              </select>
            </div>

            <div className="mt-4">
              <label htmlFor="clips-count" className="mb-2 block text-[13px] font-semibold text-[#111A20]">
                Number of Clips
              </label>
              <div className="flex items-center gap-3">
                <select
                  id="clips-count"
                  value={targetClipsRange}
                  onChange={(e) => setTargetClipsRange(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/50 p-2.5 text-[13px] text-[#111A20] focus:border-[#44E1F2] focus:outline-none focus:ring-1 focus:ring-[#44E1F2]/30"
                >
                  <option value="1 to 3">1 to 3 clips</option>
                  <option value="3 to 8">3 to 8 clips</option>
                  <option value="5 to 10">5 to 10 clips</option>
                  <option value="8 to 15">8 to 15 clips</option>
                  <option value="10 to 20">10 to 20 clips</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
              <button
                type="button"
                onClick={onCancel}
                className="h-10 rounded-lg border border-gray-200 px-5 text-[14px] font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onStart(selected, language, targetClipsRange)}
                className="h-10 rounded-lg bg-[#111A20] px-5 text-[14px] font-semibold text-white hover:bg-[#1e2d38]"
              >
                {youtubeUrl ? "Process Video" : "Upload & start"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
