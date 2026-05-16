"use client";

import { useEffect, useRef, useState, Fragment } from "react";
import { useEditorStore } from "@/store/editorStore";
import { cn } from "@/lib/utils";
import {
  Type,
  Keyboard,
  Music2,
  Upload,
  Download,
  Languages,
  Trash2,
  Play,
  Pencil
} from "lucide-react";

export function CaptionsTab() {
  const { captions, currentTime, setCurrentTime, updateWord } = useEditorStore();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useState<"paragraph" | "timestamp">("paragraph");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const editInputRef = useRef<HTMLInputElement>(null);

  const activeWordIndex = captions?.words.findIndex(
    (w) => currentTime >= w.start && currentTime <= w.end
  );

  useEffect(() => {
    if (activeWordIndex !== undefined && activeWordIndex >= 0 && editingIndex === null) {
      const activeEl = document.getElementById(`word-${activeWordIndex}`);
      if (activeEl && scrollRef.current) {
        activeEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [activeWordIndex, editingIndex, viewMode]);

  useEffect(() => {
    if (editingIndex !== null && editInputRef.current) {
      editInputRef.current.focus();
    }
  }, [editingIndex]);

  const formatTimestamp = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const handleEditSubmit = () => {
    if (editingIndex !== null) {
      updateWord(editingIndex, editValue);
      setEditingIndex(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleEditSubmit();
    } else if (e.key === "Escape") {
      setEditingIndex(null);
    }
  };

  const getChunkedWords = () => {
    if (!captions) return [];
    const chunks = [];
    const words = captions.words;
    for (let i = 0; i < words.length; i += 4) {
      chunks.push({
        items: words.slice(i, i + 4),
        startIndex: i,
      });
    }
    return chunks;
  };

  const renderWord = (word: any, index: number, isParagraph: boolean = false) => {
    const active = index === activeWordIndex;
    const isEditing = index === editingIndex;

    if (isEditing) {
      return (
        <input
          key={index}
          ref={editInputRef}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={handleEditSubmit}
          onKeyDown={handleKeyDown}
          className="bg-black/50 text-[#00E5FF] px-1 py-0.5 rounded outline-none border border-[#00E5FF] min-w-[50px] text-center"
          style={{ width: `${Math.max(3, editValue.length)}ch` }}
        />
      );
    }

    return (
      <span
        key={index}
        id={`word-${index}`}
        onClick={() => {
          if (!isEditing) {
            setCurrentTime(word.start);
          }
        }}
        onDoubleClick={() => {
          setEditingIndex(index);
          setEditValue(word.word);
        }}
        className={cn(
          "cursor-pointer transition-colors rounded px-0.5 relative group/word",
          active ? "text-[#00E5FF] bg-[#00E5FF]/10 font-medium" : "text-gray-300 hover:text-white hover:bg-white/10"
        )}
        title="Double-click to edit"
      >
        {word.word}
      </span>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[#1A1A1A] text-white">
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <div className="px-4 pt-4">
        <h2 className="text-base font-semibold border-b border-white/10 pb-4 mb-4">Caption</h2>
      </div>

      {/* ── Sub-header with Tabs ──────────────────────────────────────────── */}
      <div className="px-4 pb-4 flex flex-col gap-2 border-b border-white/5">
        <div className="flex items-center justify-between text-[12px] text-gray-400">
          <div className="flex items-center gap-2">
            Captions
          </div>
          <div className="text-[10px] flex items-center gap-1">
            <Pencil className="size-3" /> Double-click a word to edit
          </div>
        </div>
        <div className="flex gap-2 bg-black/20 p-1 rounded-lg w-full">
          <button
            onClick={() => setViewMode("paragraph")}
            className={cn(
              "flex-1 py-1.5 text-xs rounded-md transition-colors",
              viewMode === "paragraph" ? "bg-[#2C2C2C] text-white shadow-sm" : "text-gray-400 hover:text-white"
            )}
          >
            Paragraph
          </button>
          <button
            onClick={() => setViewMode("timestamp")}
            className={cn(
              "flex-1 py-1.5 text-xs rounded-md transition-colors",
              viewMode === "timestamp" ? "bg-[#2C2C2C] text-white shadow-sm" : "text-gray-400 hover:text-white"
            )}
          >
            Timestamp
          </button>
        </div>
      </div>

      {/* ── List ──────────────────────────────────────────────────────────── */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4"
      >
        {viewMode === "paragraph" && (
          <div className="text-[14px] leading-8 flex flex-wrap gap-x-1 gap-y-2 items-center">
            {captions?.words.map((word, i) => {
              const prevWord = i > 0 ? captions.words[i - 1] : null;
              const gap = prevWord ? word.start - prevWord.end : 0;
              return (
                <Fragment key={`frag-${i}`}>
                  {gap > 0.4 && (
                    <span className="inline-flex items-center justify-center bg-[#2C2C2C] text-gray-400 text-[10px] px-1.5 py-0.5 rounded mx-1 font-mono h-5">
                      {gap.toFixed(1)}s
                    </span>
                  )}
                  {renderWord(word, i, true)}
                </Fragment>
              );
            })}
          </div>
        )}

        {viewMode === "timestamp" && (
          <div className="flex flex-col gap-1">
            {getChunkedWords().map((chunk, i) => {
              const chunkStart = chunk.items[0].start;
              const chunkEnd = chunk.items[chunk.items.length - 1].end;
              const isActive = activeWordIndex !== undefined && activeWordIndex >= chunk.startIndex && activeWordIndex < chunk.startIndex + chunk.items.length;

              return (
                <div
                  key={i}
                  className={cn(
                    "group p-2 rounded-lg transition-all border border-transparent",
                    isActive
                      ? "bg-[#2C2C2C] border-white/10 shadow-lg"
                      : "hover:bg-white/5"
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <p className={cn(
                      "text-[10px] font-mono",
                      isActive ? "text-[#00E5FF]" : "text-gray-500 group-hover:text-gray-400"
                    )}>
                      {formatTimestamp(chunkStart)} - {formatTimestamp(chunkEnd)}
                    </p>
                    <button
                      onClick={() => setCurrentTime(chunkStart)}
                      className="opacity-0 group-hover:opacity-100 transition-opacity text-gray-400 hover:text-[#00E5FF]"
                      title="Play from here"
                    >
                      <Play className="size-3" />
                    </button>
                  </div>
                  <div className="text-[14px] leading-relaxed flex flex-wrap gap-1">
                    {chunk.items.map((word, j) => {
                      const actualIndex = chunk.startIndex + j;
                      return renderWord(word, actualIndex, false);
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Footer ────────────────────────────────────────────────────────── */}
      <div className="p-3 border-t border-white/5 flex items-center justify-between bg-black/20">
        <button className="p-2 hover:bg-white/5 rounded-lg text-gray-400">
          <Download className="size-4" />
        </button>
        <div className="flex items-center gap-2">
          <button className="p-2 hover:bg-white/5 rounded-lg text-gray-400">
            <Languages className="size-4" />
          </button>
          <button className="p-2 hover:bg-white/5 rounded-lg text-gray-400">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
