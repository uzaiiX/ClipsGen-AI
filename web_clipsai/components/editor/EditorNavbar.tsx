"use client";

import {
  ChevronLeft,
  Download,
  Cloud,
  Undo2,
  Redo2,
  MoreHorizontal,
  Save,
  Loader2,
} from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { cn } from "@/lib/utils";

type EditorNavbarProps = {
  onBack: () => void;
  onSave: () => void;
  onExport: () => void;
  isSaving?: boolean;
  isExporting?: boolean;
  exportProgress?: number;
};

export function EditorNavbar({
  onBack,
  onSave,
  onExport,
  isSaving,
  isExporting,
  exportProgress,
}: EditorNavbarProps) {
  const {
    clip,
    clipTitle,
    isDirty,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useEditorStore();

  const exportLabel = isExporting
    ? `Exporting ${exportProgress ?? 0}%`
    : "Export";

  return (
    <header className="h-14 shrink-0 flex items-center justify-between px-4 z-20 ">
      <div className="flex items-center gap-6">
        <button
          type="button"
          onClick={onBack}
          className="p-1.5 hover:bg-primary/10 rounded-lg transition-colors text-primary/70 hover:text-primary"
        >
          <ChevronLeft className="size-5" />
        </button>
        <div className="flex items-center gap-2">
          <Cloud className="size-4" />
          <h1 className="text-[13px] font-medium truncate max-w-[200px]">
            {clipTitle || clip?.title || "Project Title"}
          </h1>
          {isDirty && (
            <span className="size-2 rounded-full bg-amber-400 shrink-0" title="Unsaved changes" />
          )}
        </div>
      </div>

      <div className="flex items-center gap-8">
        <div className="flex items-center gap-4">
          <div className="flex items-center rounded-md p-0.5">
            <button
              onClick={undo}
              disabled={!canUndo()}
              className={cn(
                "p-1.5 rounded transition-colors",
                canUndo() ? "hover:bg-white/10 cursor-pointer" : "text-gray-600 cursor-not-allowed"
              )}
              title="Undo (⌘Z)"
            >
              <Undo2 className="size-4" />
            </button>
            <button
              onClick={redo}
              disabled={!canRedo()}
              className={cn(
                "p-1.5 rounded transition-colors",
                canRedo() ? "hover:bg-white/10 cursor-pointer" : "text-gray-600 cursor-not-allowed"
              )}
              title="Redo (⌘⇧Z)"
            >
              <Redo2 className="size-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onSave}
            disabled={!clip || isSaving || isExporting || !isDirty}
            className="bg-white/10 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed text-white px-4 py-1.5 rounded-lg text-[12px] font-bold flex items-center gap-2 transition-all"
            title="Save edits (⌘S)"
          >
            {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save
          </button>
          <button
            onClick={onExport}
            disabled={!clip || isSaving || isExporting}
            className="bg-[#00E5FF] hover:bg-[#00c2d9] disabled:opacity-40 disabled:cursor-not-allowed text-black px-4 py-1.5 rounded-lg text-[12px] font-bold flex items-center gap-2 transition-all"
            title="Render and download MP4"
          >
            {isExporting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
            {exportLabel}
          </button>
        </div>
        <button className="p-1.5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white">
          <MoreHorizontal className="size-5" />
        </button>
      </div>
    </header>
  );
}
