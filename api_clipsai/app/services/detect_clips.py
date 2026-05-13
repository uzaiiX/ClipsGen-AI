"""
LLM clip-detection service — powered by OpenRouter.

Uses httpx directly (no SDK) so the Authorization header is always sent
correctly regardless of SDK version changes.

Any model on https://openrouter.ai/models can be swapped via
OPENROUTER_MODEL in .env without touching this file.

Reads transcript.json → builds a timestamped prompt → calls the LLM →
validates the returned JSON array → saves clips.json.
"""

import json
from typing import Any

import httpx

from app.config import settings
from app.utils.job import job_manager

_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
_REQUEST_TIMEOUT = 120.0  # seconds

_SYSTEM_PROMPT = """\
You are a social media content editor specialising in viral short-form video.
Your only job is to return a valid JSON array — no markdown fences, no
explanation, nothing else. Follow the user's instructions exactly.\
"""

_USER_PROMPT_TEMPLATE = """\
Below is a timestamped transcript of a long-form video ({video_duration:.0f} seconds total).

═══════════════════════════════════════════════
STRICT DURATION RULE — THIS IS NON-NEGOTIABLE:
  Every clip MUST be between {min_dur:.0f} and {max_dur:.0f} seconds long.
  (end_time - start_time) must be >= {min_dur:.0f} and <= {max_dur:.0f}.
  Any clip outside this range is INVALID. Do not return invalid clips.
═══════════════════════════════════════════════

Your task: identify {target_clips_range} of the most engaging, viral-worthy moments.

Good clip selection criteria:
- Compelling stories or personal anecdotes with a clear start and end
- Surprising or counterintuitive statements with context
- Emotional or inspirational moments
- Concrete actionable advice or step-by-step tips
- Funny or entertaining exchanges
- Strong hooks or memorable quotable lines

CRITICAL CONTEXT & COMPLETENESS RULE:
- The clip MUST form a complete thought and make sense on its own.
- It MUST NOT end mid-sentence or mid-topic. Make sure the start_time and end_time capture the full context of the speaker's point.
- The `reason` field should explain why this specific cut is engaging AND why this specific end_time was chosen to complete the context.

TRANSCRIPT:
{transcript_text}

Return ONLY a JSON array using this exact schema — no other text:
[
  {{
    "start_time": <float — seconds from transcript>,
    "end_time":   <float — seconds from transcript>,
    "title":      "<3 to 6 word descriptive title>",
    "reason":     "<why is this clip engaging AND how does this cut preserve the full context>"
  }}
]

Final checklist before responding:
✓ Between {target_clips_range} clips are identified
✓ Every clip duration is between {min_dur:.0f}s and {max_dur:.0f}s
✓ No clips overlap
✓ Every clip ends on a completed thought/sentence, not cut off
✓ Timestamps exist in the transcript
✓ Output is a bare JSON array, nothing else\
"""


def detect_clips(job_id: str, target_clips_range: str = "3 to 8") -> list[dict[str, Any]]:
    """
    Call the configured OpenRouter model to detect interesting clips.

    Returns a validated list of clip dicts and saves clips.json.

    Raises
    ------
    FileNotFoundError
        If transcript.json does not exist for *job_id*.
    RuntimeError
        If the OpenRouter API returns a non-200 status.
    ValueError
        If the LLM response cannot be parsed as a JSON array.
    """
    transcript_path = job_manager.transcript_path(job_id)
    if not transcript_path.exists():
        raise FileNotFoundError(f"Transcript not found for job {job_id}")

    with open(transcript_path, encoding="utf-8") as f:
        transcript_data: dict[str, Any] = json.load(f)

    # ── Build timestamped transcript text ────────────────────────────────────
    segments = transcript_data.get("segments", [])
    video_duration: float = transcript_data.get("duration", 0.0)

    transcript_lines: list[str] = []
    for seg in segments:
        start = seg.get("start", 0.0)
        end = seg.get("end", 0.0)
        text = seg.get("text", "").strip()
        if text:
            transcript_lines.append(f"[{start:.1f}s - {end:.1f}s] {text}")

    transcript_text = "\n".join(transcript_lines)

    min_dur = settings.min_clip_duration
    max_dur = settings.max_clip_duration

    # ── Call OpenRouter via httpx ─────────────────────────────────────────────
    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://clipsai.app",
        "X-Title": "ClipsAI",
    }

    payload: dict[str, Any] = {
        "model": settings.openrouter_model,
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {
                "role": "user",
                "content": _USER_PROMPT_TEMPLATE.format(
                    transcript_text=transcript_text,
                    video_duration=video_duration,
                    min_dur=min_dur,
                    max_dur=max_dur,
                    target_clips_range=target_clips_range,
                ),
            },
        ],
        "temperature": 0.3,
        "response_format": {"type": "json_object"},
    }

    with httpx.Client(timeout=_REQUEST_TIMEOUT) as client:
        response = client.post(_OPENROUTER_URL, headers=headers, json=payload)

    if response.status_code != 200:
        raise RuntimeError(
            f"OpenRouter API error {response.status_code}: {response.text[:500]}"
        )

    data = response.json()
    raw_text: str = data["choices"][0]["message"]["content"].strip()

    # ── Parse ─────────────────────────────────────────────────────────────────
    # Some models wrap the array: {"clips": [...]} or {"moments": [...]}
    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise ValueError(
            f"LLM returned non-JSON output: {raw_text[:400]}"
        ) from exc

    if isinstance(parsed, dict):
        lists = [v for v in parsed.values() if isinstance(v, list)]
        if not lists:
            raise ValueError(
                f"Expected a JSON array inside the LLM response, "
                f"got keys: {list(parsed.keys())}"
            )
        raw_clips: list[dict[str, Any]] = lists[0]
    elif isinstance(parsed, list):
        raw_clips = parsed
    else:
        raise ValueError(f"Expected a JSON array from LLM, got: {type(parsed)}")

    # ── Server-side duration validation ───────────────────────────────────────
    # Never trust the LLM for numeric constraints — enforce them here.
    validated: list[dict[str, Any]] = []
    skipped: list[str] = []

    for clip in raw_clips:
        start = float(clip["start_time"])
        end = float(clip["end_time"])
        duration = round(end - start, 2)
        title = clip.get("title", f"Clip {len(validated) + 1}")

        # Too short — try to extend end_time up to max_dur
        if duration < min_dur:
            extended_end = start + min_dur
            # Only extend if within video bounds
            if video_duration > 0 and extended_end <= video_duration:
                end = extended_end
                duration = round(end - start, 2)
            else:
                skipped.append(f'"{title}" ({duration}s < {min_dur}s min, cannot extend)')
                continue

        # Too long — truncate to max_dur
        if duration > max_dur:
            end = start + max_dur
            duration = round(end - start, 2)

        validated.append(
            {
                "index": len(validated) + 1,
                "start_time": start,
                "end_time": end,
                "duration": duration,
                "title": title,
                "reason": clip.get("reason", ""),
            }
        )

    if skipped:
        # Surface dropped clips in job metadata — non-fatal
        print(f"[detect_clips] Dropped {len(skipped)} clip(s) below min duration: {skipped}")

    # ── Persist ───────────────────────────────────────────────────────────────
    clips_path = job_manager.clips_path(job_id)
    with open(clips_path, "w", encoding="utf-8") as f:
        json.dump(validated, f, indent=2, ensure_ascii=False)

    return validated
