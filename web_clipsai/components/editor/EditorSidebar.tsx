"use client";

import { motion } from "motion/react";
import {
  Film,
  LayoutTemplate,
  Component,
  Music,
  Type,
  Captions,
  Sparkles,
  ArrowLeftRight,
  Filter,
  Palette,
  CloudUpload,
  Layers,
  Info,
  ReceiptText
} from "lucide-react";
import { useEditorStore } from "@/store/editorStore";
import { cn } from "@/lib/utils";
import Image from "next/image";

const tabs = [
  { id: "templates", icon: LayoutTemplate, label: "Templates", phase: 1 as const },
  { id: "style", icon: Palette, label: "Style", phase: 1 as const },
  { id: "captions", icon: Captions, label: "Captions", phase: 1 as const },
  { id: "uploads", icon: CloudUpload, label: "Uploads", phase: 1 as const },
  { id: "text", icon: Type, label: "Text", phase: 1 as const },
  { id: "audio", icon: Music, label: "Audio", phase: 1 as const },
  { id: "details", icon: ReceiptText, label: "Details", phase: 1 as const },
  { id: "elements", icon: Component, label: "Elements", phase: 2 as const },
  { id: "b-roll", icon: Film, label: "B-Roll", phase: 2 as const },
  { id: "effects", icon: Sparkles, label: "Effects", phase: 2 as const },
  { id: "transitions", icon: Layers, label: "Transitions", phase: 2 as const },
];

export function EditorSidebar() {
  const { activeTab, setActiveTab } = useEditorStore();

  return (
    <aside className="w-[84px] shrink-0 bg-[#0F0F0F] text-white/80 flex flex-col items-center py-2 gap-4 border-r border-white/5">

      <div className="border-b border-white/20 pb-3">
        <Image
          src="/logo.png"
          alt="logo"
          width={40}
          height={40}
        />
      </div>

      <div className="flex flex-col gap-2 overflow-y-auto no-scrollbar">


        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "group relative flex flex-col items-center justify-center cursor-pointer p-1 w-15 aspect-square rounded-md transition-all duration-200",
                active
                  ? "bg-primary text-black"
                  : "hover:bg-white/5"
              )}
            >
              <div className="">
                <Icon className="size-5" />
              </div>
              <span className="text-[12px] font-medium scale-[0.9]">
                {tab.label}
              </span>
              {tab.phase === 2 && (
                <span className="absolute top-1 right-1 text-[7px] font-bold text-gray-500 bg-white/10 px-1 rounded">
                  v2
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
