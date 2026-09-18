"use client";

import { useEditorStore, highlightBorderRadiusPx } from "@/store/editorStore";
import { cn } from "@/lib/utils";
import { LayoutTemplate, Pencil, Trash2, Sparkles } from "lucide-react";

export function TemplatesTab() {
  const { templates, currentTemplateId, loadTemplate, setActiveTab, deleteCustomTemplate } = useEditorStore();

  const handleEditClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation(); // Avoid triggering apply template
    loadTemplate(id);
    setActiveTab("style"); // Switch to style/customizer tab
  };

  const handleDeleteClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation(); // Avoid triggering apply template
    if (confirm("Are you sure you want to delete this custom template?")) {
      deleteCustomTemplate(id);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#1A1A1A] text-white">
      {/* Header */}
      <div className="px-4 pt-4">
        <h2 className="text-base font-semibold border-b border-white/10 pb-4 mb-4 flex items-center gap-2">
          <LayoutTemplate className="size-4 text-[#00E5FF]" />
          Templates
        </h2>
      </div>

      {/* Templates Scroll Container */}
      <div className="flex-1 overflow-y-auto px-4 pb-6 flex flex-col gap-4 no-scrollbar">
        
        {/* Preset Templates */}
        <div>
          <h3 className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-2">
            Preset Templates
          </h3>
          <div className="grid grid-cols-1 gap-3">
            {templates
              .filter((t) => !t.isCustom)
              .map((template) => {
                const isSelected = currentTemplateId === template.id;
                
                // Construct preview stroke styles
                const previewStroke = template.strokeWidth > 0
                  ? { WebkitTextStroke: `${template.strokeWidth * 0.7}px ${template.strokeColor}` }
                  : {};

                // Construct preview shadow styles
                const previewShadow = template.textShadow !== "none"
                  ? { textShadow: template.textShadow }
                  : {};

                const hasPill = template.backgroundColor !== "transparent" && template.id !== "dev-terminal";
                const isDevBlock = template.id === "dev-terminal";

                return (
                  <div
                    key={template.id}
                    onClick={() => loadTemplate(template.id)}
                    className={cn(
                      "group relative flex flex-col justify-between cursor-pointer p-3 rounded-xl transition-all duration-300 border bg-[#232323] hover:bg-[#2A2A2A] overflow-hidden",
                      isSelected
                        ? "border-[#00E5FF] shadow-lg shadow-[#00E5FF]/10 bg-[#252C30]"
                        : "border-white/5 hover:border-white/10"
                    )}
                  >
                    {/* Style Live Preview Box */}
                    <div 
                      className={cn(
                        "w-full h-16 flex items-center justify-center rounded-lg mb-2 relative overflow-hidden",
                        isDevBlock ? "bg-black/85" : "bg-black/40"
                      )}
                    >
                      <div 
                        className={cn(
                          "px-2 py-1 rounded text-center select-none"
                        )}
                        style={{
                          fontFamily: template.fontFamily,
                          fontSize: `${template.fontSize * 0.65}px`,
                          fontWeight: template.fontWeight,
                          textTransform: template.textTransform,
                          color: template.color,
                          backgroundColor: hasPill ? template.backgroundColor : "transparent",
                          borderRadius: highlightBorderRadiusPx(template),
                          ...previewStroke,
                          ...previewShadow,
                        }}
                      >
                        {template.name}
                      </div>
                    </div>

                    {/* Footer / Meta info */}
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-medium text-gray-300">
                        {template.name}
                      </span>
                      
                      {/* Action edit icon */}
                      <button
                        onClick={(e) => handleEditClick(e, template.id)}
                        className={cn(
                          "p-1.5 rounded-lg text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 transition-colors opacity-0 group-hover:opacity-100",
                          isSelected ? "opacity-100 text-[#00E5FF] bg-[#00E5FF]/10" : ""
                        )}
                        title="Customize template"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        {/* Custom Saved Templates */}
        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
              My Saved Styles
            </h3>
            <span className="text-[10px] text-gray-500 bg-white/5 px-2 py-0.5 rounded-full">
              {templates.filter((t) => t.isCustom).length}
            </span>
          </div>

          {templates.filter((t) => t.isCustom).length === 0 ? (
            <div className="flex flex-col items-center justify-center p-6 text-center border border-dashed border-white/5 rounded-xl bg-white/2">
              <Sparkles className="size-5 text-gray-600 mb-2" />
              <p className="text-[11px] text-gray-500 leading-normal">
                No custom styles saved yet. Use the **Style** tab to create your own!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {templates
                .filter((t) => t.isCustom)
                .map((template) => {
                  const isSelected = currentTemplateId === template.id;
                  const previewStroke = template.strokeWidth > 0
                    ? { WebkitTextStroke: `${template.strokeWidth * 0.7}px ${template.strokeColor}` }
                    : {};
                  const previewShadow = template.textShadow !== "none"
                    ? { textShadow: template.textShadow }
                    : {};
                  const hasPill = template.backgroundColor !== "transparent";

                  return (
                    <div
                      key={template.id}
                      onClick={() => loadTemplate(template.id)}
                      className={cn(
                        "group relative flex flex-col justify-between cursor-pointer p-3 rounded-xl transition-all duration-300 border bg-[#232323] hover:bg-[#2A2A2A] overflow-hidden",
                        isSelected
                          ? "border-[#00E5FF] shadow-lg shadow-[#00E5FF]/10 bg-[#252C30]"
                          : "border-white/5 hover:border-white/10"
                      )}
                    >
                      {/* Style Preview Box */}
                      <div className="w-full h-16 bg-black/40 flex items-center justify-center rounded-lg mb-2 relative overflow-hidden">
                        <div 
                          className="px-2 py-1 rounded text-center select-none"
                          style={{
                            fontFamily: template.fontFamily,
                            fontSize: `${template.fontSize * 0.65}px`,
                            fontWeight: template.fontWeight,
                            textTransform: template.textTransform,
                            color: template.color,
                            backgroundColor: hasPill ? template.backgroundColor : "transparent",
                            borderRadius: highlightBorderRadiusPx(template),
                            ...previewStroke,
                            ...previewShadow,
                          }}
                        >
                          {template.name}
                        </div>
                      </div>

                      {/* Footer / Meta info */}
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-medium text-gray-300 truncate max-w-[150px]">
                          {template.name}
                        </span>
                        
                        <div className="flex items-center gap-1">
                          {/* Customize Button */}
                          <button
                            onClick={(e) => handleEditClick(e, template.id)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 transition-colors opacity-0 group-hover:opacity-100"
                            title="Customize template"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          
                          {/* Delete Button */}
                          <button
                            onClick={(e) => handleDeleteClick(e, template.id)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 bg-white/5 hover:bg-red-500/10 transition-colors opacity-0 group-hover:opacity-100"
                            title="Delete custom style"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
