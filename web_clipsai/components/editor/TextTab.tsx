"use client";

import { useEditorStore } from "@/store/editorStore";
import {
  TEXT_FONT_OPTIONS,
  normalizeHexColor,
} from "@/lib/editor-state";
import { Type, Plus, Trash2, AlignCenter } from "lucide-react";
import { cn } from "@/lib/utils";

const FONT_WEIGHTS = [
  { value: "400", label: "Regular" },
  { value: "700", label: "Bold" },
  { value: "800", label: "Extra Bold" },
  { value: "900", label: "Black" },
];

const TEXT_TRANSFORMS = [
  { value: "none", label: "Normal" },
  { value: "uppercase", label: "UPPER" },
  { value: "lowercase", label: "lower" },
  { value: "capitalize", label: "Title" },
] as const;

const COLOR_PRESETS = [
  "#FFFFFF",
  "#FFFF00",
  "#00E5FF",
  "#FF007F",
  "#00FF00",
  "#FF4500",
  "#000000",
];

export function TextTab() {
  const {
    textOverlays,
    selectedTextOverlayId,
    addTextOverlay,
    updateTextOverlay,
    deleteTextOverlay,
    setSelectedTextOverlayId,
    setCurrentTime,
  } = useEditorStore();

  const selected = textOverlays.find((t) => t.id === selectedTextOverlayId);

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[13px] font-bold flex items-center gap-2">
            <Type className="size-4 text-[#00E5FF]" />
            Text Overlays
          </h2>
          <button
            onClick={() => addTextOverlay()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#00E5FF] text-black rounded-lg text-[11px] font-bold hover:bg-[#00c2d9] transition-colors"
          >
            <Plus className="size-3.5" />
            Add Text
          </button>
        </div>
        <p className="text-[11px] text-gray-500">
          Drag text on the video to position. Use handles to resize and rotate.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {textOverlays.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center opacity-40">
            <AlignCenter className="size-8 mb-3" />
            <p className="text-[12px]">No text overlays yet</p>
            <p className="text-[10px] mt-1">Click &quot;Add Text&quot; then drag on video</p>
          </div>
        ) : (
          textOverlays.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setSelectedTextOverlayId(item.id);
                setCurrentTime(item.start);
              }}
              className={cn(
                "w-full text-left p-3 rounded-xl border transition-all",
                selectedTextOverlayId === item.id
                  ? "bg-[#00E5FF]/10 border-[#00E5FF]/40"
                  : "bg-white/5 border-white/5 hover:border-white/15"
              )}
            >
              <p
                className="text-[12px] font-semibold truncate"
                style={{
                  fontFamily: item.fontFamily,
                  color: item.color,
                }}
              >
                {item.text}
              </p>
              <p className="text-[10px] text-gray-500 mt-1">
                {item.start.toFixed(1)}s – {item.end.toFixed(1)}s
              </p>
            </button>
          ))
        )}
      </div>

      {selected && (
        <div className="p-4 border-t border-white/5 space-y-3 bg-black/20 max-h-[55%] overflow-y-auto">
          <div>
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
              Text
            </label>
            <textarea
              value={selected.text}
              rows={2}
              onChange={(e) => updateTextOverlay(selected.id, { text: e.target.value })}
              className="w-full mt-1.5 px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-[13px] focus:outline-none focus:border-[#00E5FF]/50 resize-none"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-gray-500 uppercase">Font</label>
            <select
              value={TEXT_FONT_OPTIONS.find((f) => f.family === selected.fontFamily)?.id ?? "montserrat"}
              onChange={(e) => {
                const font = TEXT_FONT_OPTIONS.find((f) => f.id === e.target.value);
                if (font) updateTextOverlay(selected.id, { fontFamily: font.family });
              }}
              className="w-full mt-1 px-2 py-2 bg-white/5 border border-white/10 rounded-lg text-[12px] focus:outline-none focus:border-[#00E5FF]/50"
            >
              {TEXT_FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id} style={{ fontFamily: f.family }}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase">Weight</label>
              <select
                value={selected.fontWeight}
                onChange={(e) => updateTextOverlay(selected.id, { fontWeight: e.target.value })}
                className="w-full mt-1 px-2 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[12px]"
              >
                {FONT_WEIGHTS.map((w) => (
                  <option key={w.value} value={w.value}>{w.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase">Case</label>
              <select
                value={selected.textTransform}
                onChange={(e) =>
                  updateTextOverlay(selected.id, {
                    textTransform: e.target.value as typeof selected.textTransform,
                  })
                }
                className="w-full mt-1 px-2 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[12px]"
              >
                {TEXT_TRANSFORMS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase">Size</label>
              <input
                type="number"
                min={12}
                max={96}
                value={selected.fontSize}
                onChange={(e) =>
                  updateTextOverlay(selected.id, { fontSize: Number(e.target.value) })
                }
                className="w-full mt-1 px-2 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[12px]"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase">Scale</label>
              <input
                type="range"
                min={0.3}
                max={3}
                step={0.05}
                value={selected.scale ?? 1}
                onChange={(e) =>
                  updateTextOverlay(selected.id, { scale: parseFloat(e.target.value) })
                }
                className="w-full mt-2 accent-[#00E5FF]"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-gray-500 uppercase">Text Color</label>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  onClick={() => updateTextOverlay(selected.id, { color: c })}
                  className={cn(
                    "size-7 rounded-lg border-2 transition-transform hover:scale-110",
                    selected.color === c ? "border-[#00E5FF] scale-110" : "border-white/20"
                  )}
                  style={{ backgroundColor: c }}
                  title={c}
                />
              ))}
            </div>
            <input
              type="color"
              value={normalizeHexColor(selected.color)}
              onChange={(e) => updateTextOverlay(selected.id, { color: e.target.value })}
              className="w-full mt-2 h-9 rounded-lg cursor-pointer bg-white/5 border border-white/10"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase">Stroke</label>
              <input
                type="color"
                value={normalizeHexColor(selected.strokeColor || "#000000")}
                onChange={(e) => updateTextOverlay(selected.id, { strokeColor: e.target.value })}
                className="w-full mt-1 h-8 rounded-lg cursor-pointer bg-white/5 border border-white/10"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-gray-500 uppercase">Stroke W</label>
              <input
                type="number"
                min={0}
                max={8}
                value={selected.strokeWidth ?? 0}
                onChange={(e) =>
                  updateTextOverlay(selected.id, { strokeWidth: Number(e.target.value) })
                }
                className="w-full mt-1 px-2 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[12px]"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-gray-500 uppercase">
              Opacity ({Math.round(selected.opacity * 100)}%)
            </label>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={selected.opacity}
              onChange={(e) =>
                updateTextOverlay(selected.id, { opacity: parseFloat(e.target.value) })
              }
              className="w-full mt-1 accent-[#00E5FF]"
            />
          </div>

          <button
            onClick={() => deleteTextOverlay(selected.id)}
            className="w-full flex items-center justify-center gap-2 py-2 text-red-400 hover:bg-red-500/10 rounded-lg text-[11px] font-semibold transition-colors"
          >
            <Trash2 className="size-3.5" />
            Delete Text
          </button>
        </div>
      )}
    </div>
  );
}
