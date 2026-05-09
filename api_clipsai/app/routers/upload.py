from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import SessionLocal
from app.dependencies.auth import decode_access_token
from app.models.db_models import Job, User
from app.models.schemas import UploadResponse
from app.utils.job import job_manager

router = APIRouter(prefix="/upload", tags=["upload"])

_ALLOWED_EXTENSIONS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}
_MAX_SIZE_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB
_CHUNK_SIZE = 1024 * 1024  # 1 MB

_optional_bearer = HTTPBearer(auto_error=False)


def _get_optional_user_id(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_optional_bearer),
) -> Optional[str]:
    """Return user_id from Bearer token if present and valid, else None."""
    if not credentials:
        return None
    return decode_access_token(credentials.credentials)


@router.post("", response_model=UploadResponse, status_code=201)
async def upload_video(
    file: UploadFile = File(...),
    user_id: Optional[str] = Depends(_get_optional_user_id),
) -> UploadResponse:
    """
    Upload a video file and create a new processing job.
    If a valid Bearer token is supplied the job is linked to that user.

    Returns a *job_id* that must be passed to every subsequent /process/* call.

    Accepted formats: mp4, mov, avi, mkv, webm  |  Max size: 2 GB
    """
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in _ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"File type '{suffix}' is not supported. "
                f"Accepted: {', '.join(sorted(_ALLOWED_EXTENSIONS))}"
            ),
        )

    job_id = job_manager.create_job()
    video_path = job_manager.video_path(job_id)

    size = 0
    try:
        with open(video_path, "wb") as buffer:
            while True:
                chunk = await file.read(_CHUNK_SIZE)
                if not chunk:
                    break
                size += len(chunk)
                if size > _MAX_SIZE_BYTES:
                    buffer.close()
                    video_path.unlink(missing_ok=True)
                    job_manager.set_error(job_id, "File exceeds 2 GB limit")
                    raise HTTPException(
                        status_code=413,
                        detail="File too large. Maximum allowed size is 2 GB.",
                    )
                buffer.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:
        video_path.unlink(missing_ok=True)
        job_manager.set_error(job_id, str(exc))
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}") from exc

    job_manager.update_status(
        job_id,
        "uploaded",
        {"filename": file.filename, "size_bytes": size},
    )

    # Persist to PostgreSQL — link to user if token was provided
    db = SessionLocal()
    try:
        db_job = Job(
            id=job_id,
            status="uploaded",
            filename=file.filename,
            size_bytes=size,
            user_id=user_id,  # None for anonymous uploads
        )
        db.add(db_job)
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    return UploadResponse(
        job_id=job_id,
        status="uploaded",
        filename=file.filename or "",
        size_bytes=size,
    )
