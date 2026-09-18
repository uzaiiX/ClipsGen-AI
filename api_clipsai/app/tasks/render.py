"""Celery task: render a clip from saved EditorStateV1."""

from datetime import datetime, timezone

import json
import logging
import redis as _redis_sync

from app.celery_app import celery_app
from app.config import settings
from app.database import SessionLocal
from app.models.db_models import Clip
from app.services.render import render_editor_clip

logger = logging.getLogger(__name__)


_redis_client = None


def _get_redis():
    global _redis_client
    if _redis_client is None:
        _redis_client = _redis_sync.from_url(settings.redis_url, decode_responses=True)
    return _redis_client


def _publish(clip_id: str, status: str, progress: int, message: str) -> None:
    try:
        _get_redis().publish(
            f"clip:{clip_id}:export",
            json.dumps({
                "status": status,
                "progress": progress,
                "message": message,
            }),
        )
    except Exception:
        pass


@celery_app.task(
    bind=True,
    name="tasks.render_clip",
    max_retries=0,
    acks_late=True,
)
def render_clip(self, clip_id: str) -> dict:
    db = SessionLocal()
    try:
        clip = db.query(Clip).filter(Clip.id == clip_id).first()
        if clip is None:
            raise RuntimeError(f"Clip {clip_id} not found")
        state = clip.editor_state if isinstance(clip.editor_state, dict) else None
        if not state:
            raise RuntimeError("No editor state saved for this clip")

        def on_progress(pct: int, msg: str) -> None:
            clip.export_status = "rendering"
            clip.export_progress = pct
            clip.export_error = None
            db.commit()
            _publish(clip_id, "rendering", pct, msg)

        on_progress(5, "Starting export…")
        out_path = render_editor_clip(clip, state, progress=on_progress)

        clip.rendered_filename = out_path.name
        clip.rendered_path = str(out_path)
        clip.export_status = "completed"
        clip.export_progress = 100
        clip.export_error = None
        clip.editor_updated_at = datetime.now(timezone.utc)
        db.commit()
        _publish(clip_id, "completed", 100, "Export ready")
        try:
            from app.services import storage as r2
            from app.utils.job import job_manager
            r2.upload_job_file(clip.job_id, out_path, job_manager.job_dir(clip.job_id))
        except Exception:
            logger.exception("Background R2 upload failed for clip %s", clip_id)
        return {"clip_id": clip_id, "status": "completed", "filename": out_path.name}
    except Exception as exc:
        try:
            db.rollback()
            clip = db.query(Clip).filter(Clip.id == clip_id).first()
            if clip is not None:
                clip.export_status = "failed"
                clip.export_progress = 0
                clip.export_error = str(exc)[:2000]
                db.commit()
        except Exception:
            pass
        _publish(clip_id, "failed", 0, str(exc)[:200])
        raise
    finally:
        db.close()
