"""
AssemblyAI transcription service.

Pipeline:
  1. Upload the file to AssemblyAI's secure CDN.
  2. Submit a transcription job (Universal-2 model).
  3. Poll until complete.
  4. Map the response to the canonical transcript.json schema.
"""

import json
from pathlib import Path
from typing import Any, Optional

import assemblyai as aai

from app.config import settings
from app.utils.job import job_manager

# Initialise AssemblyAI with the key from .env / config
aai.settings.api_key = settings.assemblyai_api_key


def _build_transcript_data(transcript: aai.Transcript) -> dict[str, Any]:
    """
    Map an AssemblyAI Transcript object to our canonical transcript.json schema.
    """
    # ── Words ────────────────────────────────────────────────────────────────
    words: list[dict[str, Any]] = []
    for w in transcript.words or []:
        words.append(
            {
                "word":  w.text,
                "start": round(w.start / 1000, 3),   # ms → seconds
                "end":   round(w.end   / 1000, 3),
                "score": round(w.confidence, 4) if w.confidence is not None else None,
            }
        )

    # ── Segments (sentence-level) ─────────────────────────────────────────────
    segments: list[dict[str, Any]] = []
    for sent in transcript.get_sentences():
        segments.append(
            {
                "start": round(sent.start / 1000, 3),  # ms → seconds
                "end":   round(sent.end   / 1000, 3),
                "text":  sent.text.strip(),
            }
        )

    # ── Duration ─────────────────────────────────────────────────────────────
    if words:
        duration: float = words[-1]["end"]
    elif segments:
        duration = segments[-1]["end"]
    else:
        duration = 0.0

    full_text: str = (transcript.text or "").strip()
    language_code: str = transcript.language_code or "en"

    return {
        "language":   language_code,
        "text":       full_text,
        "duration":   duration,
        "word_count": len(words),
        "words":      words,
        "segments":   segments,
    }


def _transcribe_path(file_path: Path, language: str = "auto") -> dict[str, Any]:
    """Internal helper to transcribe a file path."""
    if not file_path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")

    config_kwargs: dict[str, Any] = {
        "speech_models": ["universal-2"],
    }
    if language and language != "auto":
        config_kwargs["language_code"] = language
    else:
        config_kwargs["language_detection"] = True

    config = aai.TranscriptionConfig(**config_kwargs)
    transcriber = aai.Transcriber()
    transcript = transcriber.transcribe(str(file_path), config=config)

    if transcript.status == aai.TranscriptStatus.error:
        raise RuntimeError(f"AssemblyAI transcription failed: {transcript.error}")

    return _build_transcript_data(transcript)


def transcribe(job_id: str, language: str = "auto") -> dict[str, Any]:
    """Transcribe video.mp4 for a job and persist to transcript.json."""
    video_path = job_manager.video_path(job_id)
    transcript_data = _transcribe_path(video_path, language)

    transcript_path = job_manager.transcript_path(job_id)
    with open(transcript_path, "w", encoding="utf-8") as f:
        json.dump(transcript_data, f, indent=2, ensure_ascii=False)

    return transcript_data


def transcribe_file(file_path: Path, language: str = "auto") -> dict[str, Any]:
    """Transcribe any file and return the data without auto-persisting to job dir."""
    return _transcribe_path(file_path, language)


def transcribe_clip(clip_path: Path) -> dict[str, Any]:
    """Transcribe a short clip and return just the word-level data."""
    data = _transcribe_path(clip_path, "auto")
    return {
        "words": data["words"],
        "word_count": data["word_count"],
        "language": data["language"]
    }
