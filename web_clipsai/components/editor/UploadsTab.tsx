"use client";

import React, { useRef, useState } from "react";
import { useEditorStore } from "@/store/editorStore";
import { api, resolveMediaUrl } from "@/lib/api";
import { UploadCloud, Image, Trash2, Plus, Check, HardDrive } from "lucide-react";
import { cn } from "@/lib/utils";

type AssetResponse = {
  id: string;
  name: string;
  url: string;
  storageKey: string;
  type: string;
  size: number;
};

export function UploadsTab() {
  const { uploadedAssets, addOverlayToVideo, uploadAsset, deleteAsset, overlays, clip } = useEditorStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void processFiles(files);
    }
  };

  const processFiles = async (files: FileList) => {
    setErrorMsg(null);
    if (!clip?.id) {
      setErrorMsg("Open a clip before uploading assets.");
      return;
    }
    setUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith("image/")) {
          setErrorMsg("Only image files (.png, .jpg, .gif, etc) are supported!");
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          setErrorMsg("Maximum file size is 10MB!");
          continue;
        }
        const asset = await api.upload<AssetResponse>(`/jobs/clips/${clip.id}/assets`, file);
        uploadAsset(asset.name, asset.url, asset.size, "image", asset.id);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processFiles(files);
    }
  };

  const triggerFileBrowser = () => {
    fileInputRef.current?.click();
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="flex flex-col h-full bg-[#1A1A1A] text-white">
      {/* Header */}
      <div className="px-4 pt-4 shrink-0">
        <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <UploadCloud className="size-4 text-[#00E5FF]" />
            Upload Media
          </h2>
          <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded-full text-gray-400 font-mono">
            {uploadedAssets.length} Assets
          </span>
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 overflow-y-auto px-4 pb-6 flex flex-col gap-4 no-scrollbar">
        {/* Upload Box */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={triggerFileBrowser}
          className={cn(
            "border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3",
            isDragging
              ? "border-[#00E5FF] bg-[#00E5FF]/10 text-white"
              : "border-white/10 bg-[#232323] hover:border-white/25 hover:bg-[#282828] text-gray-400"
          )}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            multiple
            className="hidden"
          />
          <div className={cn(
            "p-3 rounded-full bg-black/30 border border-white/5 transition-transform",
            isDragging && "scale-110 text-[#00E5FF]"
          )}>
            <UploadCloud className="size-6 text-gray-300" />
          </div>
          <div className="flex flex-col gap-1 select-none">
            <p className="text-xs font-semibold text-white">
              {uploading ? "Uploading…" : "Drag & drop files here"}
            </p>
            <p className="text-[10px] text-gray-500">or click to browse files</p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-950/30 border border-red-500/20 text-red-400 text-[10px] rounded-xl text-center">
            {errorMsg}
          </div>
        )}

        {/* Assets Catalog Title */}
        <div className="flex items-center justify-between mt-2">
          <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Asset Gallery</span>
          <span className="text-[9px] text-gray-500 flex items-center gap-1">
            <HardDrive className="size-3" /> Max 10MB per file
          </span>
        </div>

        {/* Assets Grid */}
        {uploadedAssets.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center py-10 bg-black/10 rounded-2xl border border-white/5">
            <Image className="size-8 text-white/10" />
            <p className="text-xs text-gray-500">No media uploaded yet</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {uploadedAssets.map((asset) => {
              const countInTimeline = overlays.filter((o) => o.assetId === asset.id).length;
              return (
                <div
                  key={asset.id}
                  className="group relative bg-[#232323] border border-white/5 hover:border-white/10 rounded-xl overflow-hidden flex flex-col aspect-square transition-all select-none"
                >
                  {/* Thumbnail Image */}
                  <div className="flex-1 relative bg-black/40 flex items-center justify-center overflow-hidden p-2">
                    <img
                      src={resolveMediaUrl(asset.url)}
                      alt={asset.name}
                      className="max-h-full max-w-full object-contain rounded transition-transform group-hover:scale-105 duration-300"
                      loading="lazy"
                    />

                    {/* Timeline Badge Indicator */}
                    {countInTimeline > 0 && (
                      <span className="absolute top-1.5 left-1.5 bg-[#00E5FF] text-black text-[9px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 shadow-md">
                        <Check className="size-2.5 stroke-[3px]" /> {countInTimeline}
                      </span>
                    )}

                    {/* Hover Overlay Button to Add to Video */}
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-[1px] opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          addOverlayToVideo(asset);
                        }}
                        className="p-2 bg-[#00E5FF] hover:bg-[#00c2d9] text-black rounded-full transition-transform active:scale-90 cursor-pointer shadow-lg shadow-[#00E5FF]/20"
                        title="Add to video timeline"
                      >
                        <Plus className="size-4" />
                      </button>
                      <span className="text-[9px] font-semibold text-white tracking-wide">Add overlay</span>
                    </div>
                  </div>

                  {/* Asset Footer metadata info */}
                  <div className="p-1.5 bg-[#1F1F1F] border-t border-white/5 flex items-center justify-between shrink-0">
                    <div className="flex flex-col min-w-0 pr-1">
                      <p className="text-[10px] font-medium truncate text-gray-200" title={asset.name}>
                        {asset.name}
                      </p>
                      <p className="text-[8px] text-gray-500 font-mono">
                        {formatFileSize(asset.size)}
                      </p>
                    </div>

                    {/* Delete action (only for custom non-seeded assets) */}
                    {!asset.id.startsWith("seed-") && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteAsset(asset.id);
                        }}
                        className="p-1 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors shrink-0 cursor-pointer"
                        title="Delete asset from gallery"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
