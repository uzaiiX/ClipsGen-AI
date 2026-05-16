"use client";

import { useEditorStore } from "@/store/editorStore";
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
  Film
} from "lucide-react";
import { cn } from "@/lib/utils";

export function Timeline() {
  const { clip, captions, currentTime, isPlaying, setIsPlaying, setCurrentTime } = useEditorStore();

  const duration = clip?.duration || 0;
  const pixelsPerSecond = 50; // Zoom level
  const totalWidth = duration * pixelsPerSecond;
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const newTime = (x / rect.width) * duration;
    setCurrentTime(newTime);
  };

  return (
    <div className="h-[220px] shrink-0 flex flex-col">
      {/* ── Toolbar ────────────────────────────────────────────────────────── */}
      <div className="h-10 px-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1  rounded-md p-1">
            <button className="p-1 rounded transition-colors"><Scissors className="size-4" /></button>
            <button className="p-1 rounded transition-colors"><Split className="size-4" /></button>
            <button className="p-1 rounded transition-colors"><Trash2 className="size-4" /></button>
          </div>
          <div className="w-[1px] h-4" />
          <div className="flex items-center gap-4 text-[12px] text-gray-400">
            <button className="flex items-center gap-1"><Undo2 className="size-4" /></button>
            <button className="flex items-center gap-1"><Redo2 className="size-4" /></button>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="size-8 flex items-center justify-center rounded-full bg-white text-black hover:bg-gray-200 transition-colors"
            >
              {isPlaying ? <Pause className="size-4" /> : <Play className="size-4 ml-0.5" />}
            </button>
            <div className="text-[12px] font-mono">
              <span className="text-white">{formatTime(currentTime)}</span>
              <span className="text-gray-500 ml-1">/ {formatTime(duration)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Mic className="size-4 text-gray-400" />
            <Search className="size-4 text-gray-400" />
            <div className="w-24 h-1 bg-white/10 rounded-full relative">
              <div className="absolute top-1/2 left-1/2 -translate-y-1/2 -translate-x-1/2 size-2 bg-white rounded-full" />
            </div>
          </div>
        </div>
      </div>

      {/* ── Timeline Tracks ───────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Labels */}
        <div className="w-[120px] shrink-0 border-r border-white/5 flex flex-col">
          <div className="h-8 border-b border-white/5" /> {/* Time ruler spacer */}
          <div className="flex-1 overflow-y-auto scrollbar-hide">
            <div className="h-10 flex items-center gap-2 px-3 border-b border-white/5 bg-white/[0.02]">
              <Type className="size-3 text-[#00E5FF]" />
              <span className="text-[10px] text-gray-400">Captions</span>
              <div className="flex-1" />
              <Eye className="size-3 text-gray-600" />
              <Lock className="size-3 text-gray-600" />
            </div>
            <div className="h-12 flex items-center gap-2 px-3 border-b border-white/5 bg-white/[0.04]">
              <Film className="size-3 text-purple-400" />
              <span className="text-[10px] text-gray-400">Video</span>
              <div className="flex-1" />
              <VolumeX className="size-3 text-gray-600" />
              <Lock className="size-3 text-gray-600" />
            </div>
          </div>
        </div>

        {/* Right Scrolling Area */}
        <div className="flex-1 relative overflow-hidden flex flex-col">
          {/* Time Ruler */}
          <div className="h-8 border-b border-white/5 relative flex items-end">
            {Array.from({ length: Math.ceil(duration) + 1 }).map((_, i) => (
              <div
                key={i}
                className="absolute bottom-0 flex flex-col items-center"
                style={{ left: `${i * pixelsPerSecond}px` }}
              >
                <span className="text-[9px] text-foreground mb-1">{formatTime(i)}</span>
                <div className="h-2 w-[1px] bg-foreground" />
              </div>
            ))}
          </div>

          {/* Tracks Container */}
          <div
            className="flex-1 relative overflow-x-auto scrollbar-hide"
            onClick={handleTimelineClick}
          >
            <div style={{ width: `${totalWidth}px` }} className="relative h-full">
              {/* Captions Track */}
              <div className="h-10 relative border-b border-white/5 mt-1">
                {captions?.words.map((word, i) => (
                  <div
                    key={i}
                    className={cn(
                      "absolute top-1 bottom-1 rounded-sm flex items-center px-1 text-[9px] font-medium truncate",
                      currentTime >= word.start && currentTime <= word.end
                        ? "bg-[#00E5FF] text-foreground shadow-[0_0_10px_rgba(0,229,255,0.3)]"
                        : "bg-orange-500/80 text-foreground"
                    )}
                    style={{
                      left: `${word.start * pixelsPerSecond}px`,
                      width: `${(word.end - word.start) * pixelsPerSecond}px`
                    }}
                  >
                    {word.word}
                  </div>
                ))}
              </div>

              {/* Video Track */}
              <div className="h-12 relative border-b border-white/5 flex items-center">
                {/* Filmstrip simulation */}
                {Array.from({ length: Math.ceil(duration / 2) }).map((_, i) => (
                  <div key={i} className="h-full aspect-square border-r border-white/5 bg-gray-800/50 flex items-center justify-center">
                    <Film className="size-4 text-white/5" />
                  </div>
                ))}
              </div>

              {/* Playhead */}
              <div
                className="absolute top-[-32px] bottom-0 w-[2px] bg-foreground/50 z-20 pointer-events-none"
                style={{ left: `${currentTime * pixelsPerSecond}px` }}
              >
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[10px] h-[12px] bg-white rounded-b-sm" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
