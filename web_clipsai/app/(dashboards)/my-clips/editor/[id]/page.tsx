"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";
import { useEditorStore } from "@/store/editorStore";
import { EditorSidebar } from "@/components/editor/EditorSidebar";
import { EditorNavbar } from "@/components/editor/EditorNavbar";
import { VideoPlayer } from "@/components/editor/VideoPlayer";
import { Timeline } from "@/components/editor/Timeline";
import { CaptionsTab } from "@/components/editor/CaptionsTab";
import { TemplatesTab } from "@/components/editor/TemplatesTab";
import { StyleTab } from "@/components/editor/StyleTab";
import { UploadsTab } from "@/components/editor/UploadsTab";
import { Loader2, AlertCircle } from "lucide-react";

export default function EditorPage() {
    const { id } = useParams();
    const { setClip, setCaptions, reset, activeTab, setActiveTab } = useEditorStore();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Bulletproof Font Loader
    useEffect(() => {
        const linkId = "google-fonts-clipsai";
        if (!document.getElementById(linkId)) {
            const link = document.createElement("link");
            link.id = linkId;
            link.rel = "stylesheet";
            link.href = "https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,900;1,900&family=Outfit:wght@800;900&family=Space+Grotesk:wght@700&family=Anton&family=Fira+Code:wght@700&family=Rubik+Mono+One&family=Lexend+Deca:wght@800&display=swap";
            document.head.appendChild(link);
        }
    }, []);

    useEffect(() => {
        async function loadData() {
            if (!id) return;
            setLoading(true);
            setError(null);

            try {
                const data: any = await api.get(`/jobs/clips/${id}/editor`);
                setClip(data.clip);
                if (data.captions) {
                    setCaptions(data.captions);
                }
                setActiveTab("captions");
            } catch (err: any) {
                console.error("Failed to load editor data:", err);
                setError(err.message || "Failed to load clip data");
            } finally {
                setLoading(false);
            }
        }

        loadData();

        return () => {
            reset();
        };
    }, [id, setClip, setCaptions, reset, setActiveTab]);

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


            <div className="flex-1 flex overflow-hidden">
                {/* Left: Icons Sidebar */}
                <EditorSidebar />
                {/* Left Panel (Active Tab Content) */}
                <div className="w-[320px] shrink-0 bg-[#1A1A1A] text-white flex flex-col overflow-hidden border-r border-white/5">
                    {activeTab === "captions" && <CaptionsTab />}
                    {activeTab === "templates" && <TemplatesTab />}
                    {activeTab === "style" && <StyleTab />}
                    {activeTab === "uploads" && <UploadsTab />}
                    {activeTab !== "captions" && activeTab !== "templates" && activeTab !== "style" && activeTab !== "uploads" && (
                        <div className="flex-1 flex flex-col items-center justify-center p-10 text-center opacity-20">
                            <div className="size-16 rounded-2xl bg-white/5 mb-4" />
                            <p className="text-[11px] font-medium uppercase tracking-widest">{activeTab}</p>
                            <p className="text-[10px] mt-2">Tools coming soon</p>
                        </div>
                    )}
                </div>

                {/* Main Editor Workspace */}
                <div className="flex-1 flex flex-col overflow-hidden">
                    <EditorNavbar />
                    <div className="flex-1 flex overflow-hidden">



                        {/* Right Panel (Video Player) */}
                        <div className="flex-1 flex flex-col min-w-0">
                            <VideoPlayer />
                        </div>

                    </div>

                    {/* Bottom Timeline */}
                    <Timeline />
                </div>
            </div>
        </div>
    );
}
