import { create } from "zustand";
import {
  type EditorAudio,
  type EditorStateV1,
  type EditorTrim,
  type VideoOverlayText,
  buildEditorStateV1,
  defaultAudio,
  defaultTrim,
  fingerprintEditorState,
  isEditorStateV1,
} from "@/lib/editor-state";
import { aspectLabel, inferClipAspect } from "@/lib/clip-aspect";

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
  crop_w?: number;
  crop_h?: number;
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
  backgroundColor: string;
  strokeColor: string;
  strokeWidth: number;
  textShadow: string;
  positionY: number;
  wordsPerLine: number;
  animation: "pop" | "glow" | "slide" | "none";
  /** Highlight box corners: soft = 6px, pill = fully rounded capsule. */
  highlightRadius: "soft" | "pill";
  isCustom?: boolean;
}

export function highlightBorderRadiusPx(style: Pick<CaptionStyle, "highlightRadius" | "backgroundColor">): string {
  if (style.backgroundColor === "transparent") return "0px";
  return style.highlightRadius === "pill" ? "999px" : "6px";
}

export interface UploadedAsset {
  id: string;
  name: string;
  url: string;
  type: "image" | "audio";
  size: number;
  createdAt: number;
}

export interface VideoOverlayImage {
  id: string;
  assetId: string;
  name: string;
  url: string;
  start: number;
  end: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  isFlipped: boolean;
  zIndex: number;
}

export const PRESET_TEMPLATES: CaptionStyle[] = [
  {
    id: "tiktok-bold",
    name: "TikTok Bold",
    fontFamily: "'Montserrat', sans-serif",
    fontSize: 28,
    fontWeight: "900",
    textTransform: "uppercase",
    color: "#FFFF00",
    inactiveColor: "#FFFFFF",
    backgroundColor: "transparent",
    strokeColor: "#000000",
    strokeWidth: 2,
    textShadow: "4px 4px 0px #000000",
    positionY: 70,
    wordsPerLine: 2,
    animation: "pop",
    highlightRadius: "soft",
  },
  {
    id: "neon-cyber",
    name: "Neon Cyber",
    fontFamily: "'Space Grotesk', sans-serif",
    fontSize: 26,
    fontWeight: "700",
    textTransform: "uppercase",
    color: "#FF007F",
    inactiveColor: "#00E5FF",
    backgroundColor: "transparent",
    strokeColor: "#000000",
    strokeWidth: 1.5,
    textShadow: "0px 0px 8px rgba(255, 0, 127, 0.8), 0px 0px 15px rgba(0, 229, 255, 0.8)",
    positionY: 50,
    wordsPerLine: 3,
    animation: "glow",
    highlightRadius: "soft",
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
    highlightRadius: "soft",
  },
  {
    id: "karaoke-pop",
    name: "Karaoke Pop",
    fontFamily: "'Montserrat', sans-serif",
    fontSize: 24,
    fontWeight: "900",
    textTransform: "uppercase",
    color: "#00FF00",
    inactiveColor: "#888888",
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    strokeColor: "transparent",
    strokeWidth: 0,
    textShadow: "none",
    positionY: 40,
    wordsPerLine: 4,
    animation: "slide",
    highlightRadius: "soft",
  },
  {
    id: "fire-flame",
    name: "Fire Flame",
    fontFamily: "'Anton', sans-serif",
    fontSize: 32,
    fontWeight: "400",
    textTransform: "uppercase",
    color: "#FF4500",
    inactiveColor: "#FFFFFF",
    backgroundColor: "transparent",
    strokeColor: "#000000",
    strokeWidth: 2,
    textShadow: "3px 3px 0px #FFD700",
    positionY: 65,
    wordsPerLine: 2,
    animation: "pop",
    highlightRadius: "soft",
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
    backgroundColor: "rgba(0, 0, 0, 0.8)",
    strokeColor: "transparent",
    strokeWidth: 0,
    textShadow: "none",
    positionY: 20,
    wordsPerLine: 3,
    animation: "none",
    highlightRadius: "soft",
  },
];

export function normalizeCaptionStyle(style: Partial<CaptionStyle> | CaptionStyle): CaptionStyle {
  return {
    ...PRESET_TEMPLATES[0],
    ...style,
    highlightRadius: style.highlightRadius === "pill" ? "pill" : "soft",
  };
}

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
  },
];

const MAX_HISTORY = 50;

type UndoableSnapshot = {
  captions: CaptionsData | null;
  overlays: VideoOverlayImage[];
  textOverlays: VideoOverlayText[];
  currentTemplateId: string | null;
  activeStyle: CaptionStyle;
  trim: EditorTrim;
  audio: EditorAudio;
  clipTitle: string;
};

const loadInitialTemplates = (): CaptionStyle[] => {
  if (typeof window === "undefined") return PRESET_TEMPLATES;
  try {
    const saved = localStorage.getItem("clipsai_custom_templates");
    if (saved) {
      const custom = (JSON.parse(saved) as CaptionStyle[]).map((t) =>
        normalizeCaptionStyle({ ...t, isCustom: true })
      );
      return [...PRESET_TEMPLATES, ...custom];
    }
  } catch (e) {
    console.error("Failed to load custom templates:", e);
  }
  return PRESET_TEMPLATES;
};

const loadInitialUploadedAssets = (): UploadedAsset[] => SEED_ASSETS;

const cloneSnapshot = (state: UndoableSnapshot): UndoableSnapshot =>
  JSON.parse(JSON.stringify(state));

interface EditorState extends UndoableSnapshot {
  clip: Clip | null;
  currentTime: number;
  isPlaying: boolean;
  activeTab: string;
  isDirty: boolean;
  lastSavedFingerprint: string;
  previewWidth: number;
  previewAspectLabel: string;
  previewFitNonce: number;
  templates: CaptionStyle[];
  uploadedAssets: UploadedAsset[];
  selectedOverlayId: string | null;
  selectedTextOverlayId: string | null;
  historyPast: UndoableSnapshot[];
  historyFuture: UndoableSnapshot[];

  setClip: (clip: Clip) => void;
  setCaptions: (captions: CaptionsData, options?: { skipPersist?: boolean }) => void;
  setClipTitle: (title: string) => void;
  setTrim: (trim: Partial<EditorTrim>) => void;
  setAudio: (audio: Partial<EditorAudio>) => void;
  setMusicTrack: (track: EditorAudio["musicTrack"]) => void;
  setPreviewWidth: (width: number) => void;
  setPreviewAspectLabel: (label: string) => void;
  requestPreviewFit: () => void;
  setCurrentTime: (time: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setActiveTab: (tab: string) => void;
  updateWord: (index: number, newWord: string) => void;
  setTemplates: (templates: CaptionStyle[]) => void;
  setActiveTemplateId: (id: string | null) => void;
  updateActiveStyle: (styleUpdates: Partial<CaptionStyle>) => void;
  loadTemplate: (id: string) => void;
  saveCustomTemplate: (name: string) => void;
  deleteCustomTemplate: (id: string) => void;
  uploadAsset: (name: string, url: string, size: number, type?: "image" | "audio", id?: string) => UploadedAsset;
  deleteAsset: (id: string) => void;
  addOverlayToVideo: (asset: UploadedAsset) => void;
  updateOverlay: (id: string, updates: Partial<VideoOverlayImage>) => void;
  deleteOverlay: (id: string) => void;
  splitOverlayAtPlayhead: () => void;
  setSelectedOverlayId: (id: string | null) => void;
  addTextOverlay: (text?: string) => void;
  updateTextOverlay: (id: string, updates: Partial<VideoOverlayText>, options?: { silent?: boolean }) => void;
  deleteTextOverlay: (id: string) => void;
  setSelectedTextOverlayId: (id: string | null) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  getEditorStateV1: () => ReturnType<typeof buildEditorStateV1> | null;
  hydrateFromEditorState: (state: EditorStateV1) => void;
  markClean: () => void;
  reset: () => void;
}

const buildSessionFromState = (state: EditorState): UndoableSnapshot => ({
  captions: state.captions,
  overlays: state.overlays,
  textOverlays: state.textOverlays,
  currentTemplateId: state.currentTemplateId,
  activeStyle: state.activeStyle,
  trim: state.trim,
  audio: state.audio,
  clipTitle: state.clipTitle,
});

const takeSnapshot = (state: EditorState): UndoableSnapshot =>
  cloneSnapshot(buildSessionFromState(state));

function assetsFromState(
  overlays: VideoOverlayImage[],
  audio: EditorAudio
): UploadedAsset[] {
  const seen = new Set<string>();
  const extra: UploadedAsset[] = [];
  for (const overlay of overlays) {
    if (!overlay.assetId || overlay.assetId.startsWith("seed-") || seen.has(overlay.assetId)) continue;
    seen.add(overlay.assetId);
    extra.push({
      id: overlay.assetId,
      name: overlay.name,
      url: overlay.url,
      type: "image",
      size: 0,
      createdAt: Date.now(),
    });
  }
  if (audio.musicTrack && !seen.has(audio.musicTrack.assetId)) {
    extra.push({
      id: audio.musicTrack.assetId,
      name: audio.musicTrack.name,
      url: audio.musicTrack.url,
      type: "audio",
      size: 0,
      createdAt: Date.now(),
    });
  }
  return [...SEED_ASSETS, ...extra];
}

export const useEditorStore = create<EditorState>((set, get) => {
  const syncDirty = () => {
    const current = get().getEditorStateV1();
    const fp = current ? fingerprintEditorState(current) : "";
    set({ isDirty: fp !== get().lastSavedFingerprint });
  };

  const commitChange = (partial: Partial<EditorState>, recordHistory = true) => {
    if (recordHistory) {
      const snap = takeSnapshot(get());
      set((s) => ({
        ...partial,
        historyPast: [...s.historyPast, snap].slice(-MAX_HISTORY),
        historyFuture: [],
      }));
    } else {
      set(partial);
    }
    syncDirty();
  };

  return {
    clip: null,
    captions: null,
    currentTime: 0,
    isPlaying: false,
    activeTab: "captions",
    isDirty: false,
    lastSavedFingerprint: "",
    previewWidth: 260,
    previewAspectLabel: "9:16",
    previewFitNonce: 0,
    clipTitle: "",
    templates: loadInitialTemplates(),
    currentTemplateId: "tiktok-bold",
    activeStyle: { ...PRESET_TEMPLATES[0] },
    uploadedAssets: loadInitialUploadedAssets(),
    overlays: [],
    textOverlays: [],
    selectedOverlayId: null,
    selectedTextOverlayId: null,
    trim: { start: 0, end: 60 },
    audio: defaultAudio(),
    historyPast: [],
    historyFuture: [],

    setClip: (clip) => {
      set({
        clip,
        clipTitle: clip.title,
        overlays: [],
        textOverlays: [],
        currentTemplateId: "tiktok-bold",
        activeStyle: { ...PRESET_TEMPLATES[0] },
        trim: defaultTrim(clip.duration),
        audio: defaultAudio(),
        captions: null,
        selectedOverlayId: null,
        selectedTextOverlayId: null,
        currentTime: 0,
        isPlaying: false,
        isDirty: false,
        lastSavedFingerprint: "",
        historyPast: [],
        historyFuture: [],
      });
    },

    setCaptions: (captions) => {
      set({ captions });
    },

    setClipTitle: (title) => commitChange({ clipTitle: title }),

    setTrim: (trim) => {
      const state = get();
      const duration = state.clip?.duration ?? state.trim.end;
      const next = {
        start: trim.start ?? state.trim.start,
        end: trim.end ?? state.trim.end,
      };
      commitChange({
        trim: {
          start: Math.max(0, Math.min(next.start, duration)),
          end: Math.max(next.start + 0.5, Math.min(next.end, duration)),
        },
      });
    },

    setAudio: (audio) =>
      commitChange({ audio: { ...get().audio, ...audio } }),

    setMusicTrack: (track) =>
      commitChange({ audio: { ...get().audio, musicTrack: track } }),

    setPreviewWidth: (width) => {
      if (width <= 0) return;
      set({ previewWidth: width });
    },

    setPreviewAspectLabel: (label) => {
      if (!label || get().previewAspectLabel === label) return;
      set({ previewAspectLabel: label });
    },

    requestPreviewFit: () => set({ previewFitNonce: get().previewFitNonce + 1 }),

    setCurrentTime: (time) => {
      const { trim } = get();
      set({ currentTime: Math.max(trim.start, Math.min(time, trim.end)) });
    },

    setIsPlaying: (playing) => set({ isPlaying: playing }),
    setActiveTab: (tab) => set({ activeTab: tab }),

    updateWord: (index, newWord) => {
      const state = get();
      if (!state.captions) return;
      const newWords = [...state.captions.words];
      newWords[index] = { ...newWords[index], word: newWord };
      commitChange({ captions: { ...state.captions, words: newWords } });
    },

    setTemplates: (templates) => set({ templates }),
    setActiveTemplateId: (id) => set({ currentTemplateId: id }),

    updateActiveStyle: (styleUpdates) =>
      commitChange({ activeStyle: { ...get().activeStyle, ...styleUpdates } }),

    loadTemplate: (id) => {
      const template = get().templates.find((t) => t.id === id);
      if (template) {
        commitChange({
          currentTemplateId: id,
          activeStyle: normalizeCaptionStyle(template),
        });
      }
    },

    saveCustomTemplate: (name) => {
      const activeStyle = get().activeStyle;
      const customId = `custom-${Date.now()}`;
      const newTemplate: CaptionStyle = { ...activeStyle, id: customId, name, isCustom: true };
      set((state) => {
        const updatedCustom = state.templates.filter((t) => t.isCustom);
        const newCustomList = [...updatedCustom, newTemplate];
        if (typeof window !== "undefined") {
          localStorage.setItem("clipsai_custom_templates", JSON.stringify(newCustomList));
        }
        return {
          templates: [...PRESET_TEMPLATES, ...newCustomList],
          currentTemplateId: customId,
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
          activeStyle: nextStyle,
        };
      });
    },

    uploadAsset: (name, url, size, type = "image", id) => {
      const newAsset: UploadedAsset = {
        id: id ?? `asset-${Date.now()}`,
        name,
        url,
        type,
        size,
        createdAt: Date.now(),
      };
      set((state) => {
        const userUploaded = state.uploadedAssets.filter((a) => !a.id.startsWith("seed-"));
        const updatedList = [newAsset, ...userUploaded.filter((a) => a.id !== newAsset.id)];
        return { uploadedAssets: [...SEED_ASSETS, ...updatedList] };
      });
      return newAsset;
    },

    deleteAsset: (id) => {
      set((state) => {
        const updatedList = state.uploadedAssets.filter(
          (a) => a.id !== id && !a.id.startsWith("seed-")
        );
        return { uploadedAssets: [...SEED_ASSETS, ...updatedList] };
      });
    },

    addOverlayToVideo: (asset) => {
      const state = get();
      const duration = state.clip?.duration || 60;
      const playhead = Math.max(state.trim.start, state.currentTime);
      const end = Math.min(playhead + 4, state.trim.end, duration);
      const maxZ = state.overlays.reduce((max, item) => Math.max(max, item.zIndex), 0);
      const newOverlay: VideoOverlayImage = {
        id: `overlay-${Date.now()}`,
        assetId: asset.id,
        name: asset.name,
        url: asset.url,
        start: playhead,
        end,
        x: 50,
        y: 35,
        scale: 0.8,
        rotation: 0,
        opacity: 1,
        isFlipped: false,
        zIndex: maxZ + 1,
      };
      commitChange({
        overlays: [...state.overlays, newOverlay],
        selectedOverlayId: newOverlay.id,
        selectedTextOverlayId: null,
        activeTab: "uploads",
      });
    },

    updateOverlay: (id, updates) => {
      commitChange({
        overlays: get().overlays.map((item) =>
          item.id === id ? { ...item, ...updates } : item
        ),
      }, false);
    },

    deleteOverlay: (id) =>
      commitChange({
        overlays: get().overlays.filter((item) => item.id !== id),
        selectedOverlayId: get().selectedOverlayId === id ? null : get().selectedOverlayId,
      }),

    splitOverlayAtPlayhead: () => {
      const state = get();
      const id = state.selectedOverlayId;
      if (!id) return;
      const overlay = state.overlays.find((o) => o.id === id);
      if (!overlay) return;
      const t = state.currentTime;
      if (t <= overlay.start + 0.2 || t >= overlay.end - 0.2) return;
      const left: VideoOverlayImage = { ...overlay, end: t };
      const right: VideoOverlayImage = {
        ...overlay,
        id: `overlay-${Date.now()}`,
        start: t,
      };
      commitChange({
        overlays: [
          ...state.overlays.filter((o) => o.id !== id),
          left,
          right,
        ],
        selectedOverlayId: right.id,
      });
    },

    setSelectedOverlayId: (id) =>
      set({ selectedOverlayId: id, selectedTextOverlayId: id ? null : get().selectedTextOverlayId }),

    addTextOverlay: (text = "Your text") => {
      const state = get();
      const duration = state.clip?.duration || 60;
      const playhead = Math.max(state.trim.start, state.currentTime);
      const end = Math.min(playhead + 4, state.trim.end, duration);
      const maxZ = [...state.overlays, ...state.textOverlays].reduce(
        (max, item) => Math.max(max, item.zIndex),
        0
      );
      const newText: VideoOverlayText = {
        id: `text-${Date.now()}`,
        text,
        fontFamily: "'Montserrat', sans-serif",
        fontSize: 28,
        fontWeight: "900",
        textTransform: "uppercase",
        color: "#FFFFFF",
        strokeColor: "#000000",
        strokeWidth: 2,
        textShadow: "2px 2px 0px #000000",
        backgroundColor: "transparent",
        start: playhead,
        end,
        x: 50,
        y: 25,
        scale: 1,
        rotation: 0,
        opacity: 1,
        zIndex: maxZ + 1,
      };
      commitChange({
        textOverlays: [...state.textOverlays, newText],
        selectedTextOverlayId: newText.id,
        selectedOverlayId: null,
        activeTab: "text",
      });
    },

    updateTextOverlay: (id, updates, options) => {
      commitChange(
        {
          textOverlays: get().textOverlays.map((item) =>
            item.id === id ? { ...item, ...updates } : item
          ),
        },
        !options?.silent
      );
    },

    deleteTextOverlay: (id) =>
      commitChange({
        textOverlays: get().textOverlays.filter((item) => item.id !== id),
        selectedTextOverlayId:
          get().selectedTextOverlayId === id ? null : get().selectedTextOverlayId,
      }),

    setSelectedTextOverlayId: (id) =>
      set({ selectedTextOverlayId: id, selectedOverlayId: id ? null : get().selectedOverlayId }),

    undo: () => {
      const state = get();
      if (state.historyPast.length === 0) return;
      const previous = state.historyPast[state.historyPast.length - 1];
      const current = takeSnapshot(state);
      set({
        ...previous,
        historyPast: state.historyPast.slice(0, -1),
        historyFuture: [current, ...state.historyFuture].slice(0, MAX_HISTORY),
      });
      syncDirty();
    },

    redo: () => {
      const state = get();
      if (state.historyFuture.length === 0) return;
      const next = state.historyFuture[0];
      const current = takeSnapshot(state);
      set({
        ...next,
        historyPast: [...state.historyPast, current].slice(-MAX_HISTORY),
        historyFuture: state.historyFuture.slice(1),
      });
      syncDirty();
    },

    canUndo: () => get().historyPast.length > 0,
    canRedo: () => get().historyFuture.length > 0,

    getEditorStateV1: () => {
      const state = get();
      if (!state.clip) return null;
      return buildEditorStateV1({
        clip: state.clip,
        captions: state.captions,
        activeStyle: state.activeStyle,
        templateId: state.currentTemplateId,
        imageOverlays: state.overlays,
        textOverlays: state.textOverlays,
        trim: state.trim,
        metadata: {
          title: state.clipTitle,
          previewWidth: state.previewWidth,
          aspectRatio: aspectLabel(inferClipAspect(state.clip)),
        },
        audio: state.audio,
      });
    },

    hydrateFromEditorState: (state) => {
      if (!isEditorStateV1(state)) return;
      const clip = get().clip;
      const words = state.captions?.words ?? [];
      const captions: CaptionsData | null =
        words.length > 0
          ? {
              clip_title: state.metadata?.title ?? clip?.title ?? "",
              clip_start: 0,
              clip_end: clip?.duration ?? 0,
              clip_duration: clip?.duration ?? 0,
              word_count: words.length,
              words,
            }
          : get().captions;
      const overlays = state.overlays?.images ?? [];
      const textOverlays = state.overlays?.texts ?? [];
      const audio = state.audio ?? defaultAudio();
      const style = normalizeCaptionStyle(state.captions?.style ?? PRESET_TEMPLATES[0]);
      set({
        captions,
        overlays,
        textOverlays,
        currentTemplateId: state.captions?.templateId ?? style.id ?? "tiktok-bold",
        activeStyle: style,
        trim: state.trim ?? defaultTrim(clip?.duration ?? 60),
        audio,
        clipTitle: state.metadata?.title ?? clip?.title ?? "",
        uploadedAssets: assetsFromState(overlays, audio),
        selectedOverlayId: null,
        selectedTextOverlayId: null,
        historyPast: [],
        historyFuture: [],
        lastSavedFingerprint: fingerprintEditorState(state),
        isDirty: false,
      });
    },

    markClean: () => {
      const current = get().getEditorStateV1();
      set({
        isDirty: false,
        lastSavedFingerprint: current ? fingerprintEditorState(current) : "",
      });
    },

    reset: () =>
      set({
        clip: null,
        captions: null,
        clipTitle: "",
        currentTime: 0,
        isPlaying: false,
        activeTab: "captions",
        isDirty: false,
        lastSavedFingerprint: "",
        currentTemplateId: "tiktok-bold",
        activeStyle: { ...PRESET_TEMPLATES[0] },
        overlays: [],
        textOverlays: [],
        selectedOverlayId: null,
        selectedTextOverlayId: null,
        trim: { start: 0, end: 60 },
        audio: defaultAudio(),
        historyPast: [],
        historyFuture: [],
      }),
  };
});
