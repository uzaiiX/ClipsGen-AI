"use client";

import { useEffect, useRef, useState, useCallback, useMemo, type CSSProperties } from "react";
import { useEditorStore, highlightBorderRadiusPx } from "@/store/editorStore";
import type { VideoOverlayText } from "@/lib/editor-state";
import { API_URL, resolveMediaUrl } from "@/lib/api";
import {
  aspectLabel,
  clampPreviewFrame,
  compositionSize,
  fitPreviewFrame,
  inferClipAspect,
  type AspectPair,
} from "@/lib/clip-aspect";
import { Smartphone, Music, ChevronDown, Monitor, RefreshCw, Play, Trash2, ArrowLeftRight, RotateCw, X, RotateCcw, Crop } from "lucide-react";
import { cn } from "@/lib/utils";
import { CropModal } from "./CropModal";

export function VideoPlayer() {
  const {
    clip,
    currentTime,
    setCurrentTime,
    isPlaying,
    setIsPlaying,
    captions,
    activeStyle,
    currentTemplateId,
    overlays,
    textOverlays,
    selectedOverlayId,
    selectedTextOverlayId,
    setSelectedOverlayId,
    setSelectedTextOverlayId,
    updateOverlay,
    updateTextOverlay,
    deleteOverlay,
    deleteTextOverlay,
    trim,
    audio,
    setPreviewWidth,
    setPreviewAspectLabel,
    previewFitNonce,
  } = useEditorStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aspect, setAspect] = useState<AspectPair>(() => inferClipAspect(clip));
  const [previewFrame, setPreviewFrame] = useState({ x: 0, y: 0, scale: 1 });
  const [frameTouched, setFrameTouched] = useState(false);
  const frameDragRef = useRef<{
    type: "move" | "resize";
    corner: "nw" | "ne" | "sw" | "se";
    startX: number;
    startY: number;
    startFrame: { x: number; y: number; scale: number };
    baseW: number;
    baseH: number;
  } | null>(null);

  // Crop overlay reference state
  const [croppingOverlay, setCroppingOverlay] = useState<any | null>(null);

  // Drag-move-rotate canvas states
  const [activeDrag, setActiveDrag] = useState<{
    kind: "image" | "text";
    type: "move" | "resize" | "rotate";
    overlayId: string;
    startX: number;
    startY: number;
    startOverlayX: number;
    startOverlayY: number;
    startOverlayScale: number;
    startOverlayRotation: number;
    centerX: number;
    centerY: number;
    startDist: number;
    startAngle: number;
  } | null>(null);

  const getTextBlockStyle = useCallback((item: VideoOverlayText): CSSProperties => {
    const strokeWidth = item.strokeWidth ?? 0;
    const strokeColor = item.strokeColor ?? "#000000";
    return {
      fontFamily: item.fontFamily,
      fontSize: `${item.fontSize}px`,
      fontWeight: item.fontWeight,
      textTransform: item.textTransform ?? "none",
      color: item.color,
      opacity: item.opacity,
      textShadow: item.textShadow && item.textShadow !== "none" ? item.textShadow : undefined,
      WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px ${strokeColor}` : undefined,
      backgroundColor:
        item.backgroundColor && item.backgroundColor !== "transparent"
          ? item.backgroundColor
          : undefined,
      padding: item.backgroundColor && item.backgroundColor !== "transparent" ? "4px 10px" : undefined,
      borderRadius: item.backgroundColor && item.backgroundColor !== "transparent" ? "6px" : undefined,
      whiteSpace: "pre-wrap",
      textAlign: "center" as const,
      lineHeight: 1.2,
      maxWidth: "220px",
    };
  }, []);

  const videoSrc = clip
    ? clip.cropped_filename
      ? `${API_URL}/downloads/${clip.job_id}/cropped/${clip.cropped_filename}`
      : `${API_URL}/downloads/${clip.job_id}/clips/${clip.video_filename}`
    : null;

  const { width: baseW, height: baseH } = useMemo(() => compositionSize(aspect), [aspect]);

  useEffect(() => {
    setAspect(inferClipAspect(clip));
    setFrameTouched(false);
  }, [clip?.id, clip?.crop_w, clip?.crop_h, clip?.cropped_filename]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const apply = () => {
      const rect = stage.getBoundingClientRect();
      setPreviewFrame((prev) => {
        if (frameTouched) {
          return clampPreviewFrame(prev, rect.width, rect.height, baseW, baseH);
        }
        return fitPreviewFrame(rect.width, rect.height, baseW, baseH);
      });
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [baseW, baseH, frameTouched, videoSrc]);

  // Caption Overlay Calculations
  const getActiveChunk = () => {
    if (!captions || !captions.words || !currentTemplateId) return null;
    const words = captions.words;
    const size = activeStyle.wordsPerLine || 3;

    // Group into chunks of size
    const chunks = [];
    for (let i = 0; i < words.length; i += size) {
      const chunk = words.slice(i, i + size);
      chunks.push(chunk);
    }

    // Prefer the latest chunk that has already started so a 0.4s hold
    // on the previous line cannot keep old words on screen.
    let found: typeof words | null = null;
    for (let j = 0; j < chunks.length; j++) {
      const chunk = chunks[j];
      const start = chunk[0].start;
      const end = chunk[chunk.length - 1].end;
      const nextStart = chunks[j + 1]?.[0]?.start;
      const holdEnd = nextStart != null ? Math.min(end + 0.4, nextStart) : end + 0.4;

      if (currentTime >= start && currentTime <= holdEnd) {
        found = chunk;
      }
    }
    return found;
  };

  const activeChunk = getActiveChunk();

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying && video.paused) {
      if (video.currentTime < trim.start || video.currentTime >= trim.end) {
        video.currentTime = trim.start;
        setCurrentTime(trim.start);
      }
      video.play().catch((err) => {
        console.error("Playback failed:", err);
      });
    } else if (!isPlaying && !video.paused) {
      video.pause();
    }
  }, [isPlaying, trim.start, trim.end, setCurrentTime]);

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

  // Sync background music with video playback
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !audio.musicTrack?.url) return;
    audioEl.src = resolveMediaUrl(audio.musicTrack.url);
    audioEl.load();
  }, [audio.musicTrack?.url]);

  useEffect(() => {
    const el = playerContainerRef.current;
    if (!el) return;
    const apply = () => {
      const w = el.getBoundingClientRect().width;
      if (w && w > 0) setPreviewWidth(w);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [setPreviewWidth, videoSrc]);

  useEffect(() => {
    const video = videoRef.current;
    const audioEl = audioRef.current;
    if (!video || !audioEl || !audio.musicTrack) return;

    const baseVolume = audio.musicTrack.volume;
    const duckMultiplier = audio.ducking && activeChunk ? 0.35 : 1;
    audioEl.volume = Math.min(1, baseVolume * duckMultiplier);

    if (isPlaying) {
      const relTime = Math.max(0, video.currentTime - trim.start);
      if (Math.abs(audioEl.currentTime - relTime) > 0.3) {
        audioEl.currentTime = relTime;
      }
      audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
      audioEl.currentTime = Math.max(0, currentTime - trim.start);
    }
  }, [isPlaying, audio.musicTrack, audio.ducking, activeChunk, trim.start, currentTime]);

  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const t = videoRef.current.currentTime;
    if (t >= trim.end) {
      videoRef.current.pause();
      setCurrentTime(trim.end);
      setIsPlaying(false);
      return;
    }
    if (t < trim.start) {
      videoRef.current.currentTime = trim.start;
      setCurrentTime(trim.start);
      return;
    }
    setCurrentTime(t);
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

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    if (clip?.crop_w && clip?.crop_h) return;
    const next = inferClipAspect(clip, video);
    setAspect((prev) => {
      if (Math.abs(prev.w / prev.h - next.w / next.h) < 0.02) return prev;
      return next;
    });
  };

  const resetPreviewFrame = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    setPreviewFrame(fitPreviewFrame(rect.width, rect.height, baseW, baseH));
    setFrameTouched(false);
  }, [baseW, baseH]);

  useEffect(() => {
    setPreviewAspectLabel(aspectLabel(aspect));
  }, [aspect, setPreviewAspectLabel]);

  const lastFitNonce = useRef(previewFitNonce);
  useEffect(() => {
    if (previewFitNonce === lastFitNonce.current) return;
    lastFitNonce.current = previewFitNonce;
    resetPreviewFrame();
  }, [previewFitNonce, resetPreviewFrame]);

  const startFrameMove = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    frameDragRef.current = {
      type: "move",
      corner: "se",
      startX: e.clientX,
      startY: e.clientY,
      startFrame: { ...previewFrame },
      baseW,
      baseH,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const startFrameResize = (e: React.PointerEvent, corner: "nw" | "ne" | "sw" | "se") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    frameDragRef.current = {
      type: "resize",
      corner,
      startX: e.clientX,
      startY: e.clientY,
      startFrame: { ...previewFrame },
      baseW,
      baseH,
    };
    setFrameTouched(true);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  // Drag handlers — shared for image + text overlays
  const startDrag = (
    e: React.MouseEvent,
    kind: "image" | "text",
    overlay: { id: string; x: number; y: number; scale: number; rotation: number },
    type: "move" | "resize" | "rotate"
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = playerContainerRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (kind === "image") setSelectedOverlayId(overlay.id);
    else setSelectedTextOverlayId(overlay.id);

    const centerX = rect.left + (overlay.x / 100) * rect.width;
    const centerY = rect.top + (overlay.y / 100) * rect.height;
    const startDist =
      type === "resize" ? Math.hypot(e.clientX - centerX, e.clientY - centerY) : 0;
    const startAngle =
      type === "rotate" ? Math.atan2(e.clientY - centerY, e.clientX - centerX) : 0;

    setActiveDrag({
      kind,
      type,
      overlayId: overlay.id,
      startX: e.clientX,
      startY: e.clientY,
      startOverlayX: overlay.x,
      startOverlayY: overlay.y,
      startOverlayScale: overlay.scale ?? 1,
      startOverlayRotation: overlay.rotation,
      centerX,
      centerY,
      startDist,
      startAngle,
    });
  };

  const handleMoveStart = (e: React.MouseEvent, overlay: { id: string; x: number; y: number; scale: number; rotation: number }) =>
    startDrag(e, "image", overlay, "move");
  const handleResizeStart = (e: React.MouseEvent, overlay: { id: string; x: number; y: number; scale: number; rotation: number }) =>
    startDrag(e, "image", overlay, "resize");
  const handleRotateStart = (e: React.MouseEvent, overlay: { id: string; x: number; y: number; scale: number; rotation: number }) =>
    startDrag(e, "image", overlay, "rotate");

  const handleTextMoveStart = (e: React.MouseEvent, item: VideoOverlayText) =>
    startDrag(e, "text", { ...item, scale: item.scale ?? 1 }, "move");
  const handleTextResizeStart = (e: React.MouseEvent, item: VideoOverlayText) =>
    startDrag(e, "text", { ...item, scale: item.scale ?? 1 }, "resize");
  const handleTextRotateStart = (e: React.MouseEvent, item: VideoOverlayText) =>
    startDrag(e, "text", { ...item, scale: item.scale ?? 1 }, "rotate");

  // Pointer drag sync listener
  useEffect(() => {
    if (!activeDrag) return;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = playerContainerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const applyUpdate = (updates: Record<string, number>) => {
        if (activeDrag.kind === "image") {
          updateOverlay(activeDrag.overlayId, updates);
        } else {
          updateTextOverlay(activeDrag.overlayId, updates, { silent: true });
        }
      };

      if (activeDrag.type === "move") {
        const dx = ((e.clientX - activeDrag.startX) / rect.width) * 100;
        const dy = ((e.clientY - activeDrag.startY) / rect.height) * 100;
        const nextX = Math.max(0, Math.min(100, activeDrag.startOverlayX + dx));
        const nextY = Math.max(0, Math.min(100, activeDrag.startOverlayY + dy));
        applyUpdate({ x: nextX, y: nextY });
      } else if (activeDrag.type === "resize") {
        const currentDist = Math.hypot(e.clientX - activeDrag.centerX, e.clientY - activeDrag.centerY);
        const scaleRatio = activeDrag.startDist > 0 ? currentDist / activeDrag.startDist : 1;
        const nextScale = Math.max(0.2, Math.min(4.0, activeDrag.startOverlayScale * scaleRatio));
        applyUpdate({ scale: nextScale });
      } else if (activeDrag.type === "rotate") {
        const currentAngle = Math.atan2(e.clientY - activeDrag.centerY, e.clientX - activeDrag.centerX);
        const deltaAngleDeg = (currentAngle - activeDrag.startAngle) * (180 / Math.PI);
        const nextRotation = (activeDrag.startOverlayRotation + deltaAngleDeg + 360) % 360;
        applyUpdate({ rotation: nextRotation });
      }
    };

    const handlePointerUp = () => {
      setActiveDrag(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [activeDrag, updateOverlay, updateTextOverlay]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = frameDragRef.current;
      const stage = stageRef.current;
      if (!drag || !stage) return;
      const rect = stage.getBoundingClientRect();
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (drag.type === "move") {
        if (Math.hypot(dx, dy) > 3) setFrameTouched(true);
        setPreviewFrame(
          clampPreviewFrame(
            {
              ...drag.startFrame,
              x: drag.startFrame.x + dx,
              y: drag.startFrame.y + dy,
            },
            rect.width,
            rect.height,
            drag.baseW,
            drag.baseH,
          ),
        );
        return;
      }
      const startW = drag.baseW * drag.startFrame.scale;
      const startH = drag.baseH * drag.startFrame.scale;
      let nextW = startW;
      if (drag.corner.includes("e")) nextW = startW + dx;
      if (drag.corner.includes("w")) nextW = startW - dx;
      const nextScale = nextW / drag.baseW;
      let nextX = drag.startFrame.x;
      let nextY = drag.startFrame.y;
      const nextH = drag.baseH * nextScale;
      if (drag.corner.includes("w")) nextX = drag.startFrame.x + (startW - drag.baseW * nextScale);
      if (drag.corner.includes("n")) nextY = drag.startFrame.y + (startH - nextH);
      setPreviewFrame(
        clampPreviewFrame(
          { x: nextX, y: nextY, scale: nextScale },
          rect.width,
          rect.height,
          drag.baseW,
          drag.baseH,
        ),
      );
    };
    const onUp = () => {
      frameDragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  return (
    <div className="flex-1 flex flex-col overflow-hidden relative bg-[#EFF3F5]">
      {/* Hidden audio element for music preview */}
      <audio ref={audioRef} className="hidden" preload="auto" />

      {/* ── Player Area ──────────────────────────────────────────────────── */}
      <div
        ref={stageRef}
        className="flex-1 relative overflow-hidden"
        onMouseDown={() => {
          setSelectedOverlayId(null);
          setSelectedTextOverlayId(null);
        }}
      >
        <div
          className="absolute z-10 group/frame"
          style={{
            left: previewFrame.x,
            top: previewFrame.y,
            width: baseW * previewFrame.scale,
            height: baseH * previewFrame.scale,
            borderRadius: 16,
            overflow: "hidden",
          }}
        >
          <div
            className="absolute top-0 left-0 select-none pointer-events-none"
            style={{
              width: baseW,
              height: baseH,
              transform: `scale(${previewFrame.scale})`,
              transformOrigin: "top left",
            }}
          >
          {/* Real Viewport Border Frame with overflow-hidden */}
          <div
            ref={playerContainerRef}
            className="absolute inset-0 rounded-sm overflow-hidden flex items-center justify-center bg-black shadow-2xl cursor-grab active:cursor-grabbing pointer-events-auto"
            onPointerDown={startFrameMove}
            onMouseDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) {
                setSelectedOverlayId(null);
                setSelectedTextOverlayId(null);
              }
            }}
          >
            {videoSrc && !loadError ? (
              <>
                <video
                  key={videoSrc}
                  ref={videoRef}
                  src={videoSrc}
                  className="h-full w-full object-contain pointer-events-none"
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  onError={handleVideoError}
                  playsInline
                />

                {/* Text overlays — visual layer (clipped) */}
                {textOverlays.map((item) => {
                  const isVisible = currentTime >= item.start && currentTime <= item.end;
                  if (!isVisible) return null;
                  const scale = item.scale ?? 1;
                  return (
                    <div
                      key={`text-visual-${item.id}`}
                      className="absolute origin-center select-none pointer-events-none"
                      style={{
                        left: `${item.x}%`,
                        top: `${item.y}%`,
                        zIndex: 10 + item.zIndex,
                        transform: `translate(-50%, -50%) scale(${scale}) rotate(${item.rotation}deg)`,
                      }}
                    >
                      <div style={getTextBlockStyle(item)}>{item.text}</div>
                    </div>
                  );
                })}

                {/* Image overlays — visual layer (clipped) */}
                {overlays.map((overlay) => {
                  const isVisible = currentTime >= overlay.start && currentTime <= overlay.end;
                  if (!isVisible) return null;

                  return (
                    <div
                      key={`visual-${overlay.id}`}
                      className="absolute origin-center select-none pointer-events-none"
                      style={{
                        left: `${overlay.x}%`,
                        top: `${overlay.y}%`,
                        zIndex: Math.min(overlay.zIndex || 0, 15),
                        opacity: overlay.opacity,
                        transform: `translate(-50%, -50%) scale(${overlay.scale}) rotate(${overlay.rotation}deg) scaleX(${overlay.isFlipped ? -1 : 1})`,
                      }}
                    >
                      <img
                        src={resolveMediaUrl(overlay.url)}
                        alt={overlay.name}
                        className="max-w-[140px] max-h-[140px] object-contain select-none"
                      />
                    </div>
                  );
                })}

                {/* Captions Dynamic Overlay */}
                {activeChunk && (
                  <div
                    className="absolute left-0 right-0 w-full flex justify-center pointer-events-none px-3 select-none"
                    style={{
                      top: `${activeStyle.positionY}%`,
                      transform: "translateY(-50%)",
                      zIndex: 40,
                    }}
                  >
                    <div
                      className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 py-2 px-3 rounded-lg text-center"
                      style={{
                        fontFamily: activeStyle.fontFamily,
                        fontSize: `${activeStyle.fontSize}px`,
                        fontWeight: activeStyle.fontWeight,
                        textTransform: activeStyle.textTransform,
                        backgroundColor: activeStyle.id === "dev-terminal" ? activeStyle.backgroundColor : "transparent",
                        lineHeight: 1.3,
                        width: "100%",
                      }}
                    >
                      {(() => {
                        // Find the active word in the chunk
                        let activeIndex = -1;
                        let maxStart = -1;

                        activeChunk.forEach((wordObj, index) => {
                          if (currentTime >= wordObj.start && wordObj.start > maxStart) {
                            maxStart = wordObj.start;
                            activeIndex = index;
                          }
                        });

                        // Fallback: if playhead is slightly before the first word, default to first word
                        if (activeIndex === -1 && activeChunk.length > 0) {
                          activeIndex = 0;
                        }

                        return activeChunk.map((wordObj, i) => {
                          const isActive = i === activeIndex;

                          const textStrokeStyle = activeStyle.strokeWidth > 0
                            ? { WebkitTextStroke: `${activeStyle.strokeWidth}px ${activeStyle.strokeColor}` }
                            : {};

                          const textShadowStyle = activeStyle.textShadow !== "none"
                            ? { textShadow: activeStyle.textShadow }
                            : {};

                          const isKaraokePill = activeStyle.backgroundColor !== "transparent" && activeStyle.id !== "dev-terminal";

                          const wordStyle: React.CSSProperties = {
                            color: isActive ? activeStyle.color : activeStyle.inactiveColor,
                            transition: "all 0.12s cubic-bezier(0.16, 1, 0.3, 1)",
                            display: "inline-block",
                            padding: isKaraokePill ? "2px 8px" : "0px",
                            borderRadius: highlightBorderRadiusPx(activeStyle),
                            backgroundColor: isActive && isKaraokePill
                              ? activeStyle.backgroundColor
                              : "transparent",
                            ...textStrokeStyle,
                            ...textShadowStyle,
                          };

                          let animClass = "";
                          if (isActive) {
                            if (activeStyle.animation === "pop" || activeStyle.animation === "slide") {
                              animClass = "animate-caption-pop";
                            } else if (activeStyle.animation === "glow") {
                              animClass = "animate-caption-glow";
                            }
                          }

                          return (
                            <span
                              key={i}
                              className={cn("origin-center", animClass)}
                              style={wordStyle}
                            >
                              {wordObj.word}
                            </span>
                          );
                        });
                      })()}
                    </div>
                  </div>
                )}
              </>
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

          {/* ── Interactive Controls Layer (UNCLIPPED - rendered inside parent frame) ── */}
          {videoSrc && !loadError && overlays.map((overlay) => {
            const isVisible = currentTime >= overlay.start && currentTime <= overlay.end;
            if (!isVisible) return null;

            const isSelected = selectedOverlayId === overlay.id;

            return (
              <div
                key={`controls-${overlay.id}`}
                className={cn(
                  "absolute origin-center select-none pointer-events-auto",
                  isSelected ? "z-50" : "z-20 cursor-pointer"
                )}
                style={{
                  left: `${overlay.x}%`,
                  top: `${overlay.y}%`,
                  zIndex: isSelected ? 50 : 20 + (overlay.zIndex || 0),
                  transform: `translate(-50%, -50%) scale(${overlay.scale}) rotate(${overlay.rotation}deg)`,
                }}
                onMouseDown={(e) => handleMoveStart(e, overlay)}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {/* Bounding Box Outline */}
                <div
                  className={cn(
                    "relative flex items-center justify-center p-[2px] transition-all",
                    isSelected ? "ring-2 ring-[#00E5FF] cursor-move shadow-[0_0_15px_rgba(0,229,255,0.4)]" : "hover:ring-1 hover:ring-white/40"
                  )}
                >
                  {/* Corner Handles (only when selected) */}
                  {isSelected && (
                    <>
                      {/* Top-Left handle */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, overlay)}
                        className="absolute -top-1.5 -left-1.5 size-3 bg-white border-2 border-[#00E5FF] rounded-full z-50 cursor-nwse-resize shadow-md hover:scale-125 transition-transform"
                      />
                      {/* Top-Right handle */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, overlay)}
                        className="absolute -top-1.5 -right-1.5 size-3 bg-white border-2 border-[#00E5FF] rounded-full z-50 cursor-nesw-resize shadow-md hover:scale-125 transition-transform"
                      />
                      {/* Bottom-Left handle */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, overlay)}
                        className="absolute -bottom-1.5 -left-1.5 size-3 bg-white border-2 border-[#00E5FF] rounded-full z-50 cursor-nesw-resize shadow-md hover:scale-125 transition-transform"
                      />
                      {/* Bottom-Right handle */}
                      <div
                        onMouseDown={(e) => handleResizeStart(e, overlay)}
                        className="absolute -bottom-1.5 -right-1.5 size-3 bg-white border-2 border-[#00E5FF] rounded-full z-50 cursor-nwse-resize shadow-md hover:scale-125 transition-transform"
                      />
                      {/* Rotation Anchor Handle */}
                      <div className="absolute -bottom-7 left-1/2 -translate-x-1/2 flex flex-col items-center z-50 pointer-events-auto">
                        <div className="w-[1.5px] h-3.5 bg-[#00E5FF]" />
                        <div
                          onMouseDown={(e) => handleRotateStart(e, overlay)}
                          className="size-4 bg-white border-2 border-[#00E5FF] rounded-full flex items-center justify-center cursor-alias shadow-md hover:scale-110 active:scale-95 transition-all"
                          title="Drag to Rotate"
                        >
                          <RotateCw className="size-2.5 text-black stroke-[3.5px]" />
                        </div>
                      </div>
                    </>
                  )}

                  {/* Duplicate Invisible Image for Pixel-Perfect Boundary Sizing */}
                  <img
                    src={resolveMediaUrl(overlay.url)}
                    alt=""
                    className="max-w-[140px] max-h-[140px] object-contain invisible pointer-events-none select-none"
                  />
                </div>
              </div>
            );
          })}

          {/* ── Text overlay interactive controls (same canvas UX as images) ── */}
          {videoSrc && !loadError && textOverlays.map((item) => {
            const isVisible = currentTime >= item.start && currentTime <= item.end;
            if (!isVisible) return null;
            const isSelected = selectedTextOverlayId === item.id;
            const scale = item.scale ?? 1;

            return (
              <div
                key={`text-controls-${item.id}`}
                className={cn(
                  "absolute origin-center select-none pointer-events-auto",
                  isSelected ? "z-50" : "z-20 cursor-pointer"
                )}
                style={{
                  left: `${item.x}%`,
                  top: `${item.y}%`,
                  zIndex: isSelected ? 50 : 25 + item.zIndex,
                  transform: `translate(-50%, -50%) scale(${scale}) rotate(${item.rotation}deg)`,
                }}
                onMouseDown={(e) => handleTextMoveStart(e, item)}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div
                  className={cn(
                    "relative flex items-center justify-center p-1 min-w-[60px] min-h-[28px] transition-all",
                    isSelected
                      ? "ring-2 ring-amber-400 cursor-move shadow-[0_0_15px_rgba(251,191,36,0.4)]"
                      : "hover:ring-1 hover:ring-white/40"
                  )}
                >
                  {isSelected && (
                    <>
                      <div
                        onMouseDown={(e) => handleTextResizeStart(e, item)}
                        className="absolute -top-1.5 -left-1.5 size-3 bg-white border-2 border-amber-400 rounded-full z-50 cursor-nwse-resize shadow-md"
                      />
                      <div
                        onMouseDown={(e) => handleTextResizeStart(e, item)}
                        className="absolute -top-1.5 -right-1.5 size-3 bg-white border-2 border-amber-400 rounded-full z-50 cursor-nesw-resize shadow-md"
                      />
                      <div
                        onMouseDown={(e) => handleTextResizeStart(e, item)}
                        className="absolute -bottom-1.5 -left-1.5 size-3 bg-white border-2 border-amber-400 rounded-full z-50 cursor-nesw-resize shadow-md"
                      />
                      <div
                        onMouseDown={(e) => handleTextResizeStart(e, item)}
                        className="absolute -bottom-1.5 -right-1.5 size-3 bg-white border-2 border-amber-400 rounded-full z-50 cursor-nwse-resize shadow-md"
                      />
                      <div className="absolute -bottom-7 left-1/2 -translate-x-1/2 flex flex-col items-center z-50 pointer-events-auto">
                        <div className="w-px h-3.5 bg-amber-400" />
                        <div
                          onMouseDown={(e) => handleTextRotateStart(e, item)}
                          className="size-4 bg-white border-2 border-amber-400 rounded-full flex items-center justify-center cursor-alias shadow-md"
                          title="Drag to Rotate"
                        >
                          <RotateCw className="size-2.5 text-black stroke-[3.5px]" />
                        </div>
                      </div>
                    </>
                  )}
                  <div
                    className="invisible pointer-events-none px-2"
                    style={getTextBlockStyle(item)}
                  >
                    {item.text}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Text overlay floating toolbar */}
          {videoSrc && !loadError && textOverlays.map((item) => {
            const isVisible = currentTime >= item.start && currentTime <= item.end;
            if (!isVisible || selectedTextOverlayId !== item.id) return null;
            const idealTopPx = (item.y / 100) * baseH - 48;
            const clampedTopPx = Math.max(16, Math.min(idealTopPx, baseH - 40));

            return (
              <div
                key={`text-toolbar-${item.id}`}
                className="absolute flex items-center gap-2 px-3 py-2 bg-black/90 backdrop-blur-md rounded-full border border-white/10 shadow-2xl z-[99] text-white select-none pointer-events-auto"
                style={{
                  left: `${item.x}%`,
                  top: `${clampedTopPx}px`,
                  transform: "translate(-50%, -50%)",
                }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-gray-400 font-semibold">Op:</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={item.opacity}
                    onChange={(e) =>
                      updateTextOverlay(item.id, { opacity: parseFloat(e.target.value) })
                    }
                    className="w-16 h-1 accent-amber-400 bg-white/20 rounded-lg cursor-pointer"
                  />
                </div>
                <button
                  onClick={() => deleteTextOverlay(item.id)}
                  className="p-1 hover:bg-red-500/20 rounded text-gray-300 hover:text-red-500 border-l border-white/15 pl-2 cursor-pointer"
                  title="Remove Text"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            );
          })}

          {/* ── Dynamic scale-invariant controls toolbar floating safely above the overlay box ── */}
          {videoSrc && !loadError && overlays.map((overlay) => {
            const isVisible = currentTime >= overlay.start && currentTime <= overlay.end;
            if (!isVisible || selectedOverlayId !== overlay.id) return null;

            // Calculate safe position above the active bounding box
            const halfHeightPx = (140 * overlay.scale) / 2;
            const idealTopPx = (overlay.y / 100) * baseH - halfHeightPx - 32;
            const clampedTopPx = Math.max(16, Math.min(idealTopPx, baseH - 40));

            return (
              <div
                key={`toolbar-${overlay.id}`}
                className="absolute flex items-center gap-2 px-3 py-2 bg-black/90 backdrop-blur-md rounded-full border border-white/10 shadow-2xl z-[99] text-white select-none pointer-events-auto transition-all duration-75 animate-in fade-in zoom-in-95 duration-150"
                style={{
                  left: `${overlay.x}%`,
                  top: `${clampedTopPx}px`,
                  transform: "translate(-50%, -50%)",
                }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {/* Crop Button */}
                <button
                  onClick={() => setCroppingOverlay(overlay)}
                  className="p-1 hover:bg-white/10 rounded text-gray-300 hover:text-[#00E5FF] cursor-pointer transition-colors"
                  title="Crop Image"
                >
                  <Crop className="size-4" />
                </button>

                {/* Opacity slider */}
                <div className="flex items-center gap-1 border-l border-white/15 pl-2">
                  <span className="text-[10px] text-gray-400 select-none font-semibold">Op:</span>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={overlay.opacity}
                    onChange={(e) => updateOverlay(overlay.id, { opacity: parseFloat(e.target.value) })}
                    className="w-16 h-1 accent-[#00E5FF] bg-white/20 rounded-lg cursor-pointer"
                    title="Overlay Opacity"
                  />
                </div>



                {/* Delete overlay */}
                <button
                  onClick={() => deleteOverlay(overlay.id)}
                  className="p-1 hover:bg-red-500/20 rounded text-gray-300 hover:text-red-500 border-l border-white/15 pl-2 cursor-pointer transition-colors"
                  title="Remove Overlay"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            );
          })}
          </div>

          {(["nw", "ne", "sw", "se"] as const).map((corner) => (
            <div
              key={corner}
              role="separator"
              aria-label={`Resize preview ${corner}`}
              className={cn(
                "absolute z-30 size-5 bg-transparent",
                corner === "nw" && "top-0 left-0 cursor-nwse-resize",
                corner === "ne" && "top-0 right-0 cursor-nesw-resize",
                corner === "sw" && "bottom-0 left-0 cursor-nesw-resize",
                corner === "se" && "bottom-0 right-0 cursor-nwse-resize",
              )}
              onPointerDown={(e) => startFrameResize(e, corner)}
              onMouseDown={(e) => e.stopPropagation()}
            />
          ))}
        </div>
      </div>

      {/* ── CapCut Style Image Cropping Modal ─────────────────────────────── */}
      {croppingOverlay && (
        <CropModal
          overlay={croppingOverlay}
          onClose={() => setCroppingOverlay(null)}
          onApply={(croppedUrl) => {
            updateOverlay(croppingOverlay.id, { url: croppedUrl });
            setCroppingOverlay(null);
          }}
        />
      )}
    </div>
  );
}

const cropImageClientSide = (
  imageUrl: string,
  cropPercent: { x: number; y: number; w: number; h: number },
  rotation: number
): Promise<string> => {
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject("No canvas context");

      // Calculate pixel crop coordinates from percentages
      const srcX = (cropPercent.x / 100) * img.naturalWidth;
      const srcY = (cropPercent.y / 100) * img.naturalHeight;
      const srcW = (cropPercent.w / 100) * img.naturalWidth;
      const srcH = (cropPercent.h / 100) * img.naturalHeight;

      // Base dimension is the crop area
      canvas.width = srcW;
      canvas.height = srcH;

      if (rotation !== 0) {
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.drawImage(
          img,
          srcX,
          srcY,
          srcW,
          srcH,
          -canvas.width / 2,
          -canvas.height / 2,
          canvas.width,
          canvas.height
        );
      } else {
        ctx.drawImage(
          img,
          srcX,
          srcY,
          srcW,
          srcH,
          0,
          0,
          canvas.width,
          canvas.height
        );
      }

      resolve(canvas.toDataURL());
    };
    img.onerror = () => reject("Failed to load image");
    img.src = imageUrl;
  });
};
