"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import {
  Upload,
  Film,
  Scissors,
  Captions,
  Mic,
  Loader2,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Play,
  Link as LinkIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { YoutubeIcon } from "@/components/icons";
import { RecentUploadTabs, LiveProgressCard } from "@/components/dashboard/recent-uploads";
import {
  AspectRatioUploadModal,
  type AspectRatioValue,
} from "@/components/dashboard/AspectRatioUploadModal";
import { api, API_URL } from "@/lib/api";

const POPULAR_FEATURES = [
  {
    icon: Scissors,
    label: "Long to Shorts",
    desc: "AI-powered clip detection →",
    color: "bg-[#05F2F2]/10",
    ic: "text-[#0ea5a5]",
  },
  {
    icon: Film,
    label: "Video Studio",
    desc: "Full video editor →",
    color: "bg-violet-50",
    ic: "text-violet-500",
  },
  {
    icon: Captions,
    label: "Auto Captions",
    desc: "Word-level transcripts →",
    color: "bg-blue-50",
    ic: "text-blue-500",
  },
  {
    icon: Mic,
    label: "Text to Speech",
    desc: "100+ realistic voices →",
    color: "bg-amber-50",
    ic: "text-amber-500",
  },
];

const INSP_TABS = [
  "Social media",
  "Effects",
  "Posters",
  "Branding",
  "Photos",
  "Cinematography",
];

const INSP_ITEMS: Array<{ src: string; ratio: string; play?: boolean }> = [
  {
    src: "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=320&h=568&fit=crop",
    ratio: "9/16",
  },
  {
    src: "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=320&h=320&fit=crop",
    ratio: "1/1",
    play: true,
  },
  {
    src: "https://images.unsplash.com/photo-1519389950473-47ba0277781c?w=320&h=213&fit=crop",
    ratio: "3/2",
  },
  {
    src: "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=320&h=400&fit=crop",
    ratio: "4/5",
  },
  {
    src: "https://images.unsplash.com/photo-1579546929518-9e396f3cc809?w=320&h=568&fit=crop",
    ratio: "9/16",
    play: true,
  },
  {
    src: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=320&h=400&fit=crop",
    ratio: "4/5",
  },
  {
    src: "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?w=320&h=568&fit=crop",
    ratio: "9/16",
  },
  {
    src: "https://images.unsplash.com/photo-1535016120720-40c646be5580?w=320&h=240&fit=crop",
    ratio: "4/3",
    play: true,
  },
  {
    src: "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=320&h=400&fit=crop",
    ratio: "4/5",
  },
  {
    src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=320&h=568&fit=crop",
    ratio: "9/16",
  },
  {
    src: "https://images.unsplash.com/photo-1488716820095-cbe80883c496?w=320&h=320&fit=crop",
    ratio: "1/1",
  },
  {
    src: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=320&h=400&fit=crop",
    ratio: "4/5",
    play: true,
  },
  {
    src: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=320&h=568&fit=crop",
    ratio: "9/16",
  },
  {
    src: "https://images.unsplash.com/photo-1512439408685-2e399291a62a?w=320&h=240&fit=crop",
    ratio: "4/3",
  },
  {
    src: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=320&h=400&fit=crop",
    ratio: "4/5",
    play: true,
  },
];

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, delay, ease: [0.25, 0.1, 0.25, 1] as const },
});

type UploadState =
  | { stage: "idle" }
  | { stage: "uploading"; filename: string; uploadPct: number }
  | { stage: "processing"; jobId: string; filename: string }
  | { stage: "done"; jobId: string; filename: string }
  | { stage: "error"; message: string }
  | { stage: "submitting_youtube" };

export default function MyClipsPage() {
  const { user, loading } = useAuth();

  const [uploadState, setUploadState] = useState<UploadState>({ stage: "idle" });
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const [pendingYouTubeUrl, setPendingYouTubeUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"upload" | "youtube">("upload");
  const [youtubeUrlInput, setYoutubeUrlInput] = useState("");
  const [activeInsp, setActiveInsp] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cancelAspectPicker = useCallback(() => {
    setPendingUploadFile(null);
    setPendingYouTubeUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const uploadAndStart = useCallback(async (file: File, aspectRatio: AspectRatioValue, language: string, targetClipsRange: string) => {
    setUploadState({ stage: "uploading", filename: file.name, uploadPct: 0 });

    const token = localStorage.getItem("clipsai_token");
    const form = new FormData();
    form.append("file", file);

    const uploadResult = await new Promise<{ job_id: string } | null>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_URL}/upload`);
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          setUploadState((s) => (s.stage === "uploading" ? { ...s, uploadPct: pct } : s));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          try {
            setUploadState({ stage: "error", message: JSON.parse(xhr.responseText).detail });
          } catch {
            setUploadState({ stage: "error", message: "Upload failed" });
          }
          resolve(null);
        }
      };
      xhr.onerror = () => {
        setUploadState({ stage: "error", message: "Network error during upload" });
        resolve(null);
      };
      xhr.send(form);
    });

    if (!uploadResult) return;

    try {
      await api.post(`/process/${uploadResult.job_id}/start`, {
        aspect_ratio: aspectRatio,
        language: language,
        target_clips_range: targetClipsRange,
      });
      setUploadState({
        stage: "processing",
        jobId: uploadResult.job_id,
        filename: file.name,
      });
    } catch (err: unknown) {
      setUploadState({
        stage: "error",
        message: err instanceof Error ? err.message : "Failed to start processing",
      });
    }
  }, []);

  const startYouTubePipeline = useCallback(async (url: string, aspectRatio: AspectRatioValue, language: string, targetClipsRange: string) => {
    setUploadState({ stage: "submitting_youtube" });

    try {
      const res: any = await api.post("/youtube/submit", {
        youtube_url: url,
        aspect_ratio: aspectRatio,
        language: language,
        target_clips_range: targetClipsRange,
      });

      setUploadState({
        stage: "processing",
        jobId: res.job_id,
        filename: res.youtube_title || url,
      });
      setYoutubeUrlInput("");
    } catch (err: unknown) {
      setUploadState({
        stage: "error",
        message: err instanceof Error ? err.message : "Failed to start YouTube pipeline",
      });
    }
  }, []);

  const confirmAspectAndStart = useCallback(
    (aspectRatio: AspectRatioValue, language: string, targetClipsRange: string) => {
      if (pendingUploadFile) {
        const f = pendingUploadFile;
        setPendingUploadFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        void uploadAndStart(f, aspectRatio, language, targetClipsRange);
      } else if (pendingYouTubeUrl) {
        const url = pendingYouTubeUrl;
        setPendingYouTubeUrl(null);
        void startYouTubePipeline(url, aspectRatio, language, targetClipsRange);
      }
    },
    [pendingUploadFile, pendingYouTubeUrl, uploadAndStart, startYouTubePipeline]
  );

  const openAspectPicker = useCallback((file: File) => {
    setPendingUploadFile(file);
  }, []);


  if (loading && !user) {
    return (
      <div className="flex h-full flex-1 items-center justify-center py-24">
        <Loader2 className="size-8 animate-spin text-[#44E1F2]" />
      </div>
    );
  }
  if (!user) return null;

  return (
    <div className="bg-background px-6 py-8 md:px-10">

      <motion.div {...fadeUp(0)} className="mb-8">


        <RecentUploadTabs />

        {/* Tab Switcher */}
        <div className="mt-8 flex gap-1 border-b border-gray-100">
          <button
            onClick={() => setActiveTab("upload")}
            className={`flex items-center gap-2 px-6 py-3 text-[14px] font-bold transition-all ${activeTab === "upload"
                ? "border-b-2 border-[#44E1F2] text-[#44E1F2]"
                : "text-gray-400 hover:text-gray-600"
              }`}
          >
            <Upload className="size-4" />
            Upload File
          </button>
          <button
            onClick={() => setActiveTab("youtube")}
            className={`flex items-center gap-2 px-6 py-3 text-[14px] font-bold transition-all ${activeTab === "youtube"
                ? "border-b-2 border-red-500 text-red-500"
                : "text-gray-400 hover:text-gray-600"
              }`}
          >
            <YoutubeIcon className="size-4" />
            YouTube Link
          </button>
        </div>

        {/* Upload workspace */}
        <div className="mt-6">
          {uploadState.stage === "processing" && (
            <div className="mb-4">
              <LiveProgressCard
                jobId={uploadState.jobId}
                filename={uploadState.filename}
                onTerminal={() =>
                  setUploadState((s) =>
                    s.stage === "processing"
                      ? { stage: "done", jobId: s.jobId, filename: s.filename }
                      : s
                  )
                }
              />
            </div>
          )}

          {uploadState.stage === "uploading" && (
            <motion.div {...fadeUp(0)} className="mb-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-3">
                <Loader2 className="size-5 shrink-0 animate-spin text-[#44E1F2]" />
                <p className="text-[14px] font-semibold text-[#111A20]">
                  Uploading {uploadState.filename}…
                </p>
                <span className="ml-auto text-[13px] font-semibold text-[#44E1F2]">
                  {uploadState.uploadPct}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                <motion.div
                  className="h-full rounded-full bg-[#44E1F2]"
                  animate={{ width: `${uploadState.uploadPct}%` }}
                  transition={{ duration: 0.3 }}
                />
              </div>
            </motion.div>
          )}

          {uploadState.stage === "done" && (
            <motion.div
              {...fadeUp(0)}
              className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-green-100 bg-green-50 px-5 py-4"
            >
              <CheckCircle2 className="size-5 shrink-0 text-green-600" />
              <p className="text-[14px] font-semibold text-green-700">
                Processing complete! Your clips are on Recent projects.
              </p>
              <Link
                href="/my-clips/recent-projects"
                className="ml-auto text-[12px] font-semibold text-green-700 underline underline-offset-2 hover:text-green-800"
              >
                View projects
              </Link>
              <button
                type="button"
                onClick={() => setUploadState({ stage: "idle" })}
                className="text-[12px] font-semibold text-green-700/80 hover:underline"
              >
                Dismiss
              </button>
            </motion.div>
          )}

          {uploadState.stage === "error" && (
            <motion.div
              {...fadeUp(0)}
              className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-red-100 bg-red-50 px-5 py-4"
            >
              <XCircle className="size-5 shrink-0 text-red-500" />
              <p className="flex-1 text-[14px] text-red-600">{uploadState.message}</p>
              <button
                type="button"
                onClick={() => setUploadState({ stage: "idle" })}
                className="text-[12px] font-semibold text-red-500 underline underline-offset-2 hover:text-red-600"
              >
                Try again
              </button>
            </motion.div>
          )}

          {uploadState.stage === "submitting_youtube" && (
            <motion.div {...fadeUp(0)} className="mb-4 rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
              <div className="flex flex-col items-center justify-center gap-4 text-center">
                <Loader2 className="size-8 animate-spin text-red-500" />
                <p className="text-[15px] font-semibold text-[#111A20]">
                  Initiating YouTube pipeline…
                </p>
                <p className="text-[13px] text-gray-400">
                  We're checking the video and fetching captions. This usually takes a few seconds.
                </p>
              </div>
            </motion.div>
          )}

          {(uploadState.stage === "idle" ||
            uploadState.stage === "done" ||
            uploadState.stage === "error") && (
              <div className="min-h-[280px]">
                {activeTab === "upload" ? (
                  <motion.div
                    whileHover={{ borderColor: "#44E1F2" }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const f = e.dataTransfer.files[0];
                      if (f) openAspectPicker(f);
                    }}
                    className={`cursor-pointer rounded-2xl border-2 border-dashed transition-colors duration-300 ${isDragging
                        ? "border-primary/50"
                        : "border-primary bg-secondary hover:bg-secondary/50"
                      }`}
                    onClick={() => fileInputRef.current?.click()}
                    role="presentation"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".mp4,.mov,.avi,.mkv,.webm"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) openAspectPicker(f);
                      }}
                    />
                    <div className="pointer-events-none flex flex-col items-center justify-center gap-3 py-12">
                      <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/15">
                        <Upload className="size-6 text-[#0ea5a5]" />
                      </div>
                      <p className="text-[15px] font-semibold text-[#111A20]">
                        Drop your video here or click to browse
                      </p>
                      <p className="max-w-xs text-center text-[13px] text-gray-400">
                        MP4, MOV, WebM, AVI, MKV — up to 2 GB
                      </p>
                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        className="pointer-events-auto mt-1 h-9 rounded-lg bg-primary px-6 text-[13px] font-semibold text-foreground"
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        type="button"
                      >
                        Browse files
                      </motion.button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl border border-gray-200 bg-white p-10 shadow-sm"
                  >
                    <div className="mx-auto max-w-xl">
                      <div className="mb-6 flex flex-col items-center text-center">
                        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-red-50">
                          <YoutubeIcon className="size-7 text-red-600" />
                        </div>
                        <h3 className="text-[17px] font-bold text-[#111A20]">Paste YouTube Link</h3>
                        <p className="mt-1 text-[13px] text-gray-400">
                          Process videos up to 2 hours. We'll extract viral clips automatically.
                        </p>
                      </div>

                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <LinkIcon className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
                          <input
                            type="text"
                            placeholder="https://www.youtube.com/watch?v=..."
                            value={youtubeUrlInput}
                            onChange={(e) => setYoutubeUrlInput(e.target.value)}
                            className="h-12 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-4 text-[14px] transition-all focus:border-red-500 focus:bg-white focus:outline-none"
                          />
                        </div>
                        <motion.button
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => {
                            if (youtubeUrlInput.trim()) setPendingYouTubeUrl(youtubeUrlInput.trim());
                          }}
                          disabled={!youtubeUrlInput.trim()}
                          className="h-12 rounded-xl bg-red-600 px-6 text-[14px] font-bold text-white shadow-md shadow-red-200 transition-all hover:bg-red-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:shadow-none"
                        >
                          Get Clips
                        </motion.button>
                      </div>
                      <div className="mt-4 flex items-center justify-center gap-4 text-[12px] text-gray-400">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="size-3 text-green-500" />
                          Long videos (up to 2h)
                        </span>
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="size-3 text-green-500" />
                          No download needed
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </div>
            )}
        </div>
      </motion.div>

      <motion.section {...fadeUp(0.08)} className="mb-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-foreground">Popular features</h2>
          <button
            type="button"
            className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-foreground"
          >
            View all <ChevronRight className="size-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {POPULAR_FEATURES.map((f, i) => {
            const Icon = f.icon;
            return (
              <motion.div
                key={f.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + i * 0.06, duration: 0.3 }}
                whileHover={{ y: -3, boxShadow: "0 8px 20px rgba(0,0,0,0.07)" }}
                className="cursor-pointer rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-shadow"
              >
                <div className={`mb-3 flex size-10 items-center justify-center rounded-xl ${f.color}`}>
                  <Icon className={`size-5 ${f.ic}`} />
                </div>
                <p className="mb-1 text-[13px] font-semibold text-foreground">{f.label}</p>
                <p className="text-[11px] text-gray-400">{f.desc}</p>
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      <motion.section {...fadeUp(0.15)}>
        <h2 className="mb-3 text-[15px] font-bold text-foreground">Inspiration</h2>
        <div className="mb-4 flex flex-wrap gap-2">
          {INSP_TABS.map((tab, i) => (
            <motion.button
              key={tab}
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setActiveInsp(i)}
              className={`h-8 rounded-full px-4 text-[12px] font-semibold transition-colors ${activeInsp === i
                  ? "bg-foreground text-background"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
            >
              {tab}
            </motion.button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={activeInsp}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="columns-3 gap-[6px] sm:columns-4 lg:columns-5"
          >
            {INSP_ITEMS.map((item, i) => (
              <motion.div
                key={`${activeInsp}-${i}`}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.035, duration: 0.22 }}
                className="relative mb-[6px] cursor-pointer overflow-hidden rounded-xl break-inside-avoid group"
                style={{ aspectRatio: item.ratio }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.src}
                  alt=""
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  loading="lazy"
                />
                {item.play && (
                  <div className="absolute bottom-2 left-2 flex size-6 items-center justify-center rounded-full bg-black/60 backdrop-blur-sm">
                    <Play className="ml-0.5 size-3 text-white" />
                  </div>
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-200 group-hover:bg-black/30">
                  <div className="flex size-10 scale-75 items-center justify-center rounded-full bg-white/90 opacity-0 shadow-md transition-all duration-200 group-hover:scale-100 group-hover:opacity-100">
                    <Play className="ml-0.5 size-4 text-foreground" />
                  </div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </AnimatePresence>
      </motion.section>

      <AspectRatioUploadModal
        key={
          pendingUploadFile
            ? `file-${pendingUploadFile.name}-${pendingUploadFile.size}`
            : pendingYouTubeUrl
              ? `yt-${pendingYouTubeUrl}`
              : "closed"
        }
        open={pendingUploadFile !== null || pendingYouTubeUrl !== null}
        file={pendingUploadFile}
        youtubeUrl={pendingYouTubeUrl || undefined}
        onCancel={cancelAspectPicker}
        onStart={confirmAspectAndStart}
      />
    </div>
  );
}
