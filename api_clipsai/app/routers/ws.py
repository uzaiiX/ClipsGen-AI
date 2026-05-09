"""WebSocket endpoint for live job progress.

Connect: ws://localhost:8000/ws/{job_id}

Strategy (hybrid):
  - Task A: Subscribe to Redis pub/sub — forwards messages the moment Celery
    publishes them (instant for fast steps).
  - Task B: Poll the DB every HEARTBEAT_INTERVAL seconds and push current state
    — keeps the client updated during long steps like WhisperX transcription
    where Celery publishes nothing for 8+ minutes.

Both tasks share an asyncio.Event; whichever detects a terminal status first
sets the event and both tasks exit cleanly.
"""

import asyncio
import json
import logging

import redis.asyncio as aioredis
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models.db_models import Job

logger = logging.getLogger(__name__)
router = APIRouter(tags=["websocket"])

HEARTBEAT_INTERVAL = 8  # seconds between DB-poll heartbeats

_STEP_MESSAGES = {
    "transcribing":    "Transcribing your video, wait it will take a while… - you can leave the page once completed we will send you an email",
    "detecting_clips": "Finding the most viral moments with AI…",
    "exporting":       "Exporting clips",
    "cropping":        "Smart-cropping with AI, wait it will take a while…",
    "finalizing":      "Extracting thumbnail and wrapping up…",
}

_TERMINAL = {"completed", "failed", "not_found"}


def _current_state(db: Session, job_id: str) -> dict:
    """Return a progress snapshot from the DB."""
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        return {"status": "not_found", "step": "", "progress": 0, "message": "Job not found"}
    step = job.current_step or ""
    return {
        "status": job.status,
        "step": step,
        "progress": job.progress or 0,
        "message": _STEP_MESSAGES.get(step, _get_status_message(job.status)),
    }


def _get_status_message(status: str) -> str:
    return {
        "uploaded":       "Video uploaded. Starting pipeline soon…",
        "processing":     "Processing your video…",
        "transcribed":    "Transcription complete. Detecting clips…",
        "clips_detected": "Clips detected. Exporting…",
        "exported":       "Export complete. Cropping…",
        "cropped":        "Cropping complete. Finalising…",
        "completed":      "All done! Your clips are ready.",
        "failed":         "Processing failed. Please try again.",
    }.get(status, "Processing…")


@router.websocket("/ws/{job_id}")
async def job_progress_ws(websocket: WebSocket, job_id: str) -> None:
    await websocket.accept()
    db = SessionLocal()
    r = aioredis.from_url(settings.redis_url, decode_responses=True)
    pubsub = r.pubsub()
    await pubsub.subscribe(f"job:{job_id}:progress")

    done = asyncio.Event()

    # ── Task A: forward Redis pub/sub messages immediately ────────────────────
    async def redis_listener() -> None:
        try:
            async for message in pubsub.listen():
                if done.is_set():
                    break
                if message["type"] != "message":
                    continue
                try:
                    await websocket.send_text(message["data"])
                    if json.loads(message["data"]).get("status") in _TERMINAL:
                        done.set()
                        return
                except Exception:
                    done.set()
                    return
        except Exception as exc:
            logger.debug("Redis listener exited for %s: %s", job_id, exc)
            done.set()

    # ── Task B: DB heartbeat every HEARTBEAT_INTERVAL seconds ─────────────────
    async def heartbeat_sender() -> None:
        try:
            while not done.is_set():
                await asyncio.sleep(HEARTBEAT_INTERVAL)
                if done.is_set():
                    break
                # Re-open a fresh DB session to avoid stale reads
                hb_db = SessionLocal()
                try:
                    current = _current_state(hb_db, job_id)
                finally:
                    hb_db.close()
                try:
                    await websocket.send_text(json.dumps(current))
                except Exception:
                    done.set()
                    return
                if current["status"] in _TERMINAL:
                    done.set()
                    return
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.debug("Heartbeat sender exited for %s: %s", job_id, exc)
            done.set()

    try:
        # Send initial state immediately on connect
        initial = _current_state(db, job_id)
        await websocket.send_text(json.dumps(initial))

        if initial["status"] in _TERMINAL:
            return

        # Run both tasks concurrently
        listener_task  = asyncio.create_task(redis_listener())
        heartbeat_task = asyncio.create_task(heartbeat_sender())

        # Wait until one of the tasks signals completion
        await done.wait()

        listener_task.cancel()
        heartbeat_task.cancel()
        await asyncio.gather(listener_task, heartbeat_task, return_exceptions=True)

    except WebSocketDisconnect:
        logger.info("WS client disconnected for job %s", job_id)
        done.set()
    except Exception as exc:
        logger.warning("WS error for job %s: %s", job_id, exc)
        done.set()
    finally:
        try:
            await pubsub.unsubscribe(f"job:{job_id}:progress")
        except Exception:
            pass
        await r.aclose()
        db.close()
