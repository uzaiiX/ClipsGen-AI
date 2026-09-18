from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import SessionLocal
from app.dependencies.auth import decode_access_token
from app.models.db_models import Job
from app.models.schemas import YouTubeSubmitRequest, YouTubeSubmitResponse
from app.services import youtube as youtube_svc
from app.utils.job import job_manager

router = APIRouter(prefix="/youtube", tags=["youtube"])
_optional_bearer = HTTPBearer(auto_error=False)


def _get_optional_user_id(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_optional_bearer),
) -> Optional[str]:
    if not credentials:
        return None
    return decode_access_token(credentials.credentials)


@router.post("/submit", response_model=YouTubeSubmitResponse, status_code=201)
async def submit_youtube(
    req: YouTubeSubmitRequest,
    user_id: Optional[str] = Depends(_get_optional_user_id),
) -> YouTubeSubmitResponse:
    """
    Submit a YouTube URL for processing.
    """
    # 1. Basic URL validation (very simple for now)
    if "youtube.com" not in req.youtube_url and "youtu.be" not in req.youtube_url:
        raise HTTPException(status_code=400, detail="Invalid YouTube URL")

    # 2. Extract metadata and check duration/captions
    try:
        info = youtube_svc.get_video_info(req.youtube_url)
    except Exception as e:
        raise HTTPException(status_code=400, detail=youtube_svc.friendly_youtube_error(e))

    # 3. Create job
    job_id = job_manager.create_job()
    
    # 4. Persist to DB
    db = SessionLocal()
    try:
        db_job = Job(
            id=job_id,
            status="queued",
            source_type="youtube",
            youtube_url=req.youtube_url,
            youtube_title=info["title"],
            user_id=user_id,
            aspect_ratio=req.aspect_ratio,
        )
        db.add(db_job)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to create job in database")
    finally:
        db.close()

    # 5. Dispatch Celery task
    from app.tasks.pipeline import process_youtube_pipeline
    task = process_youtube_pipeline.delay(
        job_id, 
        req.youtube_url, 
        req.aspect_ratio, 
        req.language, 
        req.target_clips_range
    )

    # 6. Store task ID
    db = SessionLocal()
    try:
        db_job = db.query(Job).filter(Job.id == job_id).first()
        if db_job:
            db_job.celery_task_id = task.id
            db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()

    return YouTubeSubmitResponse(
        job_id=job_id,
        status="queued",
        youtube_url=req.youtube_url,
        youtube_title=info["title"],
        task_id=task.id,
        message="YouTube pipeline started. Poll GET /jobs/{job_id} for progress."
    )
