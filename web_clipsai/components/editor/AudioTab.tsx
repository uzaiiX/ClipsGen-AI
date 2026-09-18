"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { useEditorStore } from "@/store/editorStore";
import { api } from "@/lib/api";
import { Music, Upload, Trash2, Volume2, Waves, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type AssetResponse = {
  id: string;
  name: string;
  url: string;
  storageKey: string;
  type: string;
  size: number;
};

export function AudioTab() {
  const { audio, setMusicTrack, setAudio, clip } = useEditorStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleMusicUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("audio/")) return;
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg("Maximum file size is 20MB");
      return;
    }
    if (!clip?.id) {
      setErrorMsg("Open a clip before uploading music.");
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    try {
      const asset = await api.upload<AssetResponse>(`/jobs/clips/${clip.id}/assets`, file);
      setMusicTrack({
        assetId: asset.id,
        name: asset.name,
        url: asset.url,
        volume: audio.musicTrack?.volume ?? 0.5,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const removeMusic = () => setMusicTrack(undefined);

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/5">
        <h2 className="text-[13px] font-bold flex items-center gap-2 mb-1">
          <Music className="size-4 text-[#00E5FF]" />
          Background Music
        </h2>
        <p className="text-[11px] text-gray-500">
          Upload music — it plays in preview when you hit Play. Final mix happens on Export.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!audio.musicTrack ? (
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full flex flex-col items-center justify-center gap-3 p-8 border-2 border-dashed border-white/10 rounded-2xl hover:border-[#00E5FF]/40 hover:bg-[#00E5FF]/5 transition-all"
          >
            {uploading ? <Loader2 className="size-8 text-gray-500 animate-spin" /> : <Upload className="size-8 text-gray-500" />}
            <div className="text-center">
              <p className="text-[12px] font-semibold">{uploading ? "Uploading…" : "Upload music track"}</p>
              <p className="text-[10px] text-gray-500 mt-1">MP3, WAV, M4A up to 20MB</p>
            </div>
          </button>
        ) : (
          <div className="p-4 bg-white/5 rounded-xl border border-white/10">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-9 rounded-lg bg-[#00E5FF]/10 flex items-center justify-center shrink-0">
                  <Music className="size-4 text-[#00E5FF]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold truncate">{audio.musicTrack.name}</p>
                  <p className="text-[10px] text-gray-500">Background track</p>
                </div>
              </div>
              <button
                onClick={removeMusic}
                className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleMusicUpload}
        />

        {errorMsg && (
          <p className="text-[11px] text-red-400">{errorMsg}</p>
        )}

        <div className="space-y-3">
          <div>
            <label className="text-[10px] font-bold text-gray-500 uppercase flex items-center gap-1.5">
              <Volume2 className="size-3" />
              Music Volume ({Math.round((audio.musicTrack?.volume ?? 0.5) * 100)}%)
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audio.musicTrack?.volume ?? 0.5}
              disabled={!audio.musicTrack}
              onChange={(e) => {
                if (!audio.musicTrack) return;
                setMusicTrack({
                  ...audio.musicTrack,
                  volume: parseFloat(e.target.value),
                });
              }}
              className="w-full mt-2 accent-[#00E5FF] disabled:opacity-30"
            />
          </div>

          <button
            onClick={() => setAudio({ ducking: !audio.ducking })}
            className={cn(
              "w-full flex items-center justify-between p-3 rounded-xl border transition-all",
              audio.ducking
                ? "bg-[#00E5FF]/10 border-[#00E5FF]/30"
                : "bg-white/5 border-white/10"
            )}
          >
            <div className="flex items-center gap-2">
              <Waves className="size-4 text-[#00E5FF]" />
              <div className="text-left">
                <p className="text-[12px] font-semibold">Auto ducking</p>
                <p className="text-[10px] text-gray-500">Lower music under speech</p>
              </div>
            </div>
            <div
              className={cn(
                "w-9 h-5 rounded-full transition-colors relative",
                audio.ducking ? "bg-[#00E5FF]" : "bg-gray-600"
              )}
            >
              <div
                className={cn(
                  "absolute top-0.5 size-4 bg-white rounded-full transition-transform",
                  audio.ducking ? "translate-x-4" : "translate-x-0.5"
                )}
              />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
