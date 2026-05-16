"use client";

import Link from "next/link";
import {
  ChevronLeft,
  Share2,
  Download,
  Cloud,
  Undo2,
  Redo2,
  Play,
  Maximize2,
  MoreHorizontal,
  ChevronDown
} from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { Button } from "@/components/ui/button";

export function EditorNavbar() {
  const { clip } = useEditorStore();

  return (
    <header className="h-14 shrink-0 flex items-center justify-between px-4 z-20 ">
      <div className="flex items-center gap-6">
        <Link
          href="/my-clips/recent-projects"
          className="p-1.5 hover:bg-primary/10 rounded-lg transition-colors text-primary/70 hover:text-primary"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="flex items-center gap-2">
          <Cloud className="size-4" />
          <h1 className="text-[13px] font-medium truncate max-w-[200px]">
            {clip?.title || "Project Title"}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-8">
        <div className="flex items-center gap-4">
          <div className="flex items-center rounded-md p-0.5">
            <button className="p-1.5  rounded transition-colors"><Undo2 className="size-4" /></button>
            <button className="p-1.5  rounded transition-colors"><Redo2 className="size-4" /></button>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-3">
          <button className="bg-[#00E5FF] hover:bg-[#00c2d9] text-black px-4 py-1.5 rounded-lg text-[12px] font-bold flex items-center gap-2 transition-all">
            <Download className="size-4" /> Export
          </button>
        </div>
        <button className="p-1.5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white">
          <MoreHorizontal className="size-5" />
        </button>
      </div>
    </header>
  );
}
