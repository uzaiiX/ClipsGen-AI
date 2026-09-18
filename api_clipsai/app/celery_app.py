from celery import Celery

from app.config import settings

celery_app = Celery(
    "clipsai",
    broker=settings.redis_url,
    backend=settings.redis_url,
    include=["app.tasks.pipeline", "app.tasks.render"],
)

celery_app.conf.update(
    # Serialization
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],

    # Time
    timezone="UTC",
    enable_utc=True,

    # Reliability — ack only after task finishes so it can be re-queued on crash
    task_acks_late=True,

    # One video at a time per worker (transcription + YOLO are CPU/GPU heavy)
    worker_prefetch_multiplier=1,

    # Track when tasks move to "started" state
    task_track_started=True,

    # Keep results for 24 hours
    result_expires=86400,
)
