"""
FFmpeg export service.

Reads clips.json and trims the original video into individual mp4 files
under the job's output/ directory.

Also extracts word-level captions for each clip from transcript.json,
normalising timestamps to be relative to each clip's start time.
Captions are saved alongside the video as <title>_captions.json.

Filenames are derived from the clip title, e.g.:
  "How RAG Improves Language Models" → "how_rag_improves_language_models.mp4"
  captions → "how_rag_improves_language_models_captions.json"
"""

import json
import re
import subprocess
from typing import Any

from app.utils.job import job_manager


def _slugify(title: str, max_words: int = 6) -> str:
    """
    Convert a clip title to a safe lowercase filename slug.

    "How RAG Improves Language Models" → "how_rag_improves_language_models"
    Caps at *max_words* words so filenames stay readable.
    """
    # Lowercase and keep only alphanumeric + spaces
    clean = re.sub(r"[^a-z0-9\s]", "", title.lower())
    words = clean.split()[:max_words]
    return "_".join(words) if words else "clip"


def _unique_path(output_dir, slug: str, idx: int):
    """Return a Path that does not already exist, appending _idx if needed."""
    candidate = output_dir / f"{slug}.mp4"
    if not candidate.exists():
        return candidate
    return output_dir / f"{slug}_{idx:02d}.mp4"


def _extract_captions(
    transcript_data: dict[str, Any],
    clip_start: float,
    clip_end: float,
) -> list[dict[str, Any]]:
    """
    Filter word-level captions from the full transcript to a clip's time window
    and normalise timestamps so they start at 0 relative to the clip.

    A word is included if any part of it overlaps with [clip_start, clip_end].
    """
    words: list[dict[str, Any]] = transcript_data.get("words", [])
    result: list[dict[str, Any]] = []

    for word in words:
        w_start = word.get("start")
        w_end = word.get("end")
        if w_start is None or w_end is None:
            continue
        if w_end < clip_start or w_start > clip_end:
            continue
        result.append(
            {
                "word": word.get("word", "").strip(),
                "start": round(max(0.0, w_start - clip_start), 3),
                "end": round(min(clip_end - clip_start, w_end - clip_start), 3),
                "score": word.get("score"),
            }
        )

    return result


def _run_ffmpeg(command: list[str]) -> None:
    """Execute an ffmpeg command and raise RuntimeError on non-zero exit."""
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"ffmpeg exited with code {result.returncode}.\nSTDERR: {result.stderr}"
        )


def export_clips(job_id: str) -> list[dict[str, Any]]:
    """
    Trim the original video into one mp4 file per detected clip.

    Output filenames are built from the clip title (slugified), e.g.:
      how_rag_improves_language_models.mp4

    Returns a list of exported clip metadata and saves files to output/.

    Raises
    ------
    FileNotFoundError
        If clips.json or the original video are missing.
    RuntimeError
        If ffmpeg fails for any clip.
    """
    clips_path = job_manager.clips_path(job_id)
    video_path = job_manager.video_path(job_id)
    transcript_path = job_manager.transcript_path(job_id)
    output_dir = job_manager.output_dir(job_id)

    if not clips_path.exists():
        raise FileNotFoundError(f"clips.json not found for job {job_id}")
    if not video_path.exists():
        raise FileNotFoundError(f"Video not found for job {job_id}")

    output_dir.mkdir(parents=True, exist_ok=True)

    with open(clips_path, encoding="utf-8") as f:
        clips: list[dict[str, Any]] = json.load(f)

    # Load transcript for caption extraction (gracefully skip if missing)
    transcript_data: dict[str, Any] = {}
    if transcript_path.exists():
        with open(transcript_path, encoding="utf-8") as f:
            transcript_data = json.load(f)

    exported: list[dict[str, Any]] = []

    for clip in clips:
        idx: int = clip["index"]
        start: float = clip["start_time"]
        end: float = clip["end_time"]
        duration: float = clip["duration"]
        title: str = clip.get("title", f"clip {idx}")

        slug = _slugify(title)
        output_path = _unique_path(output_dir, slug, idx)
        filename = output_path.name

        # ── Trim video ──────────────────────────────────────────────────────
        # -ss before -i = fast input seeking (keyframe-accurate start)
        # -to is the absolute end time relative to the original input file
        command = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel", "error",
            "-y",
            "-ss", f"{start:.3f}",
            "-to", f"{end:.3f}",
            "-i", str(video_path),
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "18",
            "-c:a", "aac",
            "-b:a", "192k",
            str(output_path),
        ]
        _run_ffmpeg(command)

        # ── Extract & save captions ─────────────────────────────────────────
        captions = _extract_captions(transcript_data, start, end)
        captions_filename = f"{slug}_captions.json"
        captions_path = output_dir / captions_filename
        with open(captions_path, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "clip_title": title,
                    "clip_start": start,
                    "clip_end": end,
                    "clip_duration": duration,
                    "word_count": len(captions),
                    "words": captions,
                },
                f,
                indent=2,
                ensure_ascii=False,
            )

        exported.append(
            {
                "index": idx,
                "filename": filename,
                "path": str(output_path),
                "captions_filename": captions_filename,
                "captions_path": str(captions_path),
                "captions_count": len(captions),
                "start_time": start,
                "end_time": end,
                "duration": duration,
                "title": title,
            }
        )

    return exported
