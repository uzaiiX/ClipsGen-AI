from pathlib import Path

from fastapi import APIRouter, HTTPException

from app.config import settings
from app.database import SessionLocal
from app.models.db_models import Job
from app.models.schemas import (
    ClipResult,
    CropRequest,
    CropResponse,
    CroppedClip,
    DetectClipsRequest,
    DetectClipsResponse,
    ExportedClip,
    ExportRequest,
    ExportResponse,
    PipelineStartRequest,
    PipelineStartResponse,
    TranscribeRequest,
    TranscribeResponse,
)
from app.services import crop as crop_svc
from app.services import detect_clips as detect_clips_svc
from app.services import export as export_svc
from app.services import transcribe as transcribe_svc
from app.utils.job import job_manager

router = APIRouter(prefix="/process", tags=["process"])


# ── Helpers ──────────────────────────────────────────────────────────────────


def _require_job(job_id: str) -> dict:
    job = job_manager.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found")
    return job


def _require_status_or_retry(
    job: dict,
    allowed: tuple[str, ...],
    retry_if_file: Path,
) -> None:
    """
    Accept the job if its status is in *allowed*.
    Also accept it when status is 'failed' AND the prerequisite file already
    exists on disk — this lets callers retry a step that previously errored
    without having to re-run the whole pipeline from scratch.
    """
    status = job["status"]
    if status in allowed:
        return
    if status == "failed" and retry_if_file.exists():
        return
    raise HTTPException(
        status_code=400,
        detail=(
            f"Job is in status '{status}'. "
            f"Required: {' or '.join(allowed)}"
            + (" (or 'failed' with prerequisite file present for retry)" if status == "failed" else "")
        ),
    )


# ── POST /process/transcribe ─────────────────────────────────────────────────


@router.post("/transcribe", response_model=TranscribeResponse)
def transcribe(req: TranscribeRequest) -> TranscribeResponse:
    """
    Run WhisperX large-v3 transcription with word-level alignment.

    Prerequisite: job must be in **uploaded** status.
    Retry: also accepted when status is **failed** and video.mp4 exists
    (but transcript.json does not — otherwise use detect-clips directly).
    """
    job = _require_job(req.job_id)
    _require_status_or_retry(
        job,
        allowed=("uploaded",),
        retry_if_file=job_manager.video_path(req.job_id),
    )

    job_manager.update_status(req.job_id, "transcribing")

    try:
        result = transcribe_svc.transcribe(req.job_id, req.language)
    except Exception as exc:
        job_manager.set_error(req.job_id, str(exc))
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    job_manager.update_status(
        req.job_id,
        "transcribed",
        {
            "language": result["language"],
            "word_count": result["word_count"],
            "duration": result["duration"],
        },
    )

    return TranscribeResponse(
        job_id=req.job_id,
        status="transcribed",
        language=result["language"],
        word_count=result["word_count"],
        duration=result["duration"],
    )


# ── POST /process/detect-clips ───────────────────────────────────────────────


@router.post("/detect-clips", response_model=DetectClipsResponse)
def detect_clips(req: DetectClipsRequest) -> DetectClipsResponse:
    """
    Send the transcript to Gemini 2.0 Flash and get back a JSON array of
    interesting clip moments.

    Prerequisite: job must be in **transcribed** status.
    Retry: also accepted when status is **failed** and transcript.json exists
    — no need to re-run transcription after a Gemini error.
    """
    job = _require_job(req.job_id)
    _require_status_or_retry(
        job,
        allowed=("transcribed",),
        retry_if_file=job_manager.transcript_path(req.job_id),
    )

    job_manager.update_status(req.job_id, "detecting_clips")

    try:
        clips = detect_clips_svc.detect_clips(req.job_id, req.target_clips_range)
    except Exception as exc:
        job_manager.set_error(req.job_id, str(exc))
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    job_manager.update_status(
        req.job_id,
        "clips_detected",
        {"clips_count": len(clips)},
    )

    return DetectClipsResponse(
        job_id=req.job_id,
        status="clips_detected",
        clips=[ClipResult(**c) for c in clips],
    )


# ── POST /process/export ─────────────────────────────────────────────────────


@router.post("/export", response_model=ExportResponse)
def export(req: ExportRequest) -> ExportResponse:
    """
    Use FFmpeg to trim the original video into one mp4 file per detected clip.

    Prerequisite: job must be in **clips_detected** status.
    Retry: also accepted when status is **failed** and clips.json exists.
    """
    job = _require_job(req.job_id)
    _require_status_or_retry(
        job,
        allowed=("clips_detected",),
        retry_if_file=job_manager.clips_path(req.job_id),
    )

    job_manager.update_status(req.job_id, "exporting")

    try:
        exported = export_svc.export_clips(req.job_id)
    except Exception as exc:
        job_manager.set_error(req.job_id, str(exc))
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    job_manager.update_status(
        req.job_id,
        "exported",
        {"exported_clips": len(exported)},
    )

    return ExportResponse(
        job_id=req.job_id,
        status="exported",
        clips=[ExportedClip(**c) for c in exported],
    )


# ── POST /process/crop ───────────────────────────────────────────────────────


@router.post("/crop", response_model=CropResponse)
def crop(req: CropRequest) -> CropResponse:
    """
    YOLO-based smart crop — reframe each exported clip to the target aspect ratio.

    For each trimmed clip in output/:
      1. Samples 1 frame/sec and runs YOLOv8 person detection.
      2. Tracks the primary subject (largest bounding box = closest to camera).
      3. Applies EMA smoothing to prevent jitter.
      4. Writes cropped video to output/cropped/<title>_<ratio>.mp4

    Supported ratios: **9:16**, **1:1**, **4:3**, **16:9**

    If no person is detected, falls back to a clean center crop.

    Prerequisite: job must be in **exported** status.
    Retry: also accepted when status is **failed** and output/ dir has clips.
    """
    from app.services.crop import SUPPORTED_ASPECT_RATIOS

    job = _require_job(req.job_id)

    # Allow retry if at least one trimmed clip exists on disk
    output_dir = job_manager.output_dir(req.job_id)
    any_clip = output_dir / "*.mp4"  # checked below by file existence
    _require_status_or_retry(
        job,
        allowed=("exported",),
        retry_if_file=output_dir,
    )

    if req.aspect_ratio not in SUPPORTED_ASPECT_RATIOS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Unsupported aspect ratio '{req.aspect_ratio}'. "
                f"Choose from: {list(SUPPORTED_ASPECT_RATIOS)}"
            ),
        )

    cropped_dir = job_manager.cropped_dir(req.job_id)
    cropped_dir.mkdir(parents=True, exist_ok=True)

    # Find all trimmed clips (exclude captions files)
    trimmed_clips = sorted(
        [f for f in output_dir.iterdir() if f.suffix == ".mp4" and f.is_file()]
    )
    if not trimmed_clips:
        raise HTTPException(
            status_code=400,
            detail="No trimmed clips found in output/. Run /process/export first.",
        )

    job_manager.update_status(req.job_id, "cropping")

    ratio_slug = req.aspect_ratio.replace(":", "x")
    cropped: list[dict] = []

    try:
        for idx, clip_path in enumerate(trimmed_clips, start=1):
            stem = clip_path.stem
            out_filename = f"{stem}_{ratio_slug}.mp4"
            out_path = cropped_dir / out_filename

            meta = crop_svc.smart_crop_clip(
                input_path=clip_path,
                output_path=out_path,
                aspect_ratio=req.aspect_ratio,
            )

            cropped.append(
                {
                    "index": idx,
                    "filename": out_filename,
                    "path": str(out_path),
                    "aspect_ratio": req.aspect_ratio,
                    **meta,
                }
            )
    except Exception as exc:
        job_manager.set_error(req.job_id, str(exc))
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    job_manager.update_status(
        req.job_id,
        "cropped",
        {"cropped_clips": len(cropped), "aspect_ratio": req.aspect_ratio},
    )

    return CropResponse(
        job_id=req.job_id,
        status="cropped",
        aspect_ratio=req.aspect_ratio,
        clips=[CroppedClip(**c) for c in cropped],
    )


# ── POST /process/{job_id}/start ─────────────────────────────────────────────


_ACTIVE_STATUSES = ("processing", "transcribing", "detecting_clips", "exporting", "cropping")


@router.post("/{job_id}/start", response_model=PipelineStartResponse, tags=["pipeline"])
def start_pipeline(job_id: str, req: PipelineStartRequest = None) -> PipelineStartResponse:
    """
    Kick off the **full async pipeline** for an uploaded video.

    This is the primary endpoint for the frontend. It:
    1. Validates the video is in 'uploaded' (or 'failed') status
    2. Dispatches a Celery background task: transcribe → detect-clips → export → crop
    3. Returns **immediately** with `task_id` — the video is processed in the background

    Poll `GET /jobs/{job_id}` for live status, progress (0-100), and final clip results.

    Supported aspect ratios: **9:16** (default), **1:1**, **4:3**, **16:9**, **original**
    (original = no smart-crop; keeps exported clip framing).
    """
    from app.tasks.pipeline import process_video_pipeline

    if req is None:
        req = PipelineStartRequest()

    job = _require_job(job_id)

    # Block if already actively processing
    if job["status"] in _ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Job is already being processed (status: '{job['status']}'). "
                "Poll GET /jobs/{job_id} to check progress."
            ),
        )

    if job["status"] == "completed":
        raise HTTPException(
            status_code=400,
            detail="Job is already completed. Upload a new video to process again.",
        )

    aspect_ratio = req.aspect_ratio or settings.default_aspect_ratio

    # Mark as queued in DB before dispatching
    db = SessionLocal()
    try:
        db_job = db.query(Job).filter(Job.id == job_id).first()
        if db_job:
            db_job.status = "queued"
            db_job.aspect_ratio = aspect_ratio
            db_job.error = None
            db_job.progress = 0
            db_job.current_step = None
            from datetime import datetime, timezone
            db_job.updated_at = datetime.now(timezone.utc)
            db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    # Dispatch the Celery task (non-blocking)
    task = process_video_pipeline.delay(job_id, aspect_ratio, req.language, req.target_clips_range)

    # Store the Celery task_id so it can be surfaced in GET /jobs/{job_id}
    db = SessionLocal()
    try:
        db_job = db.query(Job).filter(Job.id == job_id).first()
        if db_job:
            db_job.celery_task_id = task.id
            from datetime import datetime, timezone
            db_job.updated_at = datetime.now(timezone.utc)
            db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    return PipelineStartResponse(
        job_id=job_id,
        status="queued",
        task_id=task.id,
        aspect_ratio=aspect_ratio,
        message="Pipeline started. Poll GET /jobs/{job_id} for progress and results.",
    )
