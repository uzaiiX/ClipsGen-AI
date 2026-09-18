/**
 * EditorStateV1 — frozen contract between frontend editor UI and backend render/persist.
 *
 * Rules:
 * - Bump `version` only on breaking changes (v2 = new file or union type).
 * - UI-only phases build against this shape; backend reads the same JSON.
 * - Use `buildEditorStateV1()` before mock export or API PUT.
 */

import type {
  CaptionStyle,
  CaptionsData,
  Clip,
  VideoOverlayImage,
} from "@/store/editorStore";

export const EDITOR_STATE_VERSION = 1 as const;

// ── v1 types ─────────────────────────────────────────────────────────────────

export interface EditorTrim {
  /** Seconds from clip start. Default 0. */
  start: number;
  /** Seconds from clip start. Default clip.duration. */
  end: number;
}

export interface EditorMetadata {
  title: string;
  aspectRatio?: "9:16" | "1:1" | "4:3" | "16:9" | string;
  /** Player container width in CSS px — used by FFmpeg to map overlay scale. */
  previewWidth?: number;
}

export interface VideoOverlayText {
  id: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  textTransform: "uppercase" | "lowercase" | "capitalize" | "none";
  color: string;
  strokeColor: string;
  strokeWidth: number;
  textShadow: string;
  backgroundColor: string;
  start: number;
  end: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  zIndex: number;
}

export const TEXT_FONT_OPTIONS = [
  { id: "montserrat", label: "Montserrat", family: "'Montserrat', sans-serif" },
  { id: "anton", label: "Anton", family: "'Anton', sans-serif" },
  { id: "outfit", label: "Outfit", family: "'Outfit', sans-serif" },
  { id: "space-grotesk", label: "Space Grotesk", family: "'Space Grotesk', sans-serif" },
  { id: "cinzel", label: "Cinzel", family: "'Cinzel', serif" },
  { id: "permanent-marker", label: "Permanent Marker", family: "'Permanent Marker', cursive" },
  { id: "pacifico", label: "Pacifico", family: "'Pacifico', cursive" },
  { id: "ubuntu", label: "Ubuntu", family: "'Ubuntu', sans-serif" },
  { id: "roboto", label: "Roboto", family: "'Roboto', sans-serif" },
  { id: "fira-code", label: "Fira Code", family: "'Fira Code', monospace" },
] as const;

/** Normalize any color string to #rrggbb for <input type="color"> */
export function normalizeHexColor(color: string): string {
  if (!color) return "#ffffff";
  if (color.startsWith("#")) {
    if (color.length === 4) {
      const r = color[1], g = color[2], b = color[3];
      return `#${r}${r}${g}${g}${b}${b}`;
    }
    return color.slice(0, 7);
  }
  const named: Record<string, string> = {
    white: "#ffffff",
    black: "#000000",
    red: "#ff0000",
    yellow: "#ffff00",
    cyan: "#00ffff",
  };
  return named[color.toLowerCase()] ?? "#ffffff";
}

export interface EditorMusicTrack {
  assetId: string;
  name: string;
  /** Blob/ObjectURL in Phase 1; storageKey URL in Phase 3. */
  url: string;
  volume: number;
}

export interface EditorAudio {
  musicTrack?: EditorMusicTrack;
  ducking: boolean;
}

export interface EditorCaptions {
  words: CaptionsData["words"];
  style: CaptionStyle;
  templateId: string | null;
}

export interface EditorOverlays {
  images: VideoOverlayImage[];
  texts: VideoOverlayText[];
}

/**
 * Full editor state sent to backend for persist + render.
 * Phase 1: built in browser, downloaded as JSON mock.
 * Phase 2: PUT /clips/{id}/editor-state
 * Phase 3: asset urls become storage keys
 */
export interface EditorStateV1 {
  version: typeof EDITOR_STATE_VERSION;
  clipId: string;
  updatedAt: string;

  trim: EditorTrim;
  metadata: EditorMetadata;
  captions: EditorCaptions;
  overlays: EditorOverlays;
  audio: EditorAudio;
}

// ── Defaults ─────────────────────────────────────────────────────────────────

export function defaultTrim(duration: number): EditorTrim {
  return { start: 0, end: duration };
}

export function defaultAudio(): EditorAudio {
  return { ducking: true };
}

// ── Builder ──────────────────────────────────────────────────────────────────

export interface BuildEditorStateInput {
  clip: Clip;
  captions: CaptionsData | null;
  activeStyle: CaptionStyle;
  templateId: string | null;
  imageOverlays: VideoOverlayImage[];
  textOverlays?: VideoOverlayText[];
  trim?: EditorTrim;
  metadata?: Partial<EditorMetadata>;
  audio?: EditorAudio;
}

export function buildEditorStateV1(input: BuildEditorStateInput): EditorStateV1 {
  const duration = input.clip.duration;
  const trim = input.trim ?? defaultTrim(duration);

  return {
    version: EDITOR_STATE_VERSION,
    clipId: input.clip.id,
    updatedAt: new Date().toISOString(),

    trim: {
      start: Math.max(0, trim.start),
      end: Math.min(duration, trim.end),
    },

    metadata: {
      title: input.metadata?.title ?? input.clip.title,
      aspectRatio: input.metadata?.aspectRatio,
      previewWidth: input.metadata?.previewWidth,
    },

    captions: {
      words: input.captions?.words ?? [],
      style: input.activeStyle,
      templateId: input.templateId,
    },

    overlays: {
      images: input.imageOverlays,
      texts: input.textOverlays ?? [],
    },

    audio: input.audio ?? defaultAudio(),
  };
}

// ── Validation (lightweight — expand in Phase 2) ─────────────────────────────

export function isEditorStateV1(value: unknown): value is EditorStateV1 {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return v.version === EDITOR_STATE_VERSION && typeof v.clipId === "string";
}

/** Stable compare key for dirty-checking (ignores updatedAt and previewWidth). */
export function fingerprintEditorState(state: EditorStateV1): string {
  const { updatedAt: _updatedAt, metadata, ...rest } = state;
  const { previewWidth: _previewWidth, ...meta } = metadata ?? { title: "" };
  return JSON.stringify({ ...rest, metadata: meta });
}

// ── Mock export (Phase 0) ─────────────────────────────────────────────────────

export function downloadEditorStateJson(state: EditorStateV1, filename?: string): void {
  const slug = state.metadata.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename ?? `${slug || "clip"}-editor-state-v1.json`;
  a.click();
  URL.revokeObjectURL(url);
}
