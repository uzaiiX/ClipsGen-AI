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
  { id: "templates", icon: LayoutTemplate, label: "Templates" },
  { id: "style", icon: Palette, label: "Style" },
  { id: "captions", icon: Captions, label: "Captions" },
  { id: "uploads", icon: CloudUpload, label: "Uploads" },
  { id: "elements", icon: Component, label: "Elements" },
  { id: "b-roll", icon: Film, label: "B-Roll" },
  { id: "text", icon: Type, label: "Text" },
  { id: "audio", icon: Music, label: "Audio" },
  { id: "effects", icon: Sparkles, label: "Effects" },
  { id: "transitions", icon: Layers, label: "Transitions" },
  { id: "details", icon: ReceiptText, label: "Details" }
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
            </button>
          );
        })}
      </div>
    </aside>
  );
}
