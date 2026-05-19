"use client";

import { useEffect, useRef, useState } from "react";
import { Smartphone, ChevronDown, X, RotateCcw, Crop, Plus, Check } from "lucide-react";
import { VideoOverlayImage } from "@/store/editorStore";

interface CropModalProps {
  overlay: VideoOverlayImage;
  onClose: () => void;
  onApply: (croppedUrl: string) => void;
}

export function CropModal({ overlay, onClose, onApply }: CropModalProps) {
  const [cropArea, setCropArea] = useState<{ x: number; y: number; w: number; h: number }>({ x: 0, y: 0, w: 100, h: 100 });
  const [cropRotation, setCropRotation] = useState(0);
  const [cropRatio, setCropRatio] = useState("custom");
  const [isCropping, setIsCropping] = useState(false);

  const cropContainerRef = useRef<HTMLDivElement>(null);
  const [activeCropDrag, setActiveCropDrag] = useState<{
    type: "move" | "resize-nw" | "resize-ne" | "resize-se" | "resize-sw" | "resize-n" | "resize-e" | "resize-s" | "resize-w";
    startX: number;
    startY: number;
    startXPercent: number;
    startYPercent: number;
    startWPercent: number;
    startHPercent: number;
  } | null>(null);

  useEffect(() => {
    if (!activeCropDrag) return;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = cropContainerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const deltaX = e.clientX - activeCropDrag.startX;
      const deltaY = e.clientY - activeCropDrag.startY;

      const deltaXPercent = (deltaX / rect.width) * 100;
      const deltaYPercent = (deltaY / rect.height) * 100;

      setCropArea((prev) => {
        let { x, y, w, h } = prev;

        if (activeCropDrag.type === "move") {
          let newX = activeCropDrag.startXPercent + deltaXPercent;
          let newY = activeCropDrag.startYPercent + deltaYPercent;

          // Keep within boundaries
          newX = Math.max(0, Math.min(newX, 100 - w));
          newY = Math.max(0, Math.min(newY, 100 - h));
          return { x: newX, y: newY, w, h };
        }

        // Handle border and corner resizing
        if (activeCropDrag.type.includes("w")) {
          const newX = Math.max(0, Math.min(activeCropDrag.startXPercent + deltaXPercent, activeCropDrag.startXPercent + activeCropDrag.startWPercent - 10));
          const newW = activeCropDrag.startXPercent + activeCropDrag.startWPercent - newX;
          x = newX;
          w = newW;
        }
        if (activeCropDrag.type.includes("e")) {
          const newW = Math.max(10, Math.min(activeCropDrag.startWPercent + deltaXPercent, 100 - activeCropDrag.startXPercent));
          w = newW;
        }
        if (activeCropDrag.type.includes("n")) {
          const newY = Math.max(0, Math.min(activeCropDrag.startYPercent + deltaYPercent, activeCropDrag.startYPercent + activeCropDrag.startHPercent - 10));
          const newH = activeCropDrag.startYPercent + activeCropDrag.startHPercent - newY;
          y = newY;
          h = newH;
        }
        if (activeCropDrag.type.includes("s")) {
          const newH = Math.max(10, Math.min(activeCropDrag.startHPercent + deltaYPercent, 100 - activeCropDrag.startYPercent));
          h = newH;
        }

        return { x, y, w, h };
      });
    };

    const handlePointerUp = () => {
      setActiveCropDrag(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [activeCropDrag]);

  const handleRatioChange = (val: string) => {
    setCropRatio(val);
    if (val === "1:1") {
      setCropArea({ x: 10, y: 10, w: 80, h: 80 });
    } else if (val === "16:9") {
      setCropArea({ x: 5, y: 25, w: 90, h: 50.625 });
    } else if (val === "9:16") {
      setCropArea({ x: 27.5, y: 5, w: 45, h: 80 });
    } else if (val === "4:3") {
      setCropArea({ x: 10, y: 20, w: 80, h: 60 });
    } else {
      setCropArea({ x: 0, y: 0, w: 100, h: 100 });
    }
  };

  const handleApplyCrop = async () => {
    setIsCropping(true);
    try {
      const croppedUrl = await cropImageClientSide(overlay.url, cropArea, cropRotation);
      onApply(croppedUrl);
    } catch (err) {
      console.error("Failed to crop image:", err);
    } finally {
      setIsCropping(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-white shrink-0">
          <h3 className="text-base font-bold text-gray-900">
            Crop
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-900 rounded-lg hover:bg-gray-100 cursor-pointer transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 flex overflow-hidden bg-white">
          {/* Left Panel: Adjustments */}
          <div className="w-[300px] border-r border-gray-100 p-6 flex flex-col gap-6 bg-white overflow-y-auto no-scrollbar">
            {/* Aspect Ratio */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-bold text-gray-900">Aspect ratio</label>
              <div className="relative">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center pointer-events-none text-gray-500">
                  <Crop className="size-4 text-gray-600" />
                </div>
                <select
                  value={cropRatio}
                  onChange={(e) => handleRatioChange(e.target.value)}
                  className="w-full bg-[#eef0f2] hover:bg-[#e6e8eb] border border-transparent hover:border-gray-300 rounded-xl pl-10 pr-8 py-2.5 text-xs text-gray-900 font-bold focus:outline-none cursor-pointer appearance-none transition-all"
                >
                  <option value="custom">Custom</option>
                  <option value="1:1">1:1</option>
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="4:3">4:3</option>
                </select>
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500">
                  <ChevronDown className="size-3.5 text-gray-600" />
                </div>
              </div>
            </div>

            {/* Mode Option */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-bold text-gray-900">Mode</label>
              <div className="flex flex-col gap-2">
                <button className="w-full text-left px-3.5 py-2.5 rounded-xl text-xs bg-[#e0faff] text-[#00b4cc] border border-[#00d1e8]/30 font-bold flex items-center gap-2">
                  <Crop className="size-4 text-[#00b4cc]" />
                  Manual crop
                </button>
                <button className="w-full text-left px-3.5 py-2.5 rounded-xl text-xs bg-[#eef0f2] text-gray-400 border border-transparent font-bold flex items-center justify-between cursor-not-allowed select-none">
                  <span className="flex items-center gap-2">
                    <Smartphone className="size-4 text-gray-400" />
                    Auto reframe
                  </span>
                  <span className="text-[10px] text-purple-500 font-bold">💎</span>
                </button>
              </div>
            </div>

            {/* Advanced settings */}
            <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 mt-2">
              <span className="text-xs font-bold text-gray-900">Advanced settings</span>
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-semibold text-gray-400">Rotate</span>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min="-180"
                    max="180"
                    step="1"
                    value={cropRotation}
                    onChange={(e) => setCropRotation(parseInt(e.target.value))}
                    className="flex-1 h-1 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#00d1e8]"
                  />
                  <span className="bg-[#eef0f2] text-gray-900 text-xs font-bold px-3 py-1.5 rounded-xl min-w-[44px] text-center font-mono">
                    {cropRotation}°
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Center Panel: Crop Workspace Canvas */}
          <div className="flex-1 bg-[#f4f5f6] flex flex-col items-center justify-center p-8 relative overflow-hidden select-none">
            <div className="relative max-h-[360px] max-w-[480px] bg-white border border-gray-100 rounded-2xl p-4 flex items-center justify-center overflow-hidden shadow-sm">
              <div className="relative inline-block select-none" ref={cropContainerRef}>
                
                {/* Spotlight Dimming Overlays */}
                {/* Top overlay */}
                <div
                  className="absolute bg-white/60 pointer-events-none z-20"
                  style={{
                    top: 0,
                    left: 0,
                    right: 0,
                    height: `${cropArea.y}%`,
                  }}
                />
                {/* Bottom overlay */}
                <div
                  className="absolute bg-white/60 pointer-events-none z-20"
                  style={{
                    bottom: 0,
                    left: 0,
                    right: 0,
                    height: `${100 - (cropArea.y + cropArea.h)}%`,
                  }}
                />
                {/* Left overlay */}
                <div
                  className="absolute bg-white/60 pointer-events-none z-20"
                  style={{
                    top: `${cropArea.y}%`,
                    bottom: `${100 - (cropArea.y + cropArea.h)}%`,
                    left: 0,
                    width: `${cropArea.x}%`,
                  }}
                />
                {/* Right overlay */}
                <div
                  className="absolute bg-white/60 pointer-events-none z-20"
                  style={{
                    top: `${cropArea.y}%`,
                    bottom: `${100 - (cropArea.y + cropArea.h)}%`,
                    right: 0,
                    width: `${100 - (cropArea.x + cropArea.w)}%`,
                  }}
                />

                {/* Visual Crop Guide Box overlayed */}
                <div
                  className="absolute border-2 border-dashed border-[#00d1e8] shadow-[0_0_20px_rgba(0,209,232,0.25)] z-30 transition-all duration-75 select-none"
                  style={{
                    left: `${cropArea.x}%`,
                    top: `${cropArea.y}%`,
                    width: `${cropArea.w}%`,
                    height: `${cropArea.h}%`,
                  }}
                >
                  {/* Center move handle */}
                  <div
                    className="absolute inset-0 cursor-move bg-transparent"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "move",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                  />

                  {/* Center plus crosshair icon */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                    <Plus className="size-4 text-[#00d1e8] opacity-80" />
                  </div>

                  {/* Grid overlay */}
                  <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-30 pointer-events-none">
                    <div className="border-r border-b border-dashed border-[#00d1e8]" />
                    <div className="border-r border-b border-dashed border-[#00d1e8]" />
                    <div className="border-b border-dashed border-[#00d1e8]" />
                    <div className="border-r border-b border-dashed border-[#00d1e8]" />
                    <div className="border-r border-b border-dashed border-[#00d1e8]" />
                    <div className="border-b border-dashed border-[#00d1e8]" />
                  </div>

                  {/* Border drag capsules */}
                  {/* Top border capsule */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-n",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute -top-[5px] left-1/2 -translate-x-1/2 w-4 h-2.5 bg-white border border-gray-300 rounded-full z-45 cursor-ns-resize shadow-sm flex items-center justify-center hover:scale-110 transition-transform"
                  />
                  {/* Bottom border capsule */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-s",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute -bottom-[5px] left-1/2 -translate-x-1/2 w-4 h-2.5 bg-white border border-gray-300 rounded-full z-45 cursor-ns-resize shadow-sm flex items-center justify-center hover:scale-110 transition-transform"
                  />
                  {/* Left border capsule */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-w",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -left-[5px] w-2.5 h-4 bg-white border border-gray-300 rounded-full z-45 cursor-ew-resize shadow-sm flex items-center justify-center hover:scale-110 transition-transform"
                  />
                  {/* Right border capsule */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-e",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -right-[5px] w-2.5 h-4 bg-white border border-gray-300 rounded-full z-45 cursor-ew-resize shadow-sm flex items-center justify-center hover:scale-110 transition-transform"
                  />

                  {/* Corner drag handles (White brackets rounded top/bottom/left/right) */}
                  {/* Top-Left Corner Bracket */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-nw",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute -top-1.5 -left-1.5 w-4 h-4 border-t-[3.5px] border-l-[3.5px] border-white rounded-tl-lg z-50 cursor-nwse-resize shadow-sm hover:scale-110 active:scale-95 transition-all"
                  />
                  {/* Top-Right Corner Bracket */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-ne",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 border-t-[3.5px] border-r-[3.5px] border-white rounded-tr-lg z-50 cursor-nesw-resize shadow-sm hover:scale-110 active:scale-95 transition-all"
                  />
                  {/* Bottom-Left Corner Bracket */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-sw",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-[3.5px] border-l-[3.5px] border-white rounded-bl-lg z-50 cursor-nesw-resize shadow-sm hover:scale-110 active:scale-95 transition-all"
                  />
                  {/* Bottom-Right Corner Bracket */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveCropDrag({
                        type: "resize-se",
                        startX: e.clientX,
                        startY: e.clientY,
                        startXPercent: cropArea.x,
                        startYPercent: cropArea.y,
                        startWPercent: cropArea.w,
                        startHPercent: cropArea.h
                      });
                    }}
                    className="absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-[3.5px] border-r-[3.5px] border-white rounded-br-lg z-50 cursor-nwse-resize shadow-sm hover:scale-110 active:scale-95 transition-all"
                  />
                </div>

                {/* Image visual container */}
                <img
                  src={overlay.url}
                  alt="Crop source"
                  className="max-h-[300px] max-w-[400px] object-contain rounded transition-transform select-none pointer-events-none"
                  style={{
                    transform: `rotate(${cropRotation}deg)`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-white flex items-center justify-end gap-3 shrink-0">
          <button
            onClick={() => {
              setCropRotation(0);
              setCropRatio("custom");
              setCropArea({ x: 0, y: 0, w: 100, h: 100 });
            }}
            className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-transparent hover:border-gray-300"
          >
            <RotateCcw className="size-3.5" />
            Reset
          </button>

          <button
            onClick={handleApplyCrop}
            disabled={isCropping}
            className="px-6 py-2.5 bg-[#00d1e8] hover:bg-[#00b4cc] disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-md shadow-[#00d1e8]/20 active:scale-95 cursor-pointer"
          >
            <Check className="size-4" />
            {isCropping ? "Cropping..." : "Apply"}
          </button>
        </div>
      </div>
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
