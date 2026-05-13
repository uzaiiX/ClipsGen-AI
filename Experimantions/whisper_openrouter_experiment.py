"""
Whisper via OpenRouter — Transcription Experiment
==================================================
Uses the openai/whisper-1 model hosted on OpenRouter to transcribe a local
video / audio file — no local GPU, no heavy WhisperX install required.

HOW IT WORKS
------------
1. ffmpeg extracts the audio track from the video as a small .wav file.
2. The audio is Base64-encoded and sent as a JSON body to OpenRouter's
   audio transcription endpoint (POST /api/v1/audio/transcriptions).
   ⚠ OpenRouter does NOT use multipart/form-data — it uses JSON + Base64.
   Payload shape:
     {
       "model": "openai/whisper-1",
       "input_audio": { "data": "<base64>", "format": "wav" }
     }
3. The response contains the transcript text and language.
4. The result is saved as transcript.json in the same format our production
   transcribe.py uses — so if this experiment works, dropping it in is easy.

REQUIREMENTS
------------
- Python 3.10+
- ffmpeg available in PATH  (brew install ffmpeg)
- httpx   (pip install httpx)
- python-dotenv  (pip install python-dotenv)

OPENROUTER NOTE
---------------
The audio endpoint is: https://openrouter.ai/api/v1/audio/transcriptions
Model ID            : openai/whisper-1
Pricing             : $0.006 / audio minute (as of 2026-05)
Max file size       : 25 MB — ffmpeg will warn you if exceeded.

USAGE
-----
  # Point to any local mp4 / mov / mkv
  python whisper_openrouter_experiment.py --video ./input.mp4

  # Override language (default: auto-detect)
  python whisper_openrouter_experiment.py --video ./input.mp4 --language en

  # Save transcript JSON to a custom path
  python whisper_openrouter_experiment.py --video ./input.mp4 --out ./my_transcript.json
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import httpx
from dotenv import load_dotenv

# ── Load .env from api_clipsai (our source of truth for keys) ─────────────────
_REPO_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_REPO_ROOT / "api_clipsai" / ".env")

OPENROUTER_API_KEY: str = os.environ.get("OPENROUTER_API_KEY", "")
OPENROUTER_AUDIO_URL = "https://openrouter.ai/api/v1/audio/transcriptions"
WHISPER_MODEL = "openai/whisper-1"

# Whisper via OpenRouter accepts up to 25 MB
MAX_AUDIO_MB = 25
MAX_AUDIO_BYTES = MAX_AUDIO_MB * 1024 * 1024

REQUEST_TIMEOUT = 300.0  # seconds — large files can take a while


# ── Helpers ───────────────────────────────────────────────────────────────────

def _check_ffmpeg() -> None:
    """Raise if ffmpeg is not on PATH."""
    result = subprocess.run(["ffmpeg", "-version"], capture_output=True)
    if result.returncode != 0:
        raise EnvironmentError(
            "ffmpeg not found. Install it with: brew install ffmpeg"
        )


def _extract_audio(video_path: Path, audio_path: Path) -> None:
    """
    Extract audio from *video_path* into a .wav file at *audio_path*.

    OpenRouter's Whisper endpoint requires the format to be declared in the
    JSON payload ("wav" or "mp3"). We use 16 kHz mono WAV — Whisper's native
    sample rate — so no quality is lost in the conversion.
    """
    print(f"  [ffmpeg] Extracting audio → {audio_path.name} …")
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel", "error",
        "-y",
        "-i", str(video_path),
        "-vn",          # drop video stream
        "-ac", "1",     # mono
        "-ar", "16000", # 16 kHz — Whisper's native rate
        str(audio_path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(
            f"ffmpeg failed:\nSTDERR: {result.stderr}"
        )
    size_mb = audio_path.stat().st_size / (1024 * 1024)
    print(f"  [ffmpeg] Audio extracted — {size_mb:.2f} MB")
    if audio_path.stat().st_size > MAX_AUDIO_BYTES:
        print(
            f"  ⚠  Audio is {size_mb:.1f} MB which exceeds the {MAX_AUDIO_MB} MB "
            f"OpenRouter limit. Consider trimming the video or using mp3."
        )


def _call_whisper(audio_path: Path, language: str | None = None) -> dict:
    """
    POST the audio file to OpenRouter's Whisper endpoint.

    ⚠ OpenRouter does NOT use multipart/form-data like the official OpenAI API.
    It requires a JSON body with the audio Base64-encoded inside input_audio.data.

    Payload shape:
        {
          "model": "openai/whisper-1",
          "input_audio": { "data": "<base64>", "format": "wav" }
        }

    Returns the raw JSON response dict.
    """
    if not OPENROUTER_API_KEY:
        raise EnvironmentError(
            "OPENROUTER_API_KEY is not set. "
            "Make sure it is in api_clipsai/.env."
        )

    headers = {
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://clipsai.app",
        "X-Title": "ClipsAI",
    }

    # OpenRouter requires JSON body with Base64-encoded audio — not multipart
    audio_b64 = base64.b64encode(audio_path.read_bytes()).decode("utf-8")
    audio_format = audio_path.suffix.lstrip(".").lower()  # "wav" or "mp3"

    payload: dict = {
        "model": WHISPER_MODEL,
        "input_audio": {
            "data": audio_b64,
            "format": audio_format,
        },
    }
    if language and language != "auto":
        payload["language"] = language

    print(f"  [OpenRouter] Sending audio ({audio_format}) to {WHISPER_MODEL} …")
    with httpx.Client(timeout=REQUEST_TIMEOUT) as client:
        response = client.post(
            OPENROUTER_AUDIO_URL,
            headers=headers,
            json=payload,
        )

    if response.status_code != 200:
        raise RuntimeError(
            f"OpenRouter returned HTTP {response.status_code}:\n{response.text[:800]}"
        )

    return response.json()


def _parse_response(raw: dict) -> dict:
    """
    Convert the verbose_json Whisper response into the same transcript.json
    schema our production transcribe.py produces.

    Production schema:
    {
        "language": str,
        "text":     str,
        "duration": float,
        "word_count": int,
        "words":    [],          # word-level (empty for Whisper-1 segment mode)
        "segments": [            # segment-level, compatible with detect_clips.py
            {
                "start": float,
                "end":   float,
                "text":  str,
            },
            ...
        ]
    }

    NOTE: openai/whisper-1 via the REST API returns *segment* timestamps but
    NOT per-word timestamps (unlike WhisperX alignment). The segments are
    good enough for detect_clips.py which only needs segment-level timestamps.
    If you need word-level timing later you can run a forced-alignment pass
    (e.g. with ctranslate2 locally) on top of this transcript.
    """
    language: str = raw.get("language", "en")
    full_text: str = raw.get("text", "").strip()

    # Debug: print raw keys so we can see what OpenRouter actually returns
    print(f"  [debug] Raw response keys: {list(raw.keys())}")

    raw_segments: list[dict] = raw.get("segments", [])
    segments: list[dict] = []
    for seg in raw_segments:
        segments.append(
            {
                "start": float(seg.get("start", 0.0)),
                "end":   float(seg.get("end", 0.0)),
                "text":  seg.get("text", "").strip(),
            }
        )

    # If OpenRouter doesn't return segments (plain text only),
    # build one synthetic segment spanning 0 → duration.
    # detect_clips.py can still work with a rough duration estimate.
    duration_raw = raw.get("duration", None)
    if not segments:
        # Estimate duration from metadata if available
        dur = float(duration_raw) if duration_raw is not None else 0.0
        if full_text:
            segments = [{"start": 0.0, "end": dur, "text": full_text}]
        duration: float = dur
    else:
        duration = float(segments[-1]["end"])

    words: list = []  # whisper-1 REST doesn't return per-word timing
    word_count: int = len(full_text.split()) if full_text else 0

    return {
        "language": language,
        "text": full_text,
        "duration": duration,
        "word_count": word_count,
        "words": words,          # empty list — see NOTE above
        "segments": segments,
    }


# ── Public API ────────────────────────────────────────────────────────────────

def transcribe_video_via_openrouter(
    video_path: str | Path,
    language: str | None = None,
    output_json: str | Path | None = None,
) -> dict:
    """
    Transcribe *video_path* using OpenAI Whisper-1 via OpenRouter.

    Parameters
    ----------
    video_path   : Path to the local video / audio file.
    language     : BCP-47 language code ("en", "ar", etc.) or None / "auto"
                   to let Whisper detect it automatically.
    output_json  : Optional path to save transcript.json.
                   Defaults to <video_stem>_transcript.json next to the video.

    Returns
    -------
    dict matching the production transcript.json schema.
    """
    video_path = Path(video_path).resolve()
    if not video_path.exists():
        raise FileNotFoundError(f"Video not found: {video_path}")

    print(f"\n{'='*60}")
    print("WHISPER via OPENROUTER — Transcription Experiment")
    print(f"{'='*60}")
    print(f"  Video   : {video_path}")
    print(f"  Language: {language or 'auto-detect'}")
    print(f"  Model   : {WHISPER_MODEL}")

    _check_ffmpeg()

    # ── Step 1: Extract audio to a temp file ──────────────────────────────────
    with tempfile.TemporaryDirectory(prefix="clipsai_whisper_") as tmp_dir:
        audio_path = Path(tmp_dir) / f"{video_path.stem}.wav"
        _extract_audio(video_path, audio_path)

        # ── Step 2: Call Whisper via OpenRouter ───────────────────────────────
        raw_response = _call_whisper(audio_path, language=language)

    # ── Step 3: Parse into our canonical format ───────────────────────────────
    transcript_data = _parse_response(raw_response)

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

    # ── Step 5: Preview first 3 segments ─────────────────────────────────────
    print(f"\n{'─'*60}")
    print("  SEGMENT PREVIEW (first 3):")
    print(f"{'─'*60}")
    for seg in transcript_data["segments"][:3]:
        print(f"  [{seg['start']:.1f}s – {seg['end']:.1f}s] {seg['text']}")
    if len(transcript_data["segments"]) > 3:
        print(f"  … and {len(transcript_data['segments']) - 3} more segments")

    print(f"\n{'='*60}")
    print("  SUCCESS — transcript.json ready for detect_clips pipeline!")
    print(f"{'='*60}\n")

    return transcript_data


# ── CLI entry-point ───────────────────────────────────────────────────────────

def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Transcribe a video with OpenAI Whisper-1 via OpenRouter."
    )
    parser.add_argument(
        "--video",
        required=True,
        help="Path to the input video file (mp4, mov, mkv, …)",
    )
    parser.add_argument(
        "--language",
        default=None,
        help="BCP-47 language code (e.g. 'en', 'ar'). Omit for auto-detect.",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Output path for transcript.json (default: next to the video file).",
    )
    return parser.parse_args()


def main() -> None:
    args = _parse_args()
    try:
        transcribe_video_via_openrouter(
            video_path=args.video,
            language=args.language,
            output_json=args.out,
        )
    except (FileNotFoundError, EnvironmentError, RuntimeError) as exc:
        print(f"\n❌ Error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
