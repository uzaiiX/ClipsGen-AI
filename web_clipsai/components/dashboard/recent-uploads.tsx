"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import {
  Upload,
  Film,
  Scissors,
  Captions,
  Clock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Play,
  Download,
  ChevronDown,
  ChevronUp,
  PencilIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationsContext";
import { useJobProgress } from "@/hooks/useJobProgress";
import { API_URL, api } from "@/lib/api";
import { YoutubeIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";

// ── Types ───────────────────────────────────────────────────────────────────

export interface ClipSummary {
  id: string;
  index: number;
  title?: string;
  duration?: number;
  video_filename?: string;
  cropped_filename?: string;
}

export interface JobSummary {
  job_id: string;
  status: string;
  progress: number;
  current_step?: string;
  filename?: string;
  /** Target crop ratio for this job (from pipeline start). */
  aspect_ratio?: string;
  video_duration?: number;
  clips_count?: number;
  created_at?: string;
  completed_at?: string;
  error?: string;
  source_type?: string;
  youtube_url?: string;
  youtube_title?: string;
  clips: ClipSummary[];
}

const TERMINAL_JOB_STATUSES = new Set(["completed", "failed"]);

/** CSS aspect-ratio value e.g. `9 / 16` from API `9:16`. */
function clipPreviewAspectCss(aspectRatio?: string): string {
  const ar = aspectRatio?.trim() || "9:16";
  if (ar === "original") return "16 / 9";
  const parts = ar.split(":");
  if (parts.length === 2) {
    const w = Number(parts[0]);
    const h = Number(parts[1]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return `${w} / ${h}`;
    }
  }
  return "9 / 16";
}

// ── Progress helpers (shared with LiveProgressCard) ───────────────────────────

const STEPS = [
  { key: "uploading", label: "Uploading video", icon: Upload, threshold: 0 },
  { key: "transcribing", label: "Transcribing audio", icon: Captions, threshold: 5 },
  { key: "detecting_clips", label: "Finding viral moments", icon: Scissors, threshold: 30 },
  { key: "exporting", label: "Exporting clips", icon: Film, threshold: 50 },
  { key: "cropping", label: "Smart-cropping with AI", icon: Film, threshold: 70 },
  {
    key: "finalizing",
    label: "Wrapping up",
    icon: CheckCircle2,
    threshold: 92,
  },
];

function getActiveStep(step: string, progress: number) {
  if (step === "completed") return STEPS.length;
  const idx = STEPS.findIndex((s) => s.key === step);
  if (idx >= 0) return idx;
  return STEPS.filter((s) => s.threshold <= progress).length - 1;
}

const STATUS_CFG: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  uploaded: { icon: <Clock className="size-3.5" />, color: "text-gray-500", bg: "bg-gray-100" },
  processing: {
    icon: <Loader2 className="size-3.5 animate-spin" />,
    color: "text-amber-600",
    bg: "bg-amber-50",
  },
  completed: {
    icon: <CheckCircle2 className="size-3.5" />,
    color: "text-green-600",
    bg: "bg-transparent",
  },
  failed: { icon: <AlertCircle className="size-3.5" />, color: "text-red-500", bg: "bg-red-50" },
};

export function RecentUploadTabs() {
  const pathname = usePathname();
  const onRecent = pathname === "/my-clips/recent-projects";

  const base =
    "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-[13px] font-semibold transition-colors";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        href="/my-clips"
        className={`${base} ${onRecent ? "bg-gray-100 text-gray-600 hover:bg-gray-200" : "bg-[#111A20] text-white"
          }`}
      >
        <Upload className="size-4" />
        Create New
      </Link>
      <Link
        href="/my-clips/recent-projects"
        className={`${base} ${onRecent ? "bg-[#111A20] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
      >
        <Clock className="size-4" />
        Recent Projects
      </Link>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

export function LiveProgressCard({
  jobId,
  filename,
  onTerminal,
}: {
  jobId: string;
  filename: string;
  /** Called when WS reports a terminal job state so the list can refresh (hide card + show project). */
  onTerminal?: () => void;
}) {
  const { progress } = useJobProgress(jobId, { filename });

  useEffect(() => {
    const st = progress?.status;
    if (st === "completed" || st === "failed") {
      onTerminal?.();
    }
  }, [progress?.status, onTerminal]);

  if (progress?.status === "completed" || progress?.status === "failed") {
    return null;
  }

  const step = progress?.step ?? "transcribing";
  const pct = progress?.progress ?? 5;
  const message = progress?.message ?? "Starting pipeline…";
  const status = progress?.status ?? "processing";
  const active = getActiveStep(step, pct);

  return (
    <motion.div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 px-5 py-4">
        <div className="flex size-9 items-center justify-center rounded-xl bg-[#05F2F2]/15">
          <Scissors className="size-5 text-[#0ea5a5]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-[#111A20]">{filename}</p>
          <p className="text-[12px] text-gray-400">{message}</p>
        </div>
        <span
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${status === "completed"
            ? "bg-green-50 text-green-600"
            : status === "failed"
              ? "bg-red-50 text-red-500"
              : "bg-amber-50 text-amber-600"
            }`}
        >
          {status === "completed" ? (
            <CheckCircle2 className="size-3" />
          ) : status === "failed" ? (
            <AlertCircle className="size-3" />
          ) : (
            <Loader2 className="size-3 animate-spin" />
          )}
          {status}
        </span>
      </div>

      <div className="border-b border-gray-50 px-5 py-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[12px] text-gray-500">{message}</span>
          <span className="text-[12px] font-semibold text-[#44E1F2]">{pct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
          <motion.div
            className="h-full rounded-full bg-[#44E1F2]"
            initial={{ width: "0%" }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.6 }}
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 px-5 py-4 sm:grid-cols-6">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const done = i < active;
          const current = i === active;
          return (
            <div key={s.key} className="flex flex-col items-center gap-1.5 text-center">
              <div
                className={`flex size-8 items-center justify-center rounded-full transition-colors ${done
                  ? "bg-[#44E1F2] text-[#111A20]"
                  : current
                    ? "bg-[#111A20] text-white ring-2 ring-[#44E1F2]/40"
                    : "bg-gray-100 text-gray-300"
                  }`}
              >
                {done ? <CheckCircle2 className="size-4" /> : <Icon className="size-4" />}
              </div>
              <span
                className={`text-[10px] leading-tight ${done || current ? "font-semibold text-[#111A20]" : "text-gray-400"
                  }`}
              >
                {s.label}
              </span>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function ClipCard({
  clip,
  jobId,
  thumbUrl,
  aspectCss,
  activePlayerId,
  setActivePlayerId,
}: {
  clip: ClipSummary;
  jobId: string;
  thumbUrl: string;
  aspectCss: string;
  activePlayerId: string | null;
  setActivePlayerId: Dispatch<SetStateAction<string | null>>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const version: "cropped" | "original" = clip.cropped_filename ? "cropped" : "original";

  const hasCropped = !!clip.cropped_filename;
  const hasOriginal = !!clip.video_filename;

  const videoSrc =
    version === "cropped" && hasCropped
      ? `${API_URL}/downloads/${jobId}/cropped/${clip.cropped_filename}`
      : hasOriginal
        ? `${API_URL}/downloads/${jobId}/clips/${clip.video_filename}`
        : null;

  const downloadUrl = videoSrc;
  const dur = clip.duration ? Math.round(clip.duration) : null;

  /** Pause this element whenever another clip in the job row becomes active. */
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (activePlayerId !== clip.id) {
      v.pause();
    }
  }, [activePlayerId, clip.id]);

  function togglePlay() {
    const v = videoRef.current;
    if (!v || !videoSrc) return;
    if (!v.paused) {
      v.pause();
      setActivePlayerId((cur) => (cur === clip.id ? null : cur));
      return;
    }
    setActivePlayerId(clip.id);
    void v.play().catch(() => setActivePlayerId(null));
  }

  function handleEnded() {
    setPlaying(false);
    setActivePlayerId((cur) => (cur === clip.id ? null : cur));
  }

  function handlePause() {
    setPlaying(false);
    setActivePlayerId((cur) => (cur === clip.id ? null : cur));
  }

  function handlePlay() {
    setPlaying(true);
    setActivePlayerId(clip.id);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: (clip.index - 1) * 0.07, duration: 0.3 }}
      className="flex flex-col overflow-hidden"
    >
      {/* No click-capture layer while playing — that blocked pause / native controls */}
      <div
        className="relative overflow-hidden rounded-xl bg-black"
        style={{ aspectRatio: aspectCss }}
      >
        {videoSrc ? (
          <video
            key={videoSrc}
            ref={videoRef}
            src={videoSrc}
            poster={thumbUrl}
            className="h-full w-full object-contain"
            playsInline
            preload="metadata"
            controls={!!videoSrc}
            onPlay={handlePlay}
            onPause={handlePause}
            onEnded={handleEnded}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-linear-to-br from-gray-700 to-gray-900">
            <Film className="size-10 text-white/30" />
          </div>
        )}

        {/* Tap-to-play overlay only while paused — does not stay on top when playing */}
        <AnimatePresence>
          {!playing && videoSrc && (
            <motion.button
              key={`play-hit-${clip.id}`}
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              aria-label={`Play clip ${clip.index}`}
              className="absolute inset-0 z-10 flex cursor-pointer flex-col justify-between border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-[#44E1F2] focus-visible:ring-offset-2"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
            >
              <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/80 via-black/10 to-black/20" />
              <div className="relative z-1 flex items-start justify-between p-2.5">
                <span className="flex size-6 items-center justify-center rounded-full bg-[#05F2F2]/90 text-[10px] font-bold text-[#111A20]">
                  {clip.index}
                </span>
                {dur && (
                  <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                    {dur}s
                  </span>
                )}
              </div>
              <div className="relative z-1 flex flex-1 items-center justify-center">
                <motion.span
                  whileHover={{ scale: 1.08 }}
                  className="flex size-14 items-center justify-center rounded-full bg-white/90 shadow-lg"
                  aria-hidden
                >
                  <Play className="size-6 text-[#111A20]" />
                </motion.span>
              </div>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <div className="flex flex-col gap-2 px-3 py-3">
        <p className="line-clamp-2 text-[12px] font-semibold leading-tight text-primary-foreground">
          {clip.title || `Clip ${clip.index}`}
        </p>
        <div className="grid grid-cols-2 items-center justify-between gap-2">
          {downloadUrl && (
            <a
              href={downloadUrl}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-8 px-4 py-1 items-center justify-center gap-1.5 rounded-lg bg-primary text-primary-foreground text-[12px] font-bold transition-colors hover:bg-primary/80"
            >
              <Download className="size-3.5" />
              Export
            </a>
          )}
          <Button variant="outline" size="sm" className="rounded-lg"><PencilIcon className="size-3.5" /><Link href={`/my-clips/editor/${clip.id}`}>Edit</Link></Button>
        </div>
      </div>
    </motion.div>
  );
}

function JobCard({ job }: { job: JobSummary }) {
  const { shouldShowJobNewBadge } = useNotifications();
  const [expanded, setExpanded] = useState(false);
  /** At most one generated clip `<video>` per expanded job plays at a time */
  const [activeClipPlayerId, setActiveClipPlayerId] = useState<string | null>(null);
  const cfg = STATUS_CFG[job.status] ?? STATUS_CFG.uploaded;
  const thumbUrl = `${API_URL}/downloads/${job.job_id}/thumbnail`;
  const clipAspectCss = clipPreviewAspectCss(job.aspect_ratio);

  useEffect(() => {
    if (expanded) return;
    const t = window.setTimeout(() => setActiveClipPlayerId(null), 0);
    return () => window.clearTimeout(t);
  }, [expanded]);

  const dateLabel = job.created_at
    ? new Date(job.created_at).toLocaleDateString(undefined, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
    : null;

  return (
    <motion.div layout className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full cursor-pointer items-center gap-4 p-4 text-left transition-colors hover:bg-gray-50/80"
      >
        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-neutral-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={thumbUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
          <div className="pointer-events-none flex h-full w-full items-center justify-center">
            <Film className="size-6 text-neutral-300" />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-[14px] font-semibold text-primary-foreground">
              {job.youtube_title || job.filename || "Untitled video"}
            </p>
            {job.source_type === "youtube" && (
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-600">
                <YoutubeIcon className="size-3" />
                YouTube
              </span>
            )}
            {shouldShowJobNewBadge(job) ? (
              <span className="shrink-0 rounded-full bg-[#05F2F2]/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#0ea5a5]">
                New
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
            <span className={`inline-flex items-center gap-1 font-medium ${cfg.color}`}>
              {job.status === "completed" ? <CheckCircle2 className="size-3.5 shrink-0" /> : cfg.icon}
              {job.status}
            </span>
            {job.clips_count != null && (
              <span className="text-neutral-400">{job.clips_count} clips</span>
            )}
            {dateLabel && <span className="text-neutral-400">{dateLabel}</span>}
          </div>
        </div>

        {expanded ? (
          <ChevronUp className="size-5 shrink-0 text-neutral-300" />
        ) : (
          <ChevronDown className="size-5 shrink-0 text-neutral-300" />
        )}
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28 }}
            className="overflow-hidden"
          >
            <div className="border-t border-gray-50 px-4 pb-5">
              {job.error && (
                <div className="mt-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3">
                  <p className="text-[12px] text-red-500">{job.error}</p>
                </div>
              )}
              {job.clips.length > 0 ? (
                <>
                  <p className="mb-3 mt-4 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Generated Clips
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {job.clips.map((clip) => (
                      <ClipCard
                        key={clip.id}
                        clip={clip}
                        jobId={job.job_id}
                        thumbUrl={thumbUrl}
                        aspectCss={clipAspectCss}
                        activePlayerId={activeClipPlayerId}
                        setActivePlayerId={setActiveClipPlayerId}
                      />
                    ))}
                  </div>
                </>
              ) : job.status === "completed" ? (
                <p className="mt-3 text-[12px] text-gray-400">No clips found for this job.</p>
              ) : null}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** Full recent-uploads UI: toolbar + lists (used on /my-clips/recent-projects). */
export function RecentUploadsDashboard() {
  const { user, loading } = useAuth();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);

  const fetchJobs = useCallback(() => {
    if (!user) return;
    api
      .get<JobSummary[]>("/auth/me/jobs")
      .then(setJobs)
      .catch(() => setJobs([]))
      .finally(() => setJobsLoading(false));
  }, [user]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  const activeJobCount = useMemo(
    () => jobs.filter((j) => !TERMINAL_JOB_STATUSES.has(j.status)).length,
    [jobs]
  );

  // Progress is pushed over WebSocket (useJobProgress in LiveProgressCard); refresh the list
  // once when returning to an active-jobs tab so we don't miss updates if WS had issues.
  useEffect(() => {
    if (activeJobCount === 0) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") fetchJobs();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [activeJobCount, fetchJobs]);

  if (loading && !user) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!user) return null;

  const activeJobs = jobs.filter((j) => !TERMINAL_JOB_STATUSES.has(j.status));
  const completedJobs = jobs.filter((j) => TERMINAL_JOB_STATUSES.has(j.status));

  return (
    <div className="min-h-0 bg-background p-6 md:px-10">
      <RecentUploadTabs />
      <div className="mt-8 flex flex-col gap-4">
        {activeJobs.map((j) => (
          <LiveProgressCard
            key={j.job_id}
            jobId={j.job_id}
            filename={j.filename || "Processing…"}
            onTerminal={fetchJobs}
          />
        ))}

        {jobsLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="size-7 animate-spin text-primary" />
          </div>
        ) : completedJobs.length === 0 && activeJobs.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-gray-200 bg-white py-16">
            <Film className="size-12 text-neutral-200" />
            <p className="text-[14px] text-neutral-400">No videos yet — upload one to get started</p>
          </div>
        ) : (
          completedJobs.map((j) => <JobCard key={j.job_id} job={j} />)
        )}
      </div>
    </div>
  );
}
