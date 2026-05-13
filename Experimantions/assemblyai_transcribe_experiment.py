"""
AssemblyAI Transcription Experiment
====================================
Uses AssemblyAI's Universal-2 model to transcribe a local video file.
No local GPU or heavy ML libraries required — everything runs on their cloud.

WHY ASSEMBLYAI OVER WHISPERX (local)?
---------------------------------------
• No GPU needed — all inference runs in AssemblyAI's cloud.
• Word-level timestamps out of the box (same quality as WhisperX alignment).
• $0.65 / hour for Universal-2 (~$0.011/min) with $50 free credit included.
• Automatic language detection across 99+ languages.

HOW IT WORKS
-------------
1. The video file is uploaded to AssemblyAI's secure upload endpoint.
2. A transcription job is submitted with word_boost + word timestamps enabled.
3. We poll until the job is complete (typically 20-40 % of audio duration).
4. The result is mapped to the exact same transcript.json schema our
   production transcribe.py (WhisperX) produces, so detect_clips.py
   works unchanged.

OUTPUT SCHEMA (same as production transcribe.py)
-------------------------------------------------
{
  "language":   str,          # BCP-47 code, e.g. "en"
  "text":       str,          # full transcript
  "duration":   float,        # seconds
  "word_count": int,
  "words": [                  # word-level timestamps (seconds, not ms)
    {"word": str, "start": float, "end": float, "score": float}
  ],
  "segments": [               # sentence-level, used by detect_clips.py
    {"start": float, "end": float, "text": str}
  ]
}

REQUIREMENTS
-------------
  pip install assemblyai

USAGE
------
  # Point at any local video file
  python assemblyai_transcribe_experiment.py --video ./input.mp4

  # Force a language (default: auto-detect)
  python assemblyai_transcribe_experiment.py --video ./input.mp4 --language en

  # Custom transcript output path
  python assemblyai_transcribe_experiment.py --video ./input.mp4 --out ./transcript.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import assemblyai as aai

# ── API key ───────────────────────────────────────────────────────────────────
# Hardcoded for this experiment. In production this would live in .env.
ASSEMBLYAI_API_KEY = ""

aai.settings.api_key = ASSEMBLYAI_API_KEY


# ── Core transcription ────────────────────────────────────────────────────────

def _transcribe(video_path: Path, language: str | None = None) -> aai.Transcript:
    """
    Submit *video_path* to AssemblyAI and wait for completion.

    AssemblyAI accepts local files directly — the SDK handles the upload
    internally (multipart to their secure /upload endpoint).
    """
    config_kwargs: dict = {
        # Use Universal-2 model — highest accuracy for pre-recorded audio.
        # speech_models accepts: "universal-2" or "universal-3-pro"
        "speech_models": ["universal-2"],
        # word-level timestamps are returned by default in transcript.words
    }

    # Language: None means auto-detect (AssemblyAI default).
    # Pass a BCP-47 code to skip detection and save ~1-2 s.
    if language and language.lower() != "auto":
        config_kwargs["language_code"] = language
    else:
        config_kwargs["language_detection"] = True    # auto-detect language

    config = aai.TranscriptionConfig(**config_kwargs)
    transcriber = aai.Transcriber()

    print(f"  [AssemblyAI] Uploading + transcribing {video_path.name} …")
    print(f"  [AssemblyAI] Model: Universal-2 | Language: {language or 'auto-detect'}")

    transcript = transcriber.transcribe(str(video_path), config=config)

    if transcript.status == aai.TranscriptStatus.error:
        raise RuntimeError(
            f"AssemblyAI transcription failed: {transcript.error}"
        )

    return transcript


def _build_transcript_data(transcript: aai.Transcript) -> dict:
    """
    Map AssemblyAI's Transcript object → our canonical transcript.json schema.

    Key differences to handle:
    • AssemblyAI timestamps are in **milliseconds** → divide by 1000 for seconds.
    • AssemblyAI uses `word.text` → our schema uses `word.word`.
    • AssemblyAI uses `word.confidence` → our schema uses `word.score`.
    • Segments come from `transcript.get_sentences()` (sentence-level grouping).
    """
    # ── Words (word-level timestamps) ─────────────────────────────────────────
    words: list[dict] = []
    raw_words = transcript.words or []
    for w in raw_words:
        words.append(
            {
                "word":  w.text,
                "start": round(w.start / 1000, 3),   # ms → seconds
                "end":   round(w.end   / 1000, 3),
                "score": round(w.confidence, 4) if w.confidence is not None else None,
            }
        )

    # ── Segments (sentence-level) ──────────────────────────────────────────────
    # get_sentences() groups the transcript into natural sentence chunks,
    # each with its own start/end timestamps — exactly what detect_clips.py needs.
    sentences = transcript.get_sentences()
    segments: list[dict] = []
    for sent in sentences:
        segments.append(
            {
                "start": round(sent.start / 1000, 3),  # ms → seconds
                "end":   round(sent.end   / 1000, 3),
                "text":  sent.text.strip(),
            }
        )

    # ── Duration & language ────────────────────────────────────────────────────
    # Prefer last word end-time; fall back to last segment end-time.
    if words:
        duration = words[-1]["end"]
    elif segments:
        duration = segments[-1]["end"]
    else:
        duration = 0.0

    language_code: str = transcript.language_code or "en"
    full_text: str = (transcript.text or "").strip()

    return {
        "language":   language_code,
        "text":       full_text,
        "duration":   duration,
        "word_count": len(words),
        "words":      words,
        "segments":   segments,
    }


# ── Public entry-point ────────────────────────────────────────────────────────

def transcribe_video(
    video_path: str | Path,
    language: str | None = None,
    output_json: str | Path | None = None,
) -> dict:
    """
    Transcribe *video_path* with AssemblyAI and save transcript.json.

    Parameters
    ----------
    video_path   : Path to any local video / audio file.
    language     : BCP-47 code ("en", "ar", …) or None/"auto" for detection.
    output_json  : Where to write transcript.json.
                   Defaults to <video_stem>_transcript.json beside the video.

    Returns
    -------
    dict — the transcript data (same schema as production transcribe.py).
    """
    video_path = Path(video_path).resolve()
    if not video_path.exists():
        raise FileNotFoundError(f"Video file not found: {video_path}")

    print(f"\n{'='*60}")
    print("ASSEMBLYAI TRANSCRIPTION EXPERIMENT")
    print(f"{'='*60}")
    print(f"  Video : {video_path}")
    print(f"  Size  : {video_path.stat().st_size / (1024*1024):.2f} MB")

    # ── Step 1: Transcribe ────────────────────────────────────────────────────
    transcript = _transcribe(video_path, language=language)

    # ── Step 2: Map to canonical schema ──────────────────────────────────────
    transcript_data = _build_transcript_data(transcript)

    # ── Step 3: Print summary ─────────────────────────────────────────────────
    print(f"\n  ✓ Transcription complete!")
    print(f"  Language : {transcript_data['language']}")
    print(f"  Duration : {transcript_data['duration']:.1f}s")
    print(f"  Words    : {transcript_data['word_count']}")
    print(f"  Segments : {len(transcript_data['segments'])}")

    # ── Step 4: Persist ───────────────────────────────────────────────────────
    if output_json is None:
        output_json = video_path.parent / f"{video_path.stem}_transcript.json"
    output_json = Path(output_json)
    output_json.parent.mkdir(parents=True, exist_ok=True)

    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(transcript_data, f, indent=2, ensure_ascii=False)

    print(f"  Saved    : {output_json}")

    # ── Step 5: Preview first 5 segments ─────────────────────────────────────
    print(f"\n{'─'*60}")
    print("  SEGMENT PREVIEW (first 5):")
    print(f"{'─'*60}")
    for seg in transcript_data["segments"][:5]:
        print(f"  [{seg['start']:.1f}s – {seg['end']:.1f}s] {seg['text']}")
    remaining = len(transcript_data["segments"]) - 5
    if remaining > 0:
        print(f"  … and {remaining} more segments")

    print(f"\n{'─'*60}")
    print("  WORD PREVIEW (first 8 words):")
    print(f"{'─'*60}")
    for w in transcript_data["words"][:8]:
        print(f"  {w['word']:20s} {w['start']:.2f}s – {w['end']:.2f}s  (conf: {w['score']})")

    print(f"\n{'='*60}")
    print("  SUCCESS — transcript.json ready for detect_clips pipeline!")
    print(f"{'='*60}\n")

    return transcript_data


# ── CLI ───────────────────────────────────────────────────────────────────────

def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Transcribe a video with AssemblyAI (Universal-2 model)."
    )
    parser.add_argument(
        "--video",
        required=True,
        help="Path to the input video/audio file (mp4, mov, mp3, wav, …)",
    )
    parser.add_argument(
        "--language",
        default=None,
        help="BCP-47 language code (e.g. 'en', 'ar'). Omit for auto-detect.",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Output path for transcript.json (default: next to the video).",
    )
    return parser.parse_args()


def main() -> None:
    args = _parse_args()
    try:
        transcribe_video(
            video_path=args.video,
            language=args.language,
            output_json=args.out,
        )
    except (FileNotFoundError, RuntimeError) as exc:
        print(f"\n❌ Error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
