"use client";

import { useEditorStore } from "@/store/editorStore";
import { useState, useRef, useEffect } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Plus,
  Mic,
  Layers,
  Scissors,
  Split,
  Search,
  Type,
  Lock,
  Eye,
  VolumeX,
  Undo2,
  Redo2,
  Trash2,
  Film,
  ZoomIn,
  ZoomOut,
  TableColumnsSplit
} from "lucide-react";
import { cn } from "@/lib/utils";

export function Timeline() {
  const { clip, captions, currentTime, isPlaying, setIsPlaying, setCurrentTime } = useEditorStore();

  const [zoomLevel, setZoomLevel] = useState(50); // pixels per second
  const scrollRef = useRef<HTMLDivElement>(null);

  const duration = clip?.duration || 60; // fallback to 60 if null for testing
  const pixelsPerSecond = zoomLevel;
  const totalWidth = duration * pixelsPerSecond;

  // Auto-scroll timeline when playing
  useEffect(() => {
    if (isPlaying && scrollRef.current) {
      const playheadX = currentTime * pixelsPerSecond;
      const container = scrollRef.current;
      const padding = 100; // pixels before edge to trigger scroll

      if (playheadX > container.scrollLeft + container.clientWidth - padding) {
        // Direct scrollLeft assignment bypasses smooth scroll animation queue to prevent locking at 60fps
        container.scrollLeft = playheadX - container.clientWidth / 2;
      } else if (playheadX < container.scrollLeft) {
        container.scrollLeft = Math.max(0, playheadX - padding);
      }
    }
  }, [currentTime, isPlaying, pixelsPerSecond]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const isDraggingRef = useRef(false);

  const handleStartScrubbing = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return; // Only left click
    isDraggingRef.current = true;

    const updateTimeFromEvent = (clientX: number) => {
      const container = scrollRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      // Calculate coordinates relative to the scroll container's viewport, then adjust for scrollLeft
      const x = clientX - rect.left + container.scrollLeft;
      const newTime = Math.max(0, Math.min(x / pixelsPerSecond, duration));
      setCurrentTime(newTime);
    };

    // Scrub immediately on mouse down
    updateTimeFromEvent(e.clientX);

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current) return;
      updateTimeFromEvent(moveEvent.clientX);
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  return (
    <div className="h-[230px] shrink-0 flex flex-col bg-white border-t border-gray-200">
      {/* ── Toolbar ────────────────────────────────────────────────────────── */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-gray-100 bg-[#f8f9fa]">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1">
            <button className="p-1.5 transition-colors" title="Split"><TableColumnsSplit className="size-4" /></button>
            <button className="p-1.5 transition-colors text-gray-400" title="Delete"><Trash2 className="size-4" /></button>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="size-9 flex items-center justify-center rounded-full bg-black text-white cursor-pointer transition-transform hover:scale-105 active:scale-95"
            >
              {isPlaying ? <Pause className="size-4" /> : <Play className="size-4 ml-0.5" />}
            </button>
            <div className="text-[13px] font-mono">
              <span className=" font-medium">{formatTime(currentTime)}</span>
              <span className="text-black mx-1">/</span>
              <span className="text-gray-400">{formatTime(duration)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setZoomLevel(Math.max(10, zoomLevel - 10))}
              className="p-1.5 hover:bg-primary/70 cursor-pointer rounded transition-colors"
              title="Zoom Out"
            >
              <ZoomOut className="size-4" />
            </button>
            <div className="w-12 text-center text-[11px] font-mono text-gray-500 select-none">
              {Math.round((zoomLevel / 50) * 100)}%
            </div>
            <button
              onClick={() => setZoomLevel(Math.min(200, zoomLevel + 10))}
              className="p-1.5 hover:bg-primary/70 cursor-pointer rounded transition-colors"
              title="Zoom In"
            >
              <ZoomIn className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Timeline Tracks ───────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Labels */}
        <div className="w-14 shrink-0 flex flex-col z-10 border-r border-gray-200 bg-[#f8f9fa]">
          <div className="h-8 border-b border-gray-200" /> {/* Time ruler spacer */}
          <div className="flex-1 overflow-y-auto scrollbar-hide py-2 space-y-1">
            <div className="h-16 flex flex-col justify-center gap-1">
              <div className="flex items-center justify-around">
                <div className="flex items-center gap-2">
                  <Type className="size-3.5 text-purple-400" />
                </div>
                <div className="flex items-center gap-1.5">
                  <Eye className="size-6 text-gray-500 hover:bg-gray-300 p-1 rounded cursor-pointer" />
                </div>
              </div>
            </div>
            <div className="h-16 flex flex-col justify-center gap-1 ">
              <div className="flex items-center justify-around">
                <div className="flex items-center gap-2">
                  <Film className="size-3.5 text-purple-400" />
                </div>
                <div className="flex items-center gap-1.5">
                  <Volume2 className="size-6 text-gray-500 hover:bg-gray-300 p-1 rounded cursor-pointer" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Scrolling Area */}
        <div
          className="flex-1 relative overflow-x-auto overflow-y-hidden no-scrollbar bg-[#fcfcfd]"
          ref={scrollRef}
          style={{
            backgroundImage: "linear-gradient(to right, rgba(0,0,0,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.03) 1px, transparent 1px)",
            backgroundSize: "20px 20px"
          }}
        >
          <div style={{ width: `${Math.max(totalWidth, 100)}px` }} className="relative h-full flex flex-col min-w-full">

            {/* Time Ruler */}
            <div
              className="h-10 border-b border-gray-200 relative flex items-end shrink-0 bg-gray-50/90 backdrop-blur-sm sticky top-0 z-20 select-none"
              onMouseDown={handleStartScrubbing}
              style={{ cursor: 'ew-resize' }}
            >
              {Array.from({ length: Math.ceil(duration) + 1 }).map((_, i) => (
                <div
                  key={i}
                  className="absolute bottom-0 flex flex-col items-center"
                  style={{ left: `${i * pixelsPerSecond}px`, transform: 'translateX(-50%)' }}
                >
                  <span className="text-[10px] text-gray-500 mb-1.5 font-mono select-none">{formatTime(i)}</span>
                  <div className="h-2 w-[1px] bg-gray-300" />
                </div>
              ))}
              {/* Minor ticks (half seconds if zoomed in enough) */}
              {pixelsPerSecond >= 80 && Array.from({ length: Math.ceil(duration) * 2 }).map((_, i) => {
                if (i % 2 === 0) return null; // Skip full seconds
                return (
                  <div
                    key={`minor-${i}`}
                    className="absolute bottom-0 h-1 w-[1px] bg-gray-200"
                    style={{ left: `${(i / 2) * pixelsPerSecond}px`, transform: 'translateX(-50%)' }}
                  />
                )
              })}
            </div>

            {/* Tracks Container */}
            <div className="flex-1 relative py-2 space-y-1">
              {/* Captions Track */}
              <div className="h-14 relative group">
                {/* Track background */}
                <div className="absolute inset-0 bg-gray-500/2 group-hover:bg-gray-500/4 transition-colors border-b border-gray-100" />

                {captions?.words.map((word, i) => {
                  const isActive = currentTime >= word.start && currentTime <= word.end;
                  return (
                    <div
                      key={i}
                      className={cn(
                        "absolute top-1.5 bottom-1.5 rounded-md flex items-center justify-center px-1.5 text-[11px] font-medium truncate transition-all cursor-pointer border",
                        isActive
                          ? "bg-[#00E5FF] text-black border-[#00E5FF] shadow-[0_0_12px_rgba(0,229,255,0.4)] scale-105 z-10"
                          : "bg-white text-gray-700 border-gray-200 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-900"
                      )}
                      style={{
                        left: `${word.start * pixelsPerSecond}px`,
                        width: `${Math.max((word.end - word.start) * pixelsPerSecond, 4)}px`
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCurrentTime(word.start);
                      }}
                    >
                      <span className="truncate w-full text-center">{word.word}</span>
                    </div>
                  );
                })}
              </div>

              {/* Video Track */}
              <div className="h-16 relative group">
                <div className="absolute inset-0 bg-purple-500/5 group-hover:bg-purple-500/10 transition-colors" />
                <div
                  className="absolute top-1 bottom-1 rounded-md bg-accent-foreground/90 overflow-hidden flex items-center"
                  style={{ left: 0, width: `${totalWidth}px` }}
                >
                  {/* Filmstrip simulation based on width */}
                  {Array.from({ length: Math.ceil(totalWidth / 64) }).map((_, i) => (
                    <div key={i} className="h-full w-16 shrink-0 border-r border-purple-500/10 bg-purple-500/4 flex items-center justify-center opacity-80">
                      <Film className="size-5 text-purple-400/20" />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Playhead */}
            <div
              className="absolute top-0 bottom-0 left-0 w-[1px] bg-[#00E5FF] z-30 pointer-events-none shadow-[0_0_10px_rgba(0,229,255,0.5)]"
              style={{
                transform: `translate3d(${currentTime * pixelsPerSecond}px, 0, 0)`,
                willChange: "transform"
              }}
            >
              <div
                className="absolute top-0 left-1/2 -translate-x-1/2 w-4 h-4 bg-[#00E5FF] rounded-b-md flex items-center justify-center pointer-events-auto cursor-ew-resize hover:scale-110 active:scale-125 transition-transform shadow-[0_2px_5px_rgba(0,0,0,0.3)] border border-white/20"
                onMouseDown={handleStartScrubbing}
              >
                <div className="w-0.5 h-2 bg-black/40 rounded-full" />
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
