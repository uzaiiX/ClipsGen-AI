import { create } from "zustand";

export interface Word {
  word: string;
  start: number;
  end: number;
  score?: number;
}

export interface CaptionsData {
  clip_title: string;
  clip_start: number;
  clip_end: number;
  clip_duration: number;
  word_count: number;
  words: Word[];
}

export interface Clip {
  id: string;
  job_id: string;
  index: number;
  title: string;
  start_time: number;
  end_time: number;
  duration: number;
  video_filename: string;
  cropped_filename?: string;
  captions_filename?: string;
}

export interface CaptionStyle {
  id: string;
  name: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  textTransform: "uppercase" | "lowercase" | "capitalize" | "none";
  color: string;
  inactiveColor: string;
  backgroundColor: string; // Background pill color for active word (or block for dev)
  strokeColor: string;
  strokeWidth: number;
  textShadow: string;
  positionY: number; // percentage from top (e.g. 70 for 70%)
  wordsPerLine: number; // 2, 3, or 4
  animation: "pop" | "glow" | "slide" | "none";
  isCustom?: boolean;
}

export interface UploadedAsset {
  id: string;
  name: string;
  url: string; // ObjectURL/Base64
  type: "image";
  size: number;
  createdAt: number;
}

export interface VideoOverlayImage {
  id: string;
  assetId: string;
  name: string;
  url: string;
  start: number; // Playback start time in seconds
  end: number;   // Playback end time in seconds
  x: number;     // Center X percentage (0 to 100)
  y: number;     // Center Y percentage (0 to 100)
  scale: number; // Scale multiplier (0.1 to 5.0)
  rotation: number; // Rotation in degrees (0 to 360)
  opacity: number;  // Opacity (0 to 1)
  isFlipped: boolean; // Horizontal mirror state
  zIndex: number; // Render depth layering
}

export const PRESET_TEMPLATES: CaptionStyle[] = [
  {
    id: "tiktok-bold",
    name: "TikTok Bold",
    fontFamily: "'Montserrat', sans-serif",
    fontSize: 28,
    fontWeight: "900",
    textTransform: "uppercase",
    color: "#FFFF00", // Yellow
    inactiveColor: "#FFFFFF", // White
    backgroundColor: "transparent",
    strokeColor: "#000000",
    strokeWidth: 2,
    textShadow: "4px 4px 0px #000000",
    positionY: 70,
    wordsPerLine: 2,
    animation: "pop",
  },
  {
    id: "neon-cyber",
    name: "Neon Cyber",
    fontFamily: "'Space Grotesk', sans-serif",
    fontSize: 26,
    fontWeight: "700",
    textTransform: "uppercase",
    color: "#FF007F", // Neon Pink active
    inactiveColor: "#00E5FF", // Cyan inactive
    backgroundColor: "transparent",
    strokeColor: "#000000",
    strokeWidth: 1.5,
    textShadow: "0px 0px 8px rgba(255, 0, 127, 0.8), 0px 0px 15px rgba(0, 229, 255, 0.8)",
    positionY: 50,
    wordsPerLine: 3,
    animation: "glow",
  },
  {
    id: "minimal-clean",
    name: "Minimal Clean",
    fontFamily: "'Outfit', sans-serif",
    fontSize: 24,
    fontWeight: "800",
    textTransform: "capitalize",
    color: "#FFFFFF",
    inactiveColor: "rgba(255, 255, 255, 0.4)",
    backgroundColor: "transparent",
    strokeColor: "transparent",
    strokeWidth: 0,
    textShadow: "0px 2px 4px rgba(0,0,0,0.6)",
    positionY: 75,
    wordsPerLine: 3,
    animation: "none",
  },
  {
    id: "karaoke-pop",
    name: "Karaoke Pop",
    fontFamily: "'Montserrat', sans-serif",
    fontSize: 24,
    fontWeight: "900",
    textTransform: "uppercase",
    color: "#00FF00", // Bright Green active
    inactiveColor: "#888888", // Darker text
    backgroundColor: "rgba(255, 255, 255, 0.95)", // White rounded capsule behind active word
    strokeColor: "transparent",
    strokeWidth: 0,
    textShadow: "none",
    positionY: 40,
    wordsPerLine: 4,
    animation: "slide",
  },
  {
    id: "fire-flame",
    name: "Fire Flame",
    fontFamily: "'Anton', sans-serif",
    fontSize: 32,
    fontWeight: "400",
    textTransform: "uppercase",
    color: "#FF4500", // Red Orange
    inactiveColor: "#FFFFFF",
    backgroundColor: "transparent",
    strokeColor: "#000000",
    strokeWidth: 2,
    textShadow: "3px 3px 0px #FFD700",
    positionY: 65,
    wordsPerLine: 2,
    animation: "pop",
  },
  {
    id: "dev-terminal",
    name: "Dev Terminal",
    fontFamily: "'Fira Code', monospace",
    fontSize: 22,
    fontWeight: "700",
    textTransform: "none",
    color: "#00FF00",
    inactiveColor: "#004D00",
    backgroundColor: "rgba(0, 0, 0, 0.8)", // Black block backdrop for entire chunk
    strokeColor: "transparent",
    strokeWidth: 0,
    textShadow: "none",
    positionY: 20,
    wordsPerLine: 3,
    animation: "none",
  }
];

export const SEED_ASSETS: UploadedAsset[] = [
  {
    id: "seed-watermark",
    name: "ClipsGen Watermark",
    url: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=200&h=200&fit=crop",
    type: "image",
    size: 4120,
    createdAt: Date.now(),
  },
  {
    id: "seed-badge",
    name: "Neon Glow Star",
    url: "https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?w=200&h=200&fit=crop",
    type: "image",
    size: 8430,
    createdAt: Date.now(),
  },
  {
    id: "seed-check",
    name: "Subscribers Emoji",
    url: "https://images.unsplash.com/photo-1543269865-cbf427effbad?w=200&h=200&fit=crop",
    type: "image",
    size: 5120,
    createdAt: Date.now(),
  }
];

const loadInitialTemplates = (): CaptionStyle[] => {
  if (typeof window === "undefined") return PRESET_TEMPLATES;
  try {
    const saved = localStorage.getItem("clipsai_custom_templates");
    if (saved) {
      const parsed = JSON.parse(saved);
      return [...PRESET_TEMPLATES, ...parsed];
    }
  } catch (e) {
    console.error("Failed to load custom templates:", e);
  }
  return PRESET_TEMPLATES;
};

const loadInitialUploadedAssets = (): UploadedAsset[] => {
  if (typeof window === "undefined") return SEED_ASSETS;
  try {
    const saved = localStorage.getItem("clipsai_uploaded_assets");
    if (saved) {
      const parsed = JSON.parse(saved);
      return [...SEED_ASSETS, ...parsed];
    }
  } catch (e) {
    console.error("Failed to load uploaded assets:", e);
  }
  return SEED_ASSETS;
};

const loadInitialOverlays = (): VideoOverlayImage[] => {
  if (typeof window === "undefined") return [];
  try {
    const saved = localStorage.getItem("clipsai_timeline_overlays");
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error("Failed to load timeline overlays:", e);
  }
  return [];
};

interface EditorState {
  clip: Clip | null;
  captions: CaptionsData | null;
  currentTime: number;
  isPlaying: boolean;
  activeTab: string;
  
  // Custom templates states
  templates: CaptionStyle[];
  currentTemplateId: string | null;
  activeStyle: CaptionStyle;

  // Custom overlays states
  uploadedAssets: UploadedAsset[];
  overlays: VideoOverlayImage[];
  selectedOverlayId: string | null;

  setClip: (clip: Clip) => void;
  setCaptions: (captions: CaptionsData) => void;
  setCurrentTime: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setActiveTab: (tab: string) => void;
  updateWord: (index: number, newWord: string) => void;
  
  // Custom templates actions
  setTemplates: (templates: CaptionStyle[]) => void;
  setActiveTemplateId: (id: string | null) => void;
  updateActiveStyle: (styleUpdates: Partial<CaptionStyle>) => void;
  loadTemplate: (id: string) => void;
  saveCustomTemplate: (name: string) => void;
  deleteCustomTemplate: (id: string) => void;

  // Custom overlays actions
  uploadAsset: (name: string, url: string, size: number) => void;
  deleteAsset: (id: string) => void;
  addOverlayToVideo: (asset: UploadedAsset) => void;
  updateOverlay: (id: string, updates: Partial<VideoOverlayImage>) => void;
  deleteOverlay: (id: string) => void;
  setSelectedOverlayId: (id: string | null) => void;
  
  reset: () => void;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  clip: null,
  captions: null,
  currentTime: 0,
  isPlaying: false,
  activeTab: "captions",

  // Templates
  templates: loadInitialTemplates(),
  currentTemplateId: "tiktok-bold", // Default preset selected initially
  activeStyle: { ...PRESET_TEMPLATES[0] }, // Default preset style

  // Custom overlays
  uploadedAssets: loadInitialUploadedAssets(),
  overlays: loadInitialOverlays(),
  selectedOverlayId: null,

  setClip: (clip) => set({ clip }),
  setCaptions: (captions) => set({ captions }),
  setCurrentTime: (time) => set({ currentTime: time }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  updateWord: (index, newWord) => set((state) => {
    if (!state.captions) return state;
    const newWords = [...state.captions.words];
    newWords[index] = { ...newWords[index], word: newWord };
    return { captions: { ...state.captions, words: newWords } };
  }),

  // Templates actions
  setTemplates: (templates) => set({ templates }),
  setActiveTemplateId: (id) => set({ currentTemplateId: id }),
  updateActiveStyle: (styleUpdates) => set((state) => ({
    activeStyle: { ...state.activeStyle, ...styleUpdates }
  })),
  loadTemplate: (id) => {
    const template = get().templates.find((t) => t.id === id);
    if (template) {
      set({
        currentTemplateId: id,
        activeStyle: { ...template }
      });
    }
  },
  saveCustomTemplate: (name) => {
    const activeStyle = get().activeStyle;
    const customId = `custom-${Date.now()}`;
    const newTemplate: CaptionStyle = {
      ...activeStyle,
      id: customId,
      name,
      isCustom: true
    };
    
    set((state) => {
      const updatedCustom = state.templates.filter((t) => t.isCustom);
      const newCustomList = [...updatedCustom, newTemplate];
      
      if (typeof window !== "undefined") {
        localStorage.setItem("clipsai_custom_templates", JSON.stringify(newCustomList));
      }
      
      return {
        templates: [...PRESET_TEMPLATES, ...newCustomList],
        currentTemplateId: customId
      };
    });
  },
  deleteCustomTemplate: (id) => {
    set((state) => {
      const newCustomList = state.templates.filter((t) => t.isCustom && t.id !== id);
      
      if (typeof window !== "undefined") {
        localStorage.setItem("clipsai_custom_templates", JSON.stringify(newCustomList));
      }
      
      let nextTemplateId = state.currentTemplateId;
      let nextStyle = state.activeStyle;
      if (state.currentTemplateId === id) {
        nextTemplateId = "tiktok-bold";
        nextStyle = { ...PRESET_TEMPLATES[0] };
      }
      
      return {
        templates: [...PRESET_TEMPLATES, ...newCustomList],
        currentTemplateId: nextTemplateId,
        activeStyle: nextStyle
      };
    });
  },

  // Custom overlays actions
  uploadAsset: (name, url, size) => {
    const newAsset: UploadedAsset = {
      id: `asset-${Date.now()}`,
      name,
      url,
      type: "image",
      size,
      createdAt: Date.now()
    };
    set((state) => {
      // Exclude seed assets from standard saving to maintain clean store
      const userUploaded = state.uploadedAssets.filter(a => !a.id.startsWith("seed-"));
      const updatedList = [newAsset, ...userUploaded];
      
      if (typeof window !== "undefined") {
        localStorage.setItem("clipsai_uploaded_assets", JSON.stringify(updatedList));
      }
      return {
        uploadedAssets: [...SEED_ASSETS, ...updatedList]
      };
    });
  },
  deleteAsset: (id) => {
    set((state) => {
      const updatedList = state.uploadedAssets.filter((a) => a.id !== id && !a.id.startsWith("seed-"));
      if (typeof window !== "undefined") {
        localStorage.setItem("clipsai_uploaded_assets", JSON.stringify(updatedList));
      }
      return {
        uploadedAssets: [...SEED_ASSETS, ...updatedList]
      };
    });
  },
  addOverlayToVideo: (asset) => {
    const duration = get().clip?.duration || 60;
    const playhead = get().currentTime;
    // Overlay spans 4 seconds or up to video end boundary
    const overlayDuration = 4;
    const end = Math.min(playhead + overlayDuration, duration);

    // Calculate dynamic next zIndex order
    const overlays = get().overlays;
    const maxZ = overlays.reduce((max, item) => Math.max(max, item.zIndex), 0);

    const newOverlay: VideoOverlayImage = {
      id: `overlay-${Date.now()}`,
      assetId: asset.id,
      name: asset.name,
      url: asset.url,
      start: playhead,
      end: end,
      x: 50, // Default center horizontal percent
      y: 35, // Default near-top vertical percent (leaving space for bottom captions)
      scale: 0.8, // Default nice starting scale
      rotation: 0,
      opacity: 1,
      isFlipped: false,
      zIndex: maxZ + 1
    };

    set((state) => {
      const updatedList = [...state.overlays, newOverlay];
      if (typeof window !== "undefined") {
        localStorage.setItem("clipsai_timeline_overlays", JSON.stringify(updatedList));
      }
      return {
        overlays: updatedList,
        selectedOverlayId: newOverlay.id,
        activeTab: "uploads"
      };
    });
  },
  updateOverlay: (id, updates) => {
    set((state) => {
      const updatedList = state.overlays.map((item) => {
        if (item.id === id) {
          return { ...item, ...updates };
        }
        return item;
      });
      if (typeof window !== "undefined") {
        localStorage.setItem("clipsai_timeline_overlays", JSON.stringify(updatedList));
      }
      return {
        overlays: updatedList
      };
    });
  },
  deleteOverlay: (id) => {
    set((state) => {
      const updatedList = state.overlays.filter((item) => item.id !== id);
      if (typeof window !== "undefined") {
        localStorage.setItem("clipsai_timeline_overlays", JSON.stringify(updatedList));
      }
      return {
        overlays: updatedList,
        selectedOverlayId: state.selectedOverlayId === id ? null : state.selectedOverlayId
      };
    });
  },
  setSelectedOverlayId: (id) => set({ selectedOverlayId: id }),

  reset: () => set({
    clip: null,
    captions: null,
    currentTime: 0,
    isPlaying: false,
    activeTab: "captions",
    currentTemplateId: "tiktok-bold",
    activeStyle: { ...PRESET_TEMPLATES[0] },
    overlays: [],
    selectedOverlayId: null
  }),
}));
