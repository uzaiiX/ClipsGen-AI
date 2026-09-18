"use client";

import { useState } from "react";
import { useEditorStore, CaptionStyle } from "@/store/editorStore";
import { cn } from "@/lib/utils";
import { Palette, Sparkles, Check, Save, Undo2, LayoutTemplate } from "lucide-react";

const FONTS = [
  { id: "'Montserrat', sans-serif", name: "Montserrat" },
  { id: "'Anton', sans-serif", name: "Anton" },
  { id: "'Outfit', sans-serif", name: "Outfit" },
  { id: "'Space Grotesk', sans-serif", name: "Space Grotesk" },
  { id: "'Cinzel', serif", name: "Cinzel" },
  { id: "'Permanent Marker', cursive", name: "Permanent Marker" },
  { id: "'Pacifico', cursive", name: "Pacifico" },
  { id: "'Nerko One', cursive", name: "Nerko One" },
  { id: "'Jersey 10', sans-serif", name: "Jersey 10" },
  { id: "'New Amsterdam', sans-serif", name: "New Amsterdam" },
  { id: "'Sniglet', sans-serif", name: "Sniglet" },
  { id: "'Ubuntu', sans-serif", name: "Ubuntu" },
  { id: "'Roboto', sans-serif", name: "Roboto" },
  { id: "'Fira Code', monospace", name: "Fira Code" },
  { id: "'Rubik Mono One', sans-serif", name: "Rubik Mono One" },
  { id: "system-ui, sans-serif", name: "Inter" },
];

const SHADOW_PRESETS = [
  { id: "none", name: "None" },
  { id: "0px 2px 4px rgba(0,0,0,0.6)", name: "Soft Shadow" },
  { id: "4px 4px 0px #000000", name: "Heavy Retro" },
  { id: "0px 0px 8px rgba(255, 0, 127, 0.8), 0px 0px 15px rgba(0, 229, 255, 0.8)", name: "Cyber Glow" }
];

const ANIMATION_PRESETS = [
  { id: "pop", name: "Pop Scale" },
  { id: "glow", name: "Neon Glow Pulse" },
  { id: "none", name: "None" }
];

const COLOR_SWATCHES = [
  "#FFFF00", // Yellow
  "#FF007F", // Neon Pink
  "#00E5FF", // Neon Cyan
  "#00FF00", // Neon Green
  "#FF4500", // Flame Orange
  "#FFFFFF", // White
  "#000000", // Black
];

const BG_COLOR_SWATCHES = [
  { value: "transparent", name: "None" },
  { value: "rgba(255, 255, 255, 0.95)", name: "White Pill" },
  { value: "rgba(0, 0, 0, 0.8)", name: "Black Block" },
  { value: "rgba(0, 229, 255, 0.2)", name: "Cyan Pill" },
];

export function StyleTab() {
  const { activeStyle, updateActiveStyle, saveCustomTemplate, setActiveTab } = useEditorStore();
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [templateName, setTemplateName] = useState("");

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateName.trim()) return;
    saveCustomTemplate(templateName.trim());
    setTemplateName("");
    setShowSaveDialog(false);
    setActiveTab("templates"); // Redirect to templates view
  };

  return (
    <div className="flex flex-col h-full bg-[#1A1A1A] text-white">
      {/* Header */}
      <div className="px-4 pt-4 shrink-0">
        <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Palette className="size-4 text-[#00E5FF]" />
            Style Settings
          </h2>
          
          <button
            onClick={() => setActiveTab("templates")}
            className="text-[11px] text-[#00E5FF] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <LayoutTemplate className="size-3" /> Back
          </button>
        </div>
      </div>

      {/* Editor customizer section */}
      <div className="flex-1 overflow-y-auto px-4 pb-6 flex flex-col gap-5 no-scrollbar">
        

        {/* 1. Typography Selection */}
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Font Family</label>
          <div className="relative">
            <select
              value={activeStyle.fontFamily}
              onChange={(e) => updateActiveStyle({ fontFamily: e.target.value })}
              className="w-full bg-[#232323] text-xs text-white border border-white/5 rounded-xl p-2.5 outline-none cursor-pointer focus:border-[#00E5FF]/50 transition-colors"
            >
              {FONTS.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 2. Text Sizing Slider */}
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[11px]">
            <span className="font-semibold text-gray-500 uppercase tracking-wider">Font Size</span>
            <span className="text-[#00E5FF] font-medium font-mono">{activeStyle.fontSize}px</span>
          </div>
          <input
            type="range"
            min="16"
            max="48"
            step="1"
            value={activeStyle.fontSize}
            onChange={(e) => updateActiveStyle({ fontSize: parseInt(e.target.value) })}
            className="w-full h-1.5 bg-[#232323] rounded-lg appearance-none cursor-pointer accent-[#00E5FF]"
          />
        </div>

        {/* 3. Word Level Configuration */}
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Words Per Line</label>
          <div className="flex bg-[#232323] p-1 rounded-xl w-full border border-white/5">
            {[2, 3, 4].map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => updateActiveStyle({ wordsPerLine: size })}
                className={cn(
                  "flex-1 py-1.5 text-[11px] font-semibold rounded-lg transition-all duration-200 cursor-pointer",
                  activeStyle.wordsPerLine === size
                    ? "bg-[#2D2D2D] text-[#00E5FF] shadow-sm"
                    : "text-gray-400 hover:text-white"
                )}
              >
                {size} Words
              </button>
            ))}
          </div>
        </div>

        {/* 4. Text Transform Case */}
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Text Case</label>
          <div className="flex bg-[#232323] p-1 rounded-xl w-full border border-white/5">
            {[
              { id: "uppercase", name: "AA" },
              { id: "lowercase", name: "aa" },
              { id: "capitalize", name: "Aa" },
              { id: "none", name: "Normal" }
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => updateActiveStyle({ textTransform: c.id as any })}
                className={cn(
                  "flex-1 py-1.5 text-[11px] font-semibold rounded-lg transition-all duration-200 cursor-pointer",
                  activeStyle.textTransform === c.id
                    ? "bg-[#2D2D2D] text-[#00E5FF] shadow-sm"
                    : "text-gray-400 hover:text-white"
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* 5. Active Spoken Color & Swatches */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Spoken Word Color</label>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={activeStyle.color}
                onChange={(e) => updateActiveStyle({ color: e.target.value })}
                className="size-5 rounded border border-white/10 overflow-hidden cursor-pointer"
              />
              <span className="text-[10px] font-mono text-gray-400">{activeStyle.color.toUpperCase()}</span>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap mt-1">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                onClick={() => updateActiveStyle({ color: swatch })}
                className={cn(
                  "size-6 rounded-full border transition-all relative flex items-center justify-center cursor-pointer",
                  swatch === "#000000" ? "border-white/20" : "border-transparent",
                  activeStyle.color.toUpperCase() === swatch.toUpperCase() ? "scale-110 ring-2 ring-[#00E5FF]" : "hover:scale-105"
                )}
                style={{ backgroundColor: swatch }}
              >
                {activeStyle.color.toUpperCase() === swatch.toUpperCase() && (
                  <Check className={cn("size-3", swatch === "#FFFFFF" || swatch === "#FFFF00" || swatch === "#00E5FF" || swatch === "#00FF00" ? "text-black" : "text-white")} />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 6. Inactive Unspoken Color */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Unspoken Word Color</label>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={activeStyle.inactiveColor.startsWith("rgba") ? "#FFFFFF" : activeStyle.inactiveColor}
                onChange={(e) => updateActiveStyle({ inactiveColor: e.target.value })}
                className="size-5 rounded border border-white/10 overflow-hidden cursor-pointer"
              />
              <span className="text-[10px] font-mono text-gray-400">
                {activeStyle.inactiveColor.includes("rgba") ? "Opacity White" : activeStyle.inactiveColor.toUpperCase()}
              </span>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap mt-1">
            {["#FFFFFF", "rgba(255, 255, 255, 0.4)", "#888888", "#004D00", "#00E5FF"].map((swatch) => (
              <button
                key={swatch}
                onClick={() => updateActiveStyle({ inactiveColor: swatch })}
                className={cn(
                  "size-6 rounded-full border border-transparent transition-all relative flex items-center justify-center cursor-pointer bg-neutral-800",
                  activeStyle.inactiveColor === swatch ? "scale-110 ring-2 ring-[#00E5FF]" : "hover:scale-105"
                )}
              >
                <div className="size-full rounded-full" style={{ backgroundColor: swatch.includes("rgba") ? "rgba(255,255,255,0.4)" : swatch }} />
                {activeStyle.inactiveColor === swatch && (
                  <Check className={cn("absolute size-3 text-black", swatch === "#004D00" ? "text-white" : "")} />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 7. Active Word Background Capsule (Opus Style) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Highlight Backdrop</label>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={activeStyle.backgroundColor.startsWith("rgba") ? "#FFFFFF" : activeStyle.backgroundColor === "transparent" ? "#FFFFFF" : activeStyle.backgroundColor}
                onChange={(e) => updateActiveStyle({ backgroundColor: e.target.value })}
                disabled={activeStyle.backgroundColor === "transparent"}
                className="size-5 rounded border border-white/10 overflow-hidden cursor-pointer disabled:opacity-40"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-1">
            {BG_COLOR_SWATCHES.map((swatch) => {
              const isSelected = activeStyle.backgroundColor === swatch.value;
              return (
                <button
                  key={swatch.value}
                  onClick={() => updateActiveStyle({ backgroundColor: swatch.value })}
                  className={cn(
                    "py-1.5 px-2 rounded-lg border text-[10px] font-semibold text-center cursor-pointer transition-all truncate",
                    isSelected 
                      ? "border-[#00E5FF] bg-[#00E5FF]/10 text-white font-bold" 
                      : "border-white/5 bg-[#232323] text-gray-400 hover:text-white"
                  )}
                >
                  {swatch.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 7b. Highlight box corners */}
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
            Highlight Corners
          </label>
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: "soft" as const, name: "Soft", radius: "6px" },
              { id: "pill" as const, name: "Full pill", radius: "999px" },
            ]).map((opt) => {
              const hasBackdrop = activeStyle.backgroundColor !== "transparent";
              const isSelected = (activeStyle.highlightRadius ?? "soft") === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!hasBackdrop}
                  onClick={() => updateActiveStyle({ highlightRadius: opt.id })}
                  className={cn(
                    "flex flex-col items-center gap-1.5 py-2 px-2 rounded-lg border text-[10px] font-semibold cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed",
                    isSelected && hasBackdrop
                      ? "border-[#00E5FF] bg-[#00E5FF]/10 text-white"
                      : "border-white/5 bg-[#232323] text-gray-400 hover:text-white"
                  )}
                >
                  <span
                    className="h-5 w-full max-w-[72px] bg-white"
                    style={{ borderRadius: opt.radius }}
                  />
                  {opt.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 8. Text Outline / Stroke */}
        <div className="flex flex-col gap-3 p-3 bg-black/20 rounded-xl border border-white/5">
          <div className="flex justify-between text-[11px]">
            <span className="font-semibold text-gray-500 uppercase tracking-wider">Outline Thickness</span>
            <span className="text-[#00E5FF] font-medium font-mono">{activeStyle.strokeWidth}px</span>
          </div>
          <input
            type="range"
            min="0"
            max="4"
            step="0.5"
            value={activeStyle.strokeWidth}
            onChange={(e) => updateActiveStyle({ strokeWidth: parseFloat(e.target.value) })}
            className="w-full h-1.5 bg-[#232323] rounded-lg appearance-none cursor-pointer accent-[#00E5FF]"
          />
          
          {activeStyle.strokeWidth > 0 && (
            <div className="flex items-center justify-between mt-1">
              <span className="text-[11px] font-semibold text-gray-400">Outline Color</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={activeStyle.strokeColor}
                  onChange={(e) => updateActiveStyle({ strokeColor: e.target.value })}
                  className="size-5 rounded border border-white/10 overflow-hidden cursor-pointer"
                />
                <span className="text-[10px] font-mono text-gray-400">{activeStyle.strokeColor.toUpperCase()}</span>
              </div>
            </div>
          )}
        </div>

        {/* 9. Text Shadow & Drop Glow Presets */}
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Effects & Shadows</label>
          <select
            value={activeStyle.textShadow}
            onChange={(e) => updateActiveStyle({ textShadow: e.target.value })}
            className="w-full bg-[#232323] text-xs text-white border border-white/5 rounded-xl p-2.5 outline-none cursor-pointer"
          >
            {SHADOW_PRESETS.map((shadow) => (
              <option key={shadow.id} value={shadow.id}>
                {shadow.name}
              </option>
            ))}
          </select>
        </div>

        {/* 10. Playback Pop Animations */}
        <div className="flex flex-col gap-2">
          <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Word Animation</label>
          <select
            value={activeStyle.animation}
            onChange={(e) => updateActiveStyle({ animation: e.target.value as any })}
            className="w-full bg-[#232323] text-xs text-white border border-white/5 rounded-xl p-2.5 outline-none cursor-pointer"
          >
            {ANIMATION_PRESETS.map((anim) => (
              <option key={anim.id} value={anim.id}>
                {anim.name}
              </option>
            ))}
          </select>
        </div>

        {/* 11. Y Position vertical alignment */}
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[11px]">
            <span className="font-semibold text-gray-500 uppercase tracking-wider">Vertical Position</span>
            <span className="text-[#00E5FF] font-medium font-mono">{activeStyle.positionY}%</span>
          </div>
          <input
            type="range"
            min="10"
            max="90"
            step="1"
            value={activeStyle.positionY}
            onChange={(e) => updateActiveStyle({ positionY: parseInt(e.target.value) })}
            className="w-full h-1.5 bg-[#232323] rounded-lg appearance-none cursor-pointer accent-[#00E5FF]"
          />
          <div className="flex justify-between text-[9px] text-gray-500">
            <span>Top</span>
            <span>Middle</span>
            <span>Bottom</span>
          </div>
        </div>

        {/* Save/Reset Actions Panel (Relocated to the bottom for optimal UX) */}
        <div className="border-t border-white/5 pt-5 mt-3 flex flex-col gap-3">
          {!showSaveDialog ? (
            <div className="flex gap-2">
              <button
                onClick={() => setShowSaveDialog(true)}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 bg-[#00E5FF] text-black hover:bg-[#00c2d9] transition-all rounded-xl font-bold text-xs cursor-pointer shadow-md shadow-[#00E5FF]/10"
              >
                <Save className="size-3.5" /> Save Style as Template
              </button>
            </div>
          ) : (
            <form onSubmit={handleSaveSubmit} className="p-3.5 bg-black/40 rounded-xl border border-white/10 flex flex-col gap-3 animate-fadeIn">
              <p className="text-[11px] font-semibold text-gray-300">Name your custom style</p>
              <input
                type="text"
                placeholder="e.g. TikTok Yellow pop"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                className="bg-black/40 text-xs text-white border border-white/10 rounded-lg p-2 focus:border-[#00E5FF] outline-none"
                autoFocus
                required
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowSaveDialog(false)}
                  className="py-1 px-3 rounded-lg text-[10px] bg-white/5 hover:bg-white/10 text-gray-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-1 px-3 rounded-lg text-[10px] bg-[#00E5FF] text-black font-semibold hover:bg-[#00c2d9] cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
          )}
        </div>

      </div>
    </div>
  );
}
