import json
import re
import concurrent.futures
from pathlib import Path
from typing import Any

from app.utils.job import job_manager
from app.services import youtube as youtube_svc
from app.services import transcribe as transcribe_svc

def _slugify(title: str, max_words: int = 6) -> str:
    clean = re.sub(r"[^a-z0-9\s]", "", title.lower())
    words = clean.split()[:max_words]
    return "_".join(words) if words else "clip"

def _unique_path(output_dir: Path, slug: str, idx: int):
    candidate = output_dir / f"{slug}.mp4"
    if not candidate.exists():
        return candidate
    return output_dir / f"{slug}_{idx:02d}.mp4"

def _extract_captions_local(
    transcript_data: dict[str, Any],
    clip_start: float,
    clip_end: float,
) -> list[dict[str, Any]]:
    """Reuse logic from original export.py to extract captions from full transcript."""
    words: list[dict[str, Any]] = transcript_data.get("words", [])
    result: list[dict[str, Any]] = []

    for word in words:
        w_start = word.get("start")
        w_end = word.get("end")
        if w_start is None or w_end is None:
            continue
        if w_end < clip_start or w_start > clip_end:
            continue
        result.append({
            "word": word.get("word", "").strip(),
            "start": round(max(0.0, w_start - clip_start), 3),
            "end": round(min(clip_end - clip_start, w_end - clip_start), 3),
            "score": word.get("score"),
        })
    return result

def export_youtube_clips(job_id: str, youtube_url: str, flow: str) -> list[dict[str, Any]]:
    """
    Download each clip segment from YouTube and generate/extract captions.
    """
    clips_path = job_manager.clips_path(job_id)
    transcript_path = job_manager.transcript_path(job_id)
    output_dir = job_manager.output_dir(job_id)
    output_dir.mkdir(parents=True, exist_ok=True)

    if not clips_path.exists():
        raise FileNotFoundError(f"clips.json not found for job {job_id}")

    with open(clips_path, encoding="utf-8") as f:
        clips: list[dict[str, Any]] = json.load(f)

    transcript_data = {}
    if flow == "audio" and transcript_path.exists():
        with open(transcript_path, encoding="utf-8") as f:
            transcript_data = json.load(f)

    def process_clip(clip):
        idx = clip["index"]
        start = clip["start_time"]
        end = clip["end_time"]
        title = clip.get("title", f"clip {idx}")
        slug = _slugify(title)
        output_path = _unique_path(output_dir, slug, idx)

        # 1. Download segment (always a real .mp4 path)
        output_path = youtube_svc.download_clip_segment(youtube_url, start, end, output_path)
        filename = output_path.name

        # 2. Get captions
        captions_filename = f"{slug}_captions.json"
        captions_path = output_dir / captions_filename
        
        if flow == "captions":
            # Pipeline A: Transcribe the short clip for word-level
            clip_data = transcribe_svc.transcribe_clip(output_path)
            captions = clip_data["words"]
        else:
            # Pipeline B: Extract from full transcript
            captions = _extract_captions_local(transcript_data, start, end)

        with open(captions_path, "w", encoding="utf-8") as f:
            json.dump({
                "clip_title": title,
                "clip_start": start,
                "clip_end": end,
                "clip_duration": end - start,
                "word_count": len(captions),
                "words": captions,
            }, f, indent=2, ensure_ascii=False)

        return {
            "index": idx,
            "filename": filename,
            "path": str(output_path),
            "captions_filename": captions_filename,
            "captions_path": str(captions_path),
            "captions_count": len(captions),
            "start_time": start,
            "end_time": end,
            "duration": end - start,
            "title": title,
        }

    exported = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        futures = [executor.submit(process_clip, clip) for clip in clips]
        for future in concurrent.futures.as_completed(futures):
            exported.append(future.result())

    return sorted(exported, key=lambda x: x["index"])
