"use client";

import { useEffect, useRef, useState } from "react";
import { useEditorStore } from "@/store/editorStore";
import { API_URL } from "@/lib/api";
import { Smartphone, Music, ChevronDown, Monitor, Maximize2, RefreshCw, Play, Trash2, ArrowLeftRight, RotateCw, X, RotateCcw, Crop } from "lucide-react";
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
    selectedOverlayId,
    setSelectedOverlayId,
    updateOverlay,
    deleteOverlay
  } = useEditorStore();

  const videoRef = useRef<HTMLVideoElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Crop overlay reference state
  const [croppingOverlay, setCroppingOverlay] = useState<any | null>(null);

  // Drag-move-rotate canvas states
  const [activeDrag, setActiveDrag] = useState<{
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

  const videoSrc = clip
    ? clip.cropped_filename
      ? `${API_URL}/downloads/${clip.job_id}/cropped/${clip.cropped_filename}`
      : `${API_URL}/downloads/${clip.job_id}/clips/${clip.video_filename}`
    : null;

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

    // Find the chunk where currentTime lies between start of first word and end of last word
    for (let j = 0; j < chunks.length; j++) {
      const chunk = chunks[j];
      const start = chunk[0].start;
      const end = chunk[chunk.length - 1].end;

      // Keep displaying the chunk slightly after it ends (0.4s buffer) so there's no quick flashing between silence
      if (currentTime >= start && currentTime <= end + 0.4) {
        return chunk;
      }
    }
    return null;
  };

  const activeChunk = getActiveChunk();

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

  // Drag and manipulation event handlers
  const handleMoveStart = (e: React.MouseEvent, overlay: any) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = playerContainerRef.current?.getBoundingClientRect();
    if (!rect) return;

    setSelectedOverlayId(overlay.id);

    const centerX = rect.left + (overlay.x / 100) * rect.width;
    const centerY = rect.top + (overlay.y / 100) * rect.height;

    setActiveDrag({
      type: "move",
      overlayId: overlay.id,
      startX: e.clientX,
      startY: e.clientY,
      startOverlayX: overlay.x,
      startOverlayY: overlay.y,
      startOverlayScale: overlay.scale,
      startOverlayRotation: overlay.rotation,
      centerX,
      centerY,
      startDist: 0,
      startAngle: 0
    });
  };

  const handleResizeStart = (e: React.MouseEvent, overlay: any) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = playerContainerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const centerX = rect.left + (overlay.x / 100) * rect.width;
    const centerY = rect.top + (overlay.y / 100) * rect.height;
    const startDist = Math.hypot(e.clientX - centerX, e.clientY - centerY);

    setActiveDrag({
      type: "resize",
      overlayId: overlay.id,
      startX: e.clientX,
      startY: e.clientY,
      startOverlayX: overlay.x,
      startOverlayY: overlay.y,
      startOverlayScale: overlay.scale,
      startOverlayRotation: overlay.rotation,
      centerX,
      centerY,
      startDist,
      startAngle: 0
    });
  };

  const handleRotateStart = (e: React.MouseEvent, overlay: any) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = playerContainerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const centerX = rect.left + (overlay.x / 100) * rect.width;
    const centerY = rect.top + (overlay.y / 100) * rect.height;
    const startAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX);

    setActiveDrag({
      type: "rotate",
      overlayId: overlay.id,
      startX: e.clientX,
      startY: e.clientY,
      startOverlayX: overlay.x,
      startOverlayY: overlay.y,
      startOverlayScale: overlay.scale,
      startOverlayRotation: overlay.rotation,
      centerX,
      centerY,
      startDist: 0,
      startAngle
    });
  };

  // Pointer drag sync listener
  useEffect(() => {
    if (!activeDrag) return;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = playerContainerRef.current?.getBoundingClientRect();
      if (!rect) return;

      if (activeDrag.type === "move") {
        const dx = ((e.clientX - activeDrag.startX) / rect.width) * 100;
        const dy = ((e.clientY - activeDrag.startY) / rect.height) * 100;
        const nextX = Math.max(0, Math.min(100, activeDrag.startOverlayX + dx));
        const nextY = Math.max(0, Math.min(100, activeDrag.startOverlayY + dy));
        updateOverlay(activeDrag.overlayId, { x: nextX, y: nextY });
      } else if (activeDrag.type === "resize") {
        const currentDist = Math.hypot(e.clientX - activeDrag.centerX, e.clientY - activeDrag.centerY);
        const scaleRatio = activeDrag.startDist > 0 ? currentDist / activeDrag.startDist : 1;
        const nextScale = Math.max(0.15, Math.min(4.0, activeDrag.startOverlayScale * scaleRatio));
        updateOverlay(activeDrag.overlayId, { scale: nextScale });
      } else if (activeDrag.type === "rotate") {
        const currentAngle = Math.atan2(e.clientY - activeDrag.centerY, e.clientX - activeDrag.centerX);
        const deltaAngleDeg = (currentAngle - activeDrag.startAngle) * (180 / Math.PI);
        const nextRotation = (activeDrag.startOverlayRotation + deltaAngleDeg + 360) % 360;
        updateOverlay(activeDrag.overlayId, { rotation: nextRotation });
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
  }, [activeDrag, updateOverlay]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden relative bg-[#EFF3F5]">

      {/* ── Player Area ──────────────────────────────────────────────────── */}
      <div
        className="flex-1 flex items-center justify-center p-4 relative"
        onMouseDown={() => setSelectedOverlayId(null)}
      >
        <div className="relative w-[260px] h-[460px] flex items-center justify-center select-none z-[10]">
          {/* Real Viewport Border Frame with overflow-hidden */}
          <div
            ref={playerContainerRef}
            className="absolute inset-0 rounded-sm overflow-hidden flex items-center justify-center bg-black shadow-2xl border border-white/5"
            onMouseDown={(e) => {
              // Prevent deselection when clicking inside player container
              if (e.target === e.currentTarget) {
                setSelectedOverlayId(null);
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
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  onError={handleVideoError}
                  playsInline
                />

                {/* Overlays Custom Canvas Layer (Visual rendering only - clipped inside viewport!) */}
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
                        zIndex: overlay.zIndex,
                        opacity: overlay.opacity,
                        transform: `translate(-50%, -50%) scale(${overlay.scale}) rotate(${overlay.rotation}deg) scaleX(${overlay.isFlipped ? -1 : 1})`,
                      }}
                    >
                      <img
                        src={overlay.url}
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
                      zIndex: 10,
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
                            borderRadius: "6px",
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
                    src={overlay.url}
                    alt=""
                    className="max-w-[140px] max-h-[140px] object-contain invisible pointer-events-none select-none"
                  />
                </div>
              </div>
            );
          })}

          {/* ── Dynamic scale-invariant controls toolbar floating safely above the overlay box ── */}
          {videoSrc && !loadError && overlays.map((overlay) => {
            const isVisible = currentTime >= overlay.start && currentTime <= overlay.end;
            if (!isVisible || selectedOverlayId !== overlay.id) return null;

            // Calculate safe position above the active bounding box
            const halfHeightPx = (140 * overlay.scale) / 2;
            const idealTopPx = (overlay.y / 100) * 460 - halfHeightPx - 32;
            // Clamp top position so it never flows off the top/bottom boundary
            const clampedTopPx = Math.max(16, Math.min(idealTopPx, 420));

            return (
              <div
                key={`toolbar-${overlay.id}`}
                className="absolute flex items-center gap-2 px-3 py-2 bg-black/90 backdrop-blur-md rounded-full border border-white/10 shadow-2xl z-[99] text-white select-none transition-all duration-75 animate-in fade-in zoom-in-95 duration-150"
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

        {/* Floating Controls Overlay (visible on hover) */}
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-4 px-4 py-2 bg-black/60 backdrop-blur-md rounded-full border border-white/10 opacity-0 hover:opacity-100 transition-opacity">
          <button className="text-white hover:text-[#00E5FF]"><Monitor className="size-4" /></button>
          <button className="text-white hover:text-[#00E5FF]"><Maximize2 className="size-4" /></button>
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
