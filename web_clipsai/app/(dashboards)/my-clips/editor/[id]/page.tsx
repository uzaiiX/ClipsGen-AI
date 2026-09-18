"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useEditorStore } from "@/store/editorStore";
import type { EditorStateV1 } from "@/lib/editor-state";
import { isEditorStateV1 } from "@/lib/editor-state";
import { EditorSidebar } from "@/components/editor/EditorSidebar";
import { EditorNavbar } from "@/components/editor/EditorNavbar";
import { VideoPlayer } from "@/components/editor/VideoPlayer";
import { Timeline } from "@/components/editor/Timeline";
import { CaptionsTab } from "@/components/editor/CaptionsTab";
import { TemplatesTab } from "@/components/editor/TemplatesTab";
import { StyleTab } from "@/components/editor/StyleTab";
import { UploadsTab } from "@/components/editor/UploadsTab";
import { TextTab } from "@/components/editor/TextTab";
import { AudioTab } from "@/components/editor/AudioTab";
import { DetailsTab } from "@/components/editor/DetailsTab";
import { UnsavedChangesModal } from "@/components/editor/UnsavedChangesModal";
import { Loader2, AlertCircle } from "lucide-react";

const V2_TABS = new Set(["elements", "b-roll", "effects", "transitions"]);
const RECENT_HREF = "/my-clips/recent-projects";

type EditorLoadResponse = {
  clip: Parameters<ReturnType<typeof useEditorStore.getState>["setClip"]>[0];
  captions?: Parameters<ReturnType<typeof useEditorStore.getState>["setCaptions"]>[0];
  editor_state?: unknown;
};

type ExportStatus = {
  status: string;
  progress: number;
  message: string;
  download_url?: string | null;
  filename?: string | null;
  error?: string | null;
};

export default function EditorPage() {
  const { id } = useParams();
  const router = useRouter();
  const clipId = typeof id === "string" ? id : Array.isArray(id) ? id[0] : "";
  const {
    setClip,
    setCaptions,
    reset,
    activeTab,
    setActiveTab,
    isPlaying,
    setIsPlaying,
    undo,
    redo,
    isDirty,
    getEditorStateV1,
    hydrateFromEditorState,
    markClean,
  } = useEditorStore();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    async function loadData() {
      if (!clipId) return;
      setLoading(true);
      setError(null);
      try {
        const data = await api.get<EditorLoadResponse>(`/jobs/clips/${clipId}/editor`);
        setClip(data.clip);
        if (data.captions) setCaptions(data.captions);
        if (data.editor_state && isEditorStateV1(data.editor_state)) {
          hydrateFromEditorState(data.editor_state);
        } else {
          markClean();
        }
        setActiveTab("captions");
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to load clip data";
        console.error("Failed to load editor data:", err);
        setError(message);
      } finally {
        setLoading(false);
      }
    }
    loadData();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      reset();
    };
  }, [clipId, setClip, setCaptions, reset, setActiveTab, hydrateFromEditorState, markClean]);

  const persistState = useCallback(async (): Promise<EditorStateV1 | null> => {
    const state = getEditorStateV1();
    if (!state || !clipId) return null;
    await api.put(`/jobs/clips/${clipId}/editor-state`, state);
    markClean();
    return state;
  }, [clipId, getEditorStateV1, markClean]);

  const handleSave = useCallback(async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      await persistState();
      return true;
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Save failed");
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [persistState]);

  const handleRequestLeave = useCallback(
    (href: string) => {
      if (!useEditorStore.getState().isDirty) {
        router.push(href);
        return;
      }
      setLeaveHref(href);
    },
    [router]
  );

  const handleLeaveSave = useCallback(async () => {
    const ok = await handleSave();
    if (!ok) return;
    const href = leaveHref ?? RECENT_HREF;
    setLeaveHref(null);
    router.push(href);
  }, [handleSave, leaveHref, router]);

  const handleLeaveDiscard = useCallback(() => {
    const href = leaveHref ?? RECENT_HREF;
    setLeaveHref(null);
    markClean();
    router.push(href);
  }, [leaveHref, markClean, router]);

  const handleExport = useCallback(async () => {
    if (!clipId) return;
    setIsExporting(true);
    setExportProgress(0);
    setSaveError(null);
    try {
      const state = getEditorStateV1();
      if (!state) return;
      await api.put(`/jobs/clips/${clipId}/editor-state`, state);
      markClean();
      await api.post(`/jobs/clips/${clipId}/export`, state);

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const tick = async () => {
          if (settled) return;
          try {
            const status = await api.get<ExportStatus>(`/jobs/clips/${clipId}/export/status`);
            setExportProgress(status.progress ?? 0);
            if (status.status === "completed") {
              settled = true;
              if (pollRef.current) {
                clearInterval(pollRef.current);
                pollRef.current = null;
              }
              if (status.download_url) {
                const filename =
                  status.filename ||
                  status.download_url.split("/").pop() ||
                  "clip.mp4";
                await api.download(status.download_url, filename);
              }
              resolve();
              return;
            }
            if (status.status === "failed") {
              settled = true;
              if (pollRef.current) {
                clearInterval(pollRef.current);
                pollRef.current = null;
              }
              reject(new Error(status.error || status.message || "Export failed"));
            }
          } catch (err) {
            if (settled) return;
            settled = true;
            if (pollRef.current) {
              clearInterval(pollRef.current);
              pollRef.current = null;
            }
            reject(err);
          }
        };
        void tick();
        pollRef.current = setInterval(() => void tick(), 1000);
      });
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  }, [clipId, getEditorStateV1, markClean]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying(!isPlaying);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        if (isDirty && !isSaving && !isExporting) void handleSave();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === "Z" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
    },
    [isPlaying, setIsPlaying, undo, redo, isDirty, isSaving, isExporting, handleSave]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!useEditorStore.getState().isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  if (loading) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-[#0F0F0F] text-white">
        <Loader2 className="size-10 animate-spin text-[#00E5FF] mb-4" />
        <p className="text-[14px] font-medium animate-pulse">Initializing Editor...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-[#0F0F0F] p-6 text-center text-white">
        <div className="size-16 rounded-full bg-red-500/10 flex items-center justify-center mb-4">
          <AlertCircle className="size-8 text-red-500" />
        </div>
        <h2 className="text-[20px] font-bold mb-2">Something went wrong</h2>
        <p className="text-gray-500 max-w-[400px] mb-6">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-2 bg-[#00E5FF] text-black rounded-xl font-semibold hover:bg-[#00c2d9] transition-all"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <UnsavedChangesModal
        open={leaveHref !== null}
        saving={isSaving}
        onSave={() => void handleLeaveSave()}
        onDiscard={handleLeaveDiscard}
        onCancel={() => setLeaveHref(null)}
      />
      <div className="flex-1 flex overflow-hidden">
        <EditorSidebar />
        <div className="w-[320px] shrink-0 bg-[#1A1A1A] text-white flex flex-col overflow-hidden border-r border-white/5">
          {activeTab === "captions" && <CaptionsTab />}
          {activeTab === "templates" && <TemplatesTab />}
          {activeTab === "style" && <StyleTab />}
          {activeTab === "uploads" && <UploadsTab />}
          {activeTab === "text" && <TextTab />}
          {activeTab === "audio" && <AudioTab />}
          {activeTab === "details" && <DetailsTab onRequestLeave={handleRequestLeave} />}
          {V2_TABS.has(activeTab) && (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
              <div className="size-16 rounded-2xl bg-white/5 mb-4 flex items-center justify-center">
                <span className="text-[10px] font-bold text-[#00E5FF] uppercase">v2</span>
              </div>
              <p className="text-[11px] font-medium uppercase tracking-widest capitalize">
                {activeTab.replace("-", " ")}
              </p>
              <p className="text-[10px] mt-2 text-gray-500">Coming after export pipeline</p>
            </div>
          )}
        </div>

        <div className="flex-1 flex flex-col overflow-hidden">
          <EditorNavbar
            onBack={() => handleRequestLeave(RECENT_HREF)}
            onSave={() => void handleSave()}
            onExport={() => void handleExport()}
            isSaving={isSaving}
            isExporting={isExporting}
            exportProgress={exportProgress}
          />
          {saveError && (
            <div className="px-4 py-1.5 bg-red-500/15 text-red-300 text-[11px]">{saveError}</div>
          )}
          <div className="flex-1 flex overflow-hidden">
            <div className="flex-1 flex flex-col min-w-0">
              <VideoPlayer />
            </div>
          </div>
          <Timeline />
        </div>
      </div>
    </div>
  );
}
