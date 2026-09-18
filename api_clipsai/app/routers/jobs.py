import httpx
from fastapi import APIRouter

import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import Body, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.config import settings
from app.database import SessionLocal, get_db
from app.dependencies.auth import get_current_user
from app.models.db_models import Clip, Job, User
from app.models.schemas import (
    ClipDetail,
    EditorAssetResponse,
    EditorDataResponse,
    EditorExportStartResponse,
    EditorExportStatusResponse,
    EditorStatePayload,
    JobStatusResponse,
)
from app.utils.job import job_manager

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str) -> JobStatusResponse:
    """
    Return the current status of a job.

    For jobs started via `POST /process/{job_id}/start` (async pipeline):
    - Includes `progress` (0-100), `current_step`, full `clips` list after completion.

    For jobs processed via the legacy step-by-step endpoints:
    - Returns filesystem-based status and file existence flags.
    """
    # ── DB-enriched path (async pipeline jobs) ────────────────────────────────
    db = SessionLocal()
    try:
        db_job = db.query(Job).filter(Job.id == job_id).first()
        if db_job is not None:
            return _build_status_response_from_db(job_id, db_job)
    except Exception:
        pass  # DB unavailable — fall through to filesystem
    finally:
        db.close()

    # ── Filesystem fallback (legacy / DB unavailable) ─────────────────────────
    job = job_manager.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found")

    return _build_status_response(job_id, job)


@router.post("/{job_id}/reset", response_model=JobStatusResponse)
def reset_job(job_id: str) -> JobStatusResponse:
    """
    Reset a **failed** job back to the last successfully completed step.

    Determined automatically by which output files exist on disk:
    - clips.json present  → reset to **clips_detected**
    - transcript.json present → reset to **transcribed**
    - video.mp4 present   → reset to **uploaded**

    Call this when a step fails (e.g. Gemini quota error) so you can
    retry without re-uploading or re-transcribing the video.
    """
    job = job_manager.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found")

    if job["status"] != "failed":
        raise HTTPException(
            status_code=400,
            detail=f"Job is not in 'failed' status (current: '{job['status']}'). Reset is only needed for failed jobs.",
        )

    # Walk back to the last successful state based on existing files
    if job_manager.clips_path(job_id).exists():
        target_status = "clips_detected"
    elif job_manager.transcript_path(job_id).exists():
        target_status = "transcribed"
    elif job_manager.video_path(job_id).exists():
        target_status = "uploaded"
    else:
        raise HTTPException(
            status_code=500,
            detail="No output files found — cannot determine a valid reset point.",
        )

    job_manager.update_status(job_id, target_status, {"error": None})
    updated_job = job_manager.get_job(job_id)

    return _build_status_response(job_id, updated_job)


@router.get("/clips/{clip_id}", response_model=ClipDetail)
def get_clip_detail(clip_id: str) -> ClipDetail:
    """Return metadata for a single clip by its ID."""
    db = SessionLocal()
    try:
        clip = db.query(Clip).filter(Clip.id == clip_id).first()
        if not clip:
            raise HTTPException(status_code=404, detail="Clip not found")
        return ClipDetail.model_validate(clip)
    finally:
        db.close()


_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"}
_AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"}
_ASSET_MAX_BYTES = 20 * 1024 * 1024


def _require_clip_owner(clip_id: str, user: User, db: Session) -> Clip:
    clip = db.query(Clip).filter(Clip.id == clip_id).first()
    if not clip:
        raise HTTPException(status_code=404, detail="Clip not found")
    job = db.query(Job).filter(Job.id == clip.job_id).first()
    if job is not None and job.user_id and job.user_id != user.id:
        raise HTTPException(status_code=403, detail="You do not have access to this clip")
    return clip


def _load_captions(clip: Clip) -> Optional[dict]:
    if not clip.captions_filename:
        return None
    from app.services import storage as r2
    captions_path = job_manager.output_dir(clip.job_id) / clip.captions_filename
    return r2.read_json(
        clip.job_id,
        f"output/{clip.captions_filename}",
        captions_path,
    )


def _persist_editor_state(clip: Clip, payload: dict, db: Session) -> dict:
    payload = dict(payload)
    payload["version"] = 1
    payload["clipId"] = clip.id
    payload["updatedAt"] = datetime.now(timezone.utc).isoformat()
    clip.editor_state = payload
    flag_modified(clip, "editor_state")
    clip.editor_updated_at = datetime.now(timezone.utc)
    title = (payload.get("metadata") or {}).get("title")
    if isinstance(title, str) and title.strip():
        clip.title = title.strip()[:500]
    db.commit()
    db.refresh(clip)
    return clip.editor_state


def _has_blob_urls(state: dict) -> bool:
    overlays = state.get("overlays") or {}
    for img in overlays.get("images") or []:
        url = str(img.get("url") or "")
        if url.startswith("blob:") or url.startswith("data:"):
            return True
    audio = state.get("audio") or {}
    track = audio.get("musicTrack") or {}
    url = str(track.get("url") or "")
    return url.startswith("blob:") or url.startswith("data:")


@router.get("/clips/{clip_id}/editor", response_model=EditorDataResponse)
def get_clip_editor_data(
    clip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EditorDataResponse:
    """Return clip metadata, captions, and saved editor_state for the editor."""
    clip = _require_clip_owner(clip_id, current_user, db)
    captions = _load_captions(clip)
    saved = clip.editor_state if isinstance(clip.editor_state, dict) else None
    if saved and saved.get("captions", {}).get("words"):
        captions = {
            "clip_title": (saved.get("metadata") or {}).get("title") or clip.title,
            "clip_start": 0,
            "clip_end": clip.duration,
            "clip_duration": clip.duration,
            "word_count": len(saved["captions"]["words"]),
            "words": saved["captions"]["words"],
        }
    return EditorDataResponse(
        clip=ClipDetail.model_validate(clip),
        captions=captions,
        editor_state=saved,
    )


@router.put("/clips/{clip_id}/editor-state")
def put_clip_editor_state(
    clip_id: str,
    body: EditorStatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Persist EditorStateV1. Does not render."""
    clip = _require_clip_owner(clip_id, current_user, db)
    if body.version != 1:
        raise HTTPException(status_code=400, detail="Unsupported editor state version")
    if body.clipId != clip_id:
        raise HTTPException(status_code=400, detail="clipId does not match URL")
    saved = _persist_editor_state(clip, body.model_dump(), db)
    return saved


@router.post("/clips/{clip_id}/assets", response_model=EditorAssetResponse)
async def upload_editor_asset(
    clip_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EditorAssetResponse:
    """Save an overlay image or music file next to the job on disk."""
    clip = _require_clip_owner(clip_id, current_user, db)
    suffix = Path(file.filename or "").suffix.lower()
    if suffix in _IMAGE_EXTS:
        asset_type = "image"
        max_bytes = 10 * 1024 * 1024
    elif suffix in _AUDIO_EXTS:
        asset_type = "audio"
        max_bytes = _ASSET_MAX_BYTES
    else:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{suffix}'. Use an image or audio file.",
        )

    original = re.sub(r"[^a-zA-Z0-9._-]", "_", Path(file.filename or "asset").name)[:80]
    filename = f"{uuid.uuid4().hex}_{original}"
    dest_dir = job_manager.editor_assets_dir(clip.job_id)
    dest = dest_dir / filename

    size = 0
    try:
        with open(dest, "wb") as buffer:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > max_bytes:
                    buffer.close()
                    dest.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=413,
                        detail=f"File too large. Maximum is {max_bytes // (1024 * 1024)} MB.",
                    )
                buffer.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"Asset upload failed: {exc}") from exc

    url = f"/downloads/{clip.job_id}/editor-assets/{filename}"
    from app.services import storage as r2
    if r2.uses_r2():
        try:
            r2.upload_job_file(clip.job_id, dest, job_manager.job_dir(clip.job_id))
        except Exception as exc:
            dest.unlink(missing_ok=True)
            raise HTTPException(
                status_code=502,
                detail=f"Could not store asset in R2: {exc}",
            ) from exc
    return EditorAssetResponse(
        id=f"asset-{uuid.uuid4().hex[:12]}",
        name=file.filename or filename,
        url=url,
        storageKey=f"{clip.job_id}/editor-assets/{filename}",
        type=asset_type,
        size=size,
    )


@router.post("/clips/{clip_id}/export", response_model=EditorExportStartResponse)
def start_clip_export(
    clip_id: str,
    body: Optional[EditorStatePayload] = Body(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EditorExportStartResponse:
    """Save editor state (if provided) and start an FFmpeg render."""
    clip = _require_clip_owner(clip_id, current_user, db)

    if body is not None:
        if body.version != 1:
            raise HTTPException(status_code=400, detail="Unsupported editor state version")
        if body.clipId != clip_id:
            raise HTTPException(status_code=400, detail="clipId does not match URL")
        state = _persist_editor_state(clip, body.model_dump(), db)
    else:
        state = clip.editor_state if isinstance(clip.editor_state, dict) else None
        if not state:
            raise HTTPException(status_code=400, detail="No editor state to export. Save first.")

    if _has_blob_urls(state):
        raise HTTPException(
            status_code=400,
            detail="Overlay or music files are still local-only. Re-upload them before exporting.",
        )

    if clip.export_status == "rendering":
        raise HTTPException(status_code=409, detail="An export is already in progress for this clip.")

    from app.tasks.render import render_clip

    try:
        task = render_clip.delay(clip_id)
    except Exception as exc:
        clip.export_status = "failed"
        clip.export_error = f"Could not start export worker: {exc}"[:2000]
        db.commit()
        raise HTTPException(status_code=503, detail="Could not start export worker. Is Celery running?") from exc
    clip.export_status = "rendering"
    clip.export_progress = 0
    clip.export_error = None
    clip.export_task_id = task.id
    db.commit()

    return EditorExportStartResponse(
        task_id=task.id,
        export_status="rendering",
        message="Export started",
    )


@router.get("/clips/{clip_id}/export/status", response_model=EditorExportStatusResponse)
def get_clip_export_status(
    clip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EditorExportStatusResponse:
    clip = _require_clip_owner(clip_id, current_user, db)
    status = clip.export_status or "idle"
    download_url = None
    if status == "completed" and clip.rendered_filename:
        download_url = f"/downloads/{clip.job_id}/rendered/{clip.rendered_filename}"
    message = {
        "idle": "Not started",
        "rendering": "Rendering your clip…",
        "completed": "Export ready",
        "failed": clip.export_error or "Export failed",
    }.get(status, status)
    return EditorExportStatusResponse(
        status=status,
        progress=clip.export_progress or 0,
        message=message,
        download_url=download_url,
        error=clip.export_error,
        filename=clip.rendered_filename if status == "completed" else None,
    )


# ── Helpers ───────────────────────────────────────────────────────────────────


def _build_status_response_from_db(job_id: str, db_job: Job) -> JobStatusResponse:
    """Build a rich JobStatusResponse from the PostgreSQL Job row."""
    job_dir = job_manager.job_dir(job_id)
    output_dir = job_dir / "output"

    output_clips: list[str] = []
    if output_dir.exists():
        output_clips = sorted(f.name for f in output_dir.iterdir() if f.suffix == ".mp4")

    files = {
        "video": (job_dir / "video.mp4").exists(),
        "transcript": (job_dir / "transcript.json").exists(),
        "clips": (job_dir / "clips.json").exists(),
        "output_clips": output_clips,
    }

    clips = [ClipDetail.model_validate(c) for c in db_job.clips]

    return JobStatusResponse(
        job_id=db_job.id,
        status=db_job.status,
        created_at=db_job.created_at.isoformat() if db_job.created_at else "",
        updated_at=db_job.updated_at.isoformat() if db_job.updated_at else "",
        error=db_job.error,
        files=files,
        current_step=db_job.current_step,
        progress=db_job.progress,
        aspect_ratio=db_job.aspect_ratio,
        language=db_job.language,
        video_duration=db_job.video_duration,
        word_count=db_job.word_count,
        clips_count=db_job.clips_count,
        task_id=db_job.celery_task_id,
        completed_at=db_job.completed_at.isoformat() if db_job.completed_at else None,
        source_type=db_job.source_type,
        youtube_url=db_job.youtube_url,
        youtube_title=db_job.youtube_title,
        clips=clips,
    )


def _build_status_response(job_id: str, job: dict) -> JobStatusResponse:
    job_dir = job_manager.job_dir(job_id)
    output_dir = job_dir / "output"

    output_clips: list[str] = []
    if output_dir.exists():
        output_clips = sorted(f.name for f in output_dir.iterdir() if f.suffix == ".mp4")

    files = {
        "video": (job_dir / "video.mp4").exists(),
        "transcript": (job_dir / "transcript.json").exists(),
        "clips": (job_dir / "clips.json").exists(),
        "output_clips": output_clips,
    }

    return JobStatusResponse(
        job_id=job["job_id"],
        status=job["status"],
        created_at=job["created_at"],
        updated_at=job["updated_at"],
        error=job.get("error"),
        files=files,
    )


# ── LLM connectivity test ─────────────────────────────────────────────────────


@router.get("/test/llm", tags=["debug"])
def test_llm_connection() -> dict:
    """
    Send a tiny test request to OpenRouter to verify the API key and
    model are working. Returns the model's response or a detailed error.

    Hit this after every server restart to confirm the LLM is reachable.
    """
    key = settings.openrouter_api_key
    model = settings.openrouter_model

    payload = {
        "model": model,
        "messages": [{"role": "user", "content": 'Reply with the single word "ok"'}],
        "max_tokens": 5,
        "temperature": 0,
    }

    try:
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "HTTP-Referer": "https://clipsai.app",
                    "X-Title": "ClipsAI",
                },
                json=payload,
            )
    except httpx.RequestError as exc:
        raise HTTPException(status_code=503, detail=f"Network error: {exc}") from exc

    if resp.status_code != 200:
        raise HTTPException(
            status_code=resp.status_code,
            detail=f"OpenRouter error {resp.status_code}: {resp.text[:400]}",
        )

    data = resp.json()
    reply = data["choices"][0]["message"]["content"].strip()

    return {
        "status": "ok",
        "model": model,
        "key_prefix": key[:14] + "...",
        "reply": reply,
    }
