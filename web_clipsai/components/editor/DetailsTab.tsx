"use client";

import { useEditorStore } from "@/store/editorStore";
import { ReceiptText, Film, Clock, Hash, Link2 } from "lucide-react";

export function DetailsTab({ onRequestLeave }: { onRequestLeave?: (href: string) => void }) {
  const { clip, clipTitle, setClipTitle, trim, captions } = useEditorStore();

  if (!clip) return null;

  const trimmedDuration = trim.end - trim.start;
  const wordCount = captions?.words.length ?? 0;

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/5">
        <h2 className="text-[13px] font-bold flex items-center gap-2">
          <ReceiptText className="size-4 text-[#00E5FF]" />
          Clip Details
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div>
          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
            Clip Title
          </label>
          <input
            type="text"
            value={clipTitle}
            onChange={(e) => setClipTitle(e.target.value)}
            className="w-full mt-1.5 px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-[13px] focus:outline-none focus:border-[#00E5FF]/50"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 bg-white/5 rounded-xl border border-white/5">
            <div className="flex items-center gap-1.5 text-gray-500 mb-1">
              <Clock className="size-3" />
              <span className="text-[10px] font-bold uppercase">Duration</span>
            </div>
            <p className="text-[14px] font-bold">{trimmedDuration.toFixed(1)}s</p>
            {trim.start > 0 || trim.end < clip.duration ? (
              <p className="text-[10px] text-gray-500 mt-0.5">
                Trimmed from {clip.duration.toFixed(1)}s
              </p>
            ) : null}
          </div>
          <div className="p-3 bg-white/5 rounded-xl border border-white/5">
            <div className="flex items-center gap-1.5 text-gray-500 mb-1">
              <Hash className="size-3" />
              <span className="text-[10px] font-bold uppercase">Words</span>
            </div>
            <p className="text-[14px] font-bold">{wordCount}</p>
          </div>
        </div>

        <div className="p-3 bg-white/5 rounded-xl border border-white/5 space-y-2">
          <div className="flex items-center gap-2 text-[11px]">
            <Film className="size-3.5 text-gray-500" />
            <span className="text-gray-500">Source file:</span>
            <span className="truncate font-mono text-[10px]">
              {clip.cropped_filename || clip.video_filename}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <Link2 className="size-3.5 text-gray-500" />
            <span className="text-gray-500">Job:</span>
            <button
              type="button"
              onClick={() => onRequestLeave?.("/my-clips/recent-projects")}
              className="text-[#00E5FF] hover:underline font-mono text-[10px]"
            >
              {clip.job_id.slice(0, 8)}…
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
