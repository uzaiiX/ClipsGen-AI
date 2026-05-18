"use client";

import { useEffect, useRef, useState } from "react";
import { useEditorStore } from "@/store/editorStore";
import { API_URL } from "@/lib/api";
import { Smartphone, Music, ChevronDown, Monitor, Maximize2, RefreshCw, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export function VideoPlayer() {
  const { clip, currentTime, setCurrentTime, isPlaying, setIsPlaying } = useEditorStore();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const videoSrc = clip
    ? clip.cropped_filename
      ? `${API_URL}/downloads/${clip.job_id}/cropped/${clip.cropped_filename}`
      : `${API_URL}/downloads/${clip.job_id}/clips/${clip.video_filename}`
    : null;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying && video.paused) {
      video.play().catch((err) => {
        console.error("Playback failed:", err);
      });
    } else if (!isPlaying && !video.paused) {
      video.pause();
    }
  }, [isPlaying]);

  // Sync video time when store currentTime changes (e.g., clicking on timeline)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Only update if the difference is significant to avoid fighting with natural playing time updates
    if (Math.abs(video.currentTime - currentTime) > 0.15) {
      video.currentTime = currentTime;
    }
  }, [currentTime]);

  // Butter-smooth 60fps playhead updates using requestAnimationFrame when playing
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isPlaying) return;

    let rafId: number;

    const updateTimeSmoothly = () => {
      if (videoRef.current && isPlaying) {
        setCurrentTime(videoRef.current.currentTime);
        rafId = requestAnimationFrame(updateTimeSmoothly);
      }
    };

    rafId = requestAnimationFrame(updateTimeSmoothly);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isPlaying, setCurrentTime]);

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  const handleVideoError = (e: any) => {
    const err = videoRef.current?.error;
    let message = "Failed to load video source.";

    if (err) {
      switch (err.code) {
        case 1: message = "Video playback aborted."; break;
        case 2: message = "Network error while loading video."; break;
        case 3: message = "Video decoding failed."; break;
        case 4: message = "Video format not supported or file not found."; break;
        default: message = err.message || message;
      }
    }

    console.error("Video element error:", err, "Code:", err?.code);
    console.log("Attempted source:", videoSrc);
    setLoadError(message);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden relative bg-[#EFF3F5]">

      {/* ── Player Area ──────────────────────────────────────────────────── */}
      <div className="flex-1 flex items-center justify-center p-4 relative">
        <div className="relative h[440px] w-[280px] rounded-sm overflow-hidden flex items-center justify-center">
          {videoSrc && !loadError ? (
            <video
              key={videoSrc}
              ref={videoRef}
              src={videoSrc}
              className="h-full w-full object-contain"
              onTimeUpdate={handleTimeUpdate}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onError={handleVideoError}
              playsInline
            />
          ) : (
            <div className="flex flex-col items-center gap-4 text-center p-6">
              {loadError ? (
                <>
                  <div className="p-3 rounded-full bg-red-500/10 text-red-500">
                    <RefreshCw className="size-6" />
                  </div>
                  <p className="text-[12px] text-gray-400 max-w-[200px]">{loadError}</p>
                  <button
                    onClick={() => setLoadError(null)}
                    className="text-[11px] text-[#00E5FF] hover:underline"
                  >
                    Retry loading
                  </button>
                </>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="size-12 rounded-full bg-white/5 flex items-center justify-center animate-pulse">
                    <Play className="size-6 text-gray-700" />
                  </div>
                  <p className="text-[11px] text-gray-600">Initializing player...</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Floating Controls Overlay (visible on hover) */}
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-4 px-4 py-2 bg-black/60 backdrop-blur-md rounded-full border border-white/10 opacity-0 hover:opacity-100 transition-opacity">
          <button className="text-white hover:text-[#00E5FF]"><Monitor className="size-4" /></button>
          <button className="text-white hover:text-[#00E5FF]"><Maximize2 className="size-4" /></button>
        </div>
      </div>
    </div>
  );
}
