import uuid
from datetime import datetime, timezone

from sqlalchemy import BigInteger, Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ── Users ─────────────────────────────────────────────────────────────────────


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=_uuid)

    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=True)   # null for Google-only users
    google_id = Column(String(255), unique=True, nullable=True, index=True)

    name = Column(String(255), nullable=True)
    avatar_url = Column(String(1000), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now())

    projects = relationship("Project", back_populates="user", cascade="all, delete-orphan")
    jobs = relationship("Job", back_populates="user")

    @property
    def user_id(self) -> str:
        return self.id


# ── Projects ──────────────────────────────────────────────────────────────────


class Project(Base):
    __tablename__ = "projects"

    id = Column(String(36), primary_key=True, default=_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    name = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="projects")
    jobs = relationship("Job", back_populates="project", cascade="all, delete-orphan")


# ── Jobs ──────────────────────────────────────────────────────────────────────


class Job(Base):
    __tablename__ = "jobs"

    id = Column(String(36), primary_key=True, default=_uuid)

    # ── Ownership (nullable for backward-compat with pre-auth jobs) ───────────
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True)

    # ── Pipeline state ────────────────────────────────────────────────────────
    status = Column(String(50), nullable=False, default="uploaded")
    current_step = Column(String(50), nullable=True)
    progress = Column(Integer, default=0)
    celery_task_id = Column(String(255), nullable=True)

    # ── Upload metadata ───────────────────────────────────────────────────────
    filename = Column(String(500), nullable=True)
    size_bytes = Column(BigInteger, nullable=True)
    aspect_ratio = Column(String(10), default="9:16")

    # ── Source metadata (YouTube) ─────────────────────────────────────────────
    source_type = Column(String(20), default="upload", nullable=False)  # "upload" | "youtube"
    youtube_url = Column(String(2000), nullable=True)
    youtube_title = Column(String(500), nullable=True)

    # ── Processing results ────────────────────────────────────────────────────
    language = Column(String(20), nullable=True)
    video_duration = Column(Float, nullable=True)
    word_count = Column(Integer, nullable=True)
    clips_count = Column(Integer, nullable=True)
    error = Column(Text, nullable=True)

    # ── Timestamps ────────────────────────────────────────────────────────────
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now())
    completed_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="jobs")
    project = relationship("Project", back_populates="jobs")
    clips = relationship("Clip", back_populates="job", cascade="all, delete-orphan")

    @property
    def job_id(self) -> str:
        return self.id


# ── Clips ─────────────────────────────────────────────────────────────────────


class Clip(Base):
    __tablename__ = "clips"

    id = Column(String(36), primary_key=True, default=_uuid)
    job_id = Column(String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False)
    index = Column(Integer, nullable=False)

    # ── Clip content metadata ─────────────────────────────────────────────────
    title = Column(String(500), nullable=True)
    reason = Column(Text, nullable=True)
    start_time = Column(Float, nullable=True)
    end_time = Column(Float, nullable=True)
    duration = Column(Float, nullable=True)

    # ── Trimmed clip ──────────────────────────────────────────────────────────
    video_filename = Column(String(500), nullable=True)
    video_path = Column(String(1000), nullable=True)

    # ── Word-level captions ───────────────────────────────────────────────────
    captions_filename = Column(String(500), nullable=True)
    captions_path = Column(String(1000), nullable=True)
    captions_count = Column(Integer, default=0)

    # ── Cropped clip ──────────────────────────────────────────────────────────
    cropped_filename = Column(String(500), nullable=True)
    cropped_path = Column(String(1000), nullable=True)
    subject_detections = Column(Integer, nullable=True)
    crop_method = Column(String(50), nullable=True)
    crop_w = Column(Integer, nullable=True)
    crop_h = Column(Integer, nullable=True)

    # ── Editor persist + render ───────────────────────────────────────────────
    editor_state = Column(JSONB, nullable=True)
    editor_updated_at = Column(DateTime(timezone=True), nullable=True)
    rendered_filename = Column(String(500), nullable=True)
    rendered_path = Column(String(1000), nullable=True)
    export_status = Column(String(50), nullable=False, default="idle")
    export_progress = Column(Integer, default=0)
    export_error = Column(Text, nullable=True)
    export_task_id = Column(String(255), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    job = relationship("Job", back_populates="clips")
