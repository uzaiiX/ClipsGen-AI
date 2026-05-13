"""
AssemblyAI transcription service.

Pipeline:
  1. Upload the video file to AssemblyAI's secure CDN.
  2. Submit a transcription job (Universal-2 model, auto language detection).
  3. Poll until complete — SDK handles this automatically.
  4. Map the response to the canonical transcript.json schema.
  5. Persist transcript.json to the job directory.

Output schema (identical to the previous WhisperX version so every
downstream service — detect_clips, export, etc. — works unchanged):
  {
    "language":   str,
    "text":       str,
    "duration":   float,          # seconds
    "word_count": int,
    "words":      [               # word-level, milliseconds → seconds
      {"word": str, "start": float, "end": float, "score": float | None}
    ],
    "segments":   [               # sentence-level chunks
      {"start": float, "end": float, "text": str}
    ]
  }

──────────────────────────────────────────────────────────────────
WHISPERX CODE — COMMENTED OUT (not deleted, easy to restore)
──────────────────────────────────────────────────────────────────
# import whisperx  # type: ignore[import-untyped]
#
# def _resolve_device() -> tuple[str, str]:
#     device = settings.whisperx_device
#     if device != "auto":
#         compute_type = "float16" if device == "cuda" else "int8"
#         return device, compute_type
#     try:
#         import torch  # type: ignore[import-untyped]
#         if torch.cuda.is_available():
#             return "cuda", "float16"
#     except ImportError:
#         pass
#     return "cpu", "int8"
#
# Original WhisperX transcribe() body:
#   device, compute_type = _resolve_device()
#   model = whisperx.load_model(settings.whisperx_model, device, compute_type=compute_type)
#   audio = whisperx.load_audio(str(video_path))
#   transcribe_kwargs = {"batch_size": 16}
#   if language and language != "auto":
#       transcribe_kwargs["language"] = language
#   result = model.transcribe(audio, **transcribe_kwargs)
#   detected_language = result.get("language", language if language != "auto" else "en")
#   del model
#   align_kwargs = {}
#   if settings.hf_token:
#       align_kwargs["hf_token"] = settings.hf_token
#   model_a, metadata = whisperx.load_align_model(language_code=detected_language, device=device, **align_kwargs)
#   aligned = whisperx.align(result["segments"], model_a, metadata, audio, device, return_char_alignments=False)
#   del model_a
#   words = []
#   for segment in aligned.get("segments", []):
#       for word_info in segment.get("words", []):
#           start = word_info.get("start")
#           end = word_info.get("end")
#           score = word_info.get("score")
#           words.append({
#               "word": word_info.get("word", ""),
#               "start": float(start) if start is not None else None,
#               "end": float(end) if end is not None else None,
#               "score": float(score) if score is not None else None,
#           })
#   full_text = " ".join(seg.get("text", "").strip() for seg in aligned.get("segments", []))
#   timed_words = [w for w in words if w["end"] is not None]
#   duration = float(timed_words[-1]["end"]) if timed_words else 0.0
#   transcript_data = {
#       "language": detected_language, "text": full_text, "duration": duration,
#       "word_count": len(words), "words": words, "segments": aligned.get("segments", []),
#   }
──────────────────────────────────────────────────────────────────
"""

import json
from pathlib import Path
from typing import Any

import assemblyai as aai

from app.config import settings
from app.utils.job import job_manager

# Initialise AssemblyAI with the key from .env / config
aai.settings.api_key = settings.assemblyai_api_key


def _build_transcript_data(transcript: aai.Transcript) -> dict[str, Any]:
    """
    Map an AssemblyAI Transcript object to our canonical transcript.json schema.

    Key conversions:
    • AssemblyAI timestamps are in **milliseconds** → divide by 1000 for seconds.
    • AssemblyAI field `word.text`       → our field `word.word`
    • AssemblyAI field `word.confidence` → our field `word.score`
    • Segments come from transcript.get_sentences() (natural sentence grouping).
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


def transcribe(job_id: str, language: str = "auto") -> dict[str, Any]:
    """
    Transcribe the video for *job_id* using AssemblyAI.

    Uploads the video to AssemblyAI, waits for the result, maps it to the
    canonical transcript.json schema, and persists it to disk.

    Returns the transcript dict.

    Raises
    ------
    FileNotFoundError
        If the uploaded video does not exist for this job.
    RuntimeError
        If AssemblyAI returns a transcription error.
    """
    video_path: Path = job_manager.video_path(job_id)
    if not video_path.exists():
        raise FileNotFoundError(f"Video not found for job {job_id}")

    # ── Build TranscriptionConfig ─────────────────────────────────────────────
    config_kwargs: dict[str, Any] = {
        # Universal-2: best accuracy for pre-recorded speech.
        # speech_models (list) is the current non-deprecated API.
        "speech_models": ["universal-2"],
    }
    if language and language != "auto":
        config_kwargs["language_code"] = language
    else:
        config_kwargs["language_detection"] = True   # let AssemblyAI detect

    config = aai.TranscriptionConfig(**config_kwargs)

    # ── Step 1: upload + transcribe ───────────────────────────────────────────
    # The SDK uploads the local file to AssemblyAI's CDN automatically,
    # then polls until the job is complete before returning.
    transcriber = aai.Transcriber()
    transcript = transcriber.transcribe(str(video_path), config=config)

    if transcript.status == aai.TranscriptStatus.error:
        raise RuntimeError(
            f"AssemblyAI transcription failed for job {job_id}: {transcript.error}"
        )

    # ── Step 2: map to canonical schema ──────────────────────────────────────
    transcript_data = _build_transcript_data(transcript)

    # ── Step 3: persist ───────────────────────────────────────────────────────
    transcript_path = job_manager.transcript_path(job_id)
    with open(transcript_path, "w", encoding="utf-8") as f:
        json.dump(transcript_data, f, indent=2, ensure_ascii=False)

    return transcript_data
