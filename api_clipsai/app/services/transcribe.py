"""
WhisperX transcription service.

Pipeline:
  1. Load WhisperX model (large-v3) on best available device.
  2. Transcribe audio → raw segments.
  3. Run word-level alignment for accurate per-word timestamps.
  4. Persist transcript.json to the job directory.
"""

import json
from pathlib import Path
from typing import Any

import whisperx  # type: ignore[import-untyped]

from app.config import settings
from app.utils.job import job_manager


def _resolve_device() -> tuple[str, str]:
    """
    Returns (device, compute_type).

    ctranslate2 (used by faster-whisper / whisperx) only supports CUDA and CPU.
    MPS is NOT supported by ctranslate2, so Apple Silicon falls back to CPU.
    """
    device = settings.whisperx_device
    if device != "auto":
        compute_type = "float16" if device == "cuda" else "int8"
        return device, compute_type

    try:
        import torch  # type: ignore[import-untyped]

        if torch.cuda.is_available():
            return "cuda", "float16"
    except ImportError:
        pass

    return "cpu", "int8"


def transcribe(job_id: str) -> dict[str, Any]:
    """
    Run WhisperX transcription + word-level alignment for *job_id*.

    Returns the transcript dict and saves it to transcript.json.

    Raises
    ------
    FileNotFoundError
        If the uploaded video does not exist.
    RuntimeError
        If WhisperX fails to produce aligned output.
    """
    video_path = job_manager.video_path(job_id)
    if not video_path.exists():
        raise FileNotFoundError(f"Video not found for job {job_id}")

    device, compute_type = _resolve_device()

    # ── Step 1: load model & transcribe ─────────────────────────────────────
    model = whisperx.load_model(
        settings.whisperx_model,
        device,
        compute_type=compute_type,
    )

    audio = whisperx.load_audio(str(video_path))
    result: dict[str, Any] = model.transcribe(audio, batch_size=16)

    language: str = result.get("language", "en")

    # Free GPU memory before loading alignment model
    del model

    # ── Step 2: word-level alignment ─────────────────────────────────────────
    align_kwargs: dict[str, Any] = {}
    if settings.hf_token:
        align_kwargs["hf_token"] = settings.hf_token

    model_a, metadata = whisperx.load_align_model(
        language_code=language,
        device=device,
        **align_kwargs,
    )

    aligned: dict[str, Any] = whisperx.align(
        result["segments"],
        model_a,
        metadata,
        audio,
        device,
        return_char_alignments=False,
    )

    del model_a

    # ── Step 3: flatten word list ────────────────────────────────────────────
    words: list[dict[str, Any]] = []
    for segment in aligned.get("segments", []):
        for word_info in segment.get("words", []):
            start = word_info.get("start")
            end = word_info.get("end")
            score = word_info.get("score")
            words.append(
                {
                    "word": word_info.get("word", ""),
                    # Cast numpy types → native Python so json.dump and psycopg2 are happy
                    "start": float(start) if start is not None else None,
                    "end": float(end) if end is not None else None,
                    "score": float(score) if score is not None else None,
                }
            )

    full_text = " ".join(
        seg.get("text", "").strip() for seg in aligned.get("segments", [])
    )

    # Duration = timestamp of the last aligned word with a known end.
    # WhisperX timestamps are numpy.float64 — cast to plain float so callers
    # (DB, JSON serialization) never see numpy types.
    timed_words = [w for w in words if w["end"] is not None]
    duration: float = float(timed_words[-1]["end"]) if timed_words else 0.0

    transcript_data: dict[str, Any] = {
        "language": language,
        "text": full_text,
        "duration": duration,
        "word_count": len(words),
        "words": words,
        "segments": aligned.get("segments", []),
    }

    # ── Step 4: persist ──────────────────────────────────────────────────────
    transcript_path = job_manager.transcript_path(job_id)
    with open(transcript_path, "w", encoding="utf-8") as f:
        json.dump(transcript_data, f, indent=2, ensure_ascii=False)

    return transcript_data
