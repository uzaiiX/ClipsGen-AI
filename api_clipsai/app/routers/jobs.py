import httpx
from fastapi import APIRouter, HTTPException

from app.config import settings
from app.database import SessionLocal
from app.models.db_models import Clip, Job
from app.models.schemas import ClipDetail, EditorDataResponse, JobStatusResponse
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


@router.get("/clips/{clip_id}/editor", response_model=EditorDataResponse)
def get_clip_editor_data(clip_id: str) -> EditorDataResponse:
    """
    Return both clip metadata and word-level captions content for the editor.
    """
    db = SessionLocal()
    try:
        clip = db.query(Clip).filter(Clip.id == clip_id).first()
        if not clip:
            raise HTTPException(status_code=404, detail="Clip not found")

        # Load captions from disk if they exist
        captions = None
        if clip.captions_filename:
            import json
            captions_path = job_manager.output_dir(clip.job_id) / clip.captions_filename
            if captions_path.exists():
                with open(captions_path, "r") as f:
                    captions = json.load(f)

        return EditorDataResponse(
            clip=ClipDetail.model_validate(clip),
            captions=captions
        )
    finally:
        db.close()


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
