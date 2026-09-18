import type { Clip } from "@/store/editorStore";

export type AspectPair = { w: number; h: number };

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/** Canonical editor composition width — overlay CSS px and FFmpeg previewWidth stay on this. */
export const EDITOR_BASE_WIDTH = 260;

export function simplifyAspect(w: number, h: number): AspectPair {
  const g = gcd(w, h);
  return { w: w / g, h: h / g };
}

export function aspectLabel(pair: AspectPair): string {
  const ratio = pair.w / pair.h;
  const presets: Array<[number, number, string]> = [
    [1, 1, "1:1"],
    [9, 16, "9:16"],
    [16, 9, "16:9"],
    [4, 3, "4:3"],
    [3, 4, "3:4"],
  ];
  let bestLabel = "9:16";
  let bestDiff = Infinity;
  for (const [w, h, label] of presets) {
    const diff = Math.abs(ratio - w / h);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestLabel = label;
    }
  }
  if (bestDiff < 0.05) return bestLabel;
  const s = simplifyAspect(pair.w, pair.h);
  return `${s.w}:${s.h}`;
}

/** Infer cropped clip aspect from metadata, filename (`_1x1.mp4`), or the loaded video. */
export function inferClipAspect(
  clip: Clip | null,
  video?: Pick<HTMLVideoElement, "videoWidth" | "videoHeight"> | null,
): AspectPair {
  if (clip?.crop_w && clip?.crop_h && clip.crop_w > 0 && clip.crop_h > 0) {
    return { w: clip.crop_w, h: clip.crop_h };
  }
  const name = clip?.cropped_filename || clip?.video_filename || "";
  const match = name.match(/_(\d+)x(\d+)(?:\.[a-z0-9]+)?$/i);
  if (match) {
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (w > 0 && h > 0) return { w, h };
  }
  if (video && video.videoWidth > 0 && video.videoHeight > 0) {
    return { w: video.videoWidth, h: video.videoHeight };
  }
  return { w: 9, h: 16 };
}

export function compositionSize(aspect: AspectPair): { width: number; height: number } {
  const width = EDITOR_BASE_WIDTH;
  const height = Math.max(80, Math.round(width * (aspect.h / aspect.w)));
  return { width, height };
}

export function fitPreviewFrame(
  stageW: number,
  stageH: number,
  baseW: number,
  baseH: number,
  padding = 28,
): { x: number; y: number; scale: number } {
  const availW = Math.max(80, stageW - padding * 2);
  const availH = Math.max(80, stageH - padding * 2);
  const scale = Math.min(availW / baseW, availH / baseH);
  const width = baseW * scale;
  const height = baseH * scale;
  return {
    x: (stageW - width) / 2,
    y: (stageH - height) / 2,
    scale: Math.max(0.25, scale),
  };
}

export function clampPreviewFrame(
  frame: { x: number; y: number; scale: number },
  stageW: number,
  stageH: number,
  baseW: number,
  baseH: number,
): { x: number; y: number; scale: number } {
  const minScale = 0.28;
  const maxScale = Math.max(minScale, Math.min(3, (stageW - 16) / baseW, (stageH - 16) / baseH) * 1.15);
  const scale = Math.min(maxScale, Math.max(minScale, frame.scale));
  const width = baseW * scale;
  const height = baseH * scale;
  const minX = 8 - width * 0.4;
  const minY = 8 - height * 0.4;
  const maxX = stageW - width * 0.6;
  const maxY = stageH - height * 0.6;
  return {
    scale,
    x: Math.min(maxX, Math.max(minX, frame.x)),
    y: Math.min(maxY, Math.max(minY, frame.y)),
  };
}
