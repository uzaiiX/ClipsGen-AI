from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, EmailStr


# ── Auth ─────────────────────────────────────────────────────────────────────


class UserRegister(BaseModel):
    name: str
    email: EmailStr
    password: str


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    name: Optional[str] = None
    avatar_url: Optional[str] = None
    google_id: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = None


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    description: Optional[str] = None
    created_at: Optional[datetime] = None


# ── Upload ──────────────────────────────────────────────────────────────────


class UploadResponse(BaseModel):
    job_id: str
    status: str
    filename: str
    size_bytes: int
    source_type: str = "upload"


# ── YouTube ──────────────────────────────────────────────────────────────────


class YouTubeSubmitRequest(BaseModel):
    youtube_url: str
    aspect_ratio: str = "9:16"
    language: Optional[str] = "auto"
    target_clips_range: str = "3 to 8"


class YouTubeSubmitResponse(BaseModel):
    job_id: str
    status: str
    youtube_url: str
    youtube_title: Optional[str] = None
    task_id: str
    message: str


# ── Transcribe ───────────────────────────────────────────────────────────────


class TranscribeRequest(BaseModel):
    job_id: str
    language: Optional[str] = "auto"


class TranscribeResponse(BaseModel):
    job_id: str
    status: str
    language: str
    word_count: int
    duration: float


# ── Detect clips ─────────────────────────────────────────────────────────────


class DetectClipsRequest(BaseModel):
    job_id: str
    target_clips_range: str = "3 to 8"


class ClipResult(BaseModel):
    index: int
    start_time: float
    end_time: float
    duration: float
    title: str
    reason: str


class DetectClipsResponse(BaseModel):
    job_id: str
    status: str
    clips: list[ClipResult]


# ── Export ───────────────────────────────────────────────────────────────────


class ExportRequest(BaseModel):
    job_id: str


class ExportedClip(BaseModel):
    index: int
    filename: str
    path: str
    captions_filename: str
    captions_path: str
    captions_count: int
    start_time: float
    end_time: float
    duration: float
    title: str


class ExportResponse(BaseModel):
    job_id: str
    status: str
    clips: list[ExportedClip]


# ── Crop ─────────────────────────────────────────────────────────────────────


class CropRequest(BaseModel):
    job_id: str
    aspect_ratio: str = "9:16"


class CroppedClip(BaseModel):
    index: int
    filename: str
    path: str
    aspect_ratio: str
    crop_w: int
    crop_h: int
    crop_x: int
    crop_y: int
    subject_detections: int
    method: str   # "yolo" | "center" | "passthrough" | "yolo_static_fallback"


class CropResponse(BaseModel):
    job_id: str
    status: str
    aspect_ratio: str
    clips: list[CroppedClip]


# ── Async pipeline ────────────────────────────────────────────────────────────


class PipelineStartRequest(BaseModel):
    aspect_ratio: str = "9:16"
    language: Optional[str] = "auto"
    target_clips_range: str = "3 to 8"


class PipelineStartResponse(BaseModel):
    job_id: str
    status: str
    task_id: str
    aspect_ratio: str
    message: str


class ClipDetail(BaseModel):
    """Full clip detail returned by GET /jobs/{job_id} for completed async jobs."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    job_id: str
    index: int
    title: Optional[str] = None
    start_time: Optional[float] = None
    end_time: Optional[float] = None
    duration: Optional[float] = None

    # Trimmed clip
    video_filename: Optional[str] = None
    video_path: Optional[str] = None

    # Word-level captions
    captions_filename: Optional[str] = None
    captions_path: Optional[str] = None
    captions_count: int = 0

    # Cropped clip
    cropped_filename: Optional[str] = None
    cropped_path: Optional[str] = None
    subject_detections: Optional[int] = None
    crop_method: Optional[str] = None
    crop_w: Optional[int] = None
    crop_h: Optional[int] = None


# ── Job status ────────────────────────────────────────────────────────────────


class JobStatusResponse(BaseModel):
    job_id: str
    status: str
    created_at: str
    updated_at: str
    error: Optional[str] = None
    files: dict[str, Any]

    # DB-enriched fields — only populated for async pipeline jobs
    current_step: Optional[str] = None
    progress: Optional[int] = None
    aspect_ratio: Optional[str] = None
    language: Optional[str] = None
    video_duration: Optional[float] = None
    word_count: Optional[int] = None
    clips_count: Optional[int] = None
    task_id: Optional[str] = None
    completed_at: Optional[str] = None

    # Source info
    source_type: Optional[str] = "upload"
    youtube_url: Optional[str] = None
    youtube_title: Optional[str] = None

    clips: list[ClipDetail] = []

class EditorDataResponse(BaseModel):
    """Combined clip and captions data for the editor."""
    clip: ClipDetail
    captions: Optional[dict] = None
    editor_state: Optional[dict[str, Any]] = None


class EditorStatePayload(BaseModel):
    """EditorStateV1 contract — extra fields allowed so the UI can evolve without a migration."""
    model_config = ConfigDict(extra="allow")

    version: int
    clipId: str
    updatedAt: Optional[str] = None
    trim: dict[str, Any]
    metadata: dict[str, Any]
    captions: dict[str, Any]
    overlays: dict[str, Any]
    audio: dict[str, Any]


class EditorAssetResponse(BaseModel):
    id: str
    name: str
    url: str
    storageKey: str
    type: str
    size: int


class EditorExportStartResponse(BaseModel):
    task_id: str
    export_status: str
    message: str


class EditorExportStatusResponse(BaseModel):
    status: str
    progress: int = 0
    message: str = ""
    download_url: Optional[str] = None
    error: Optional[str] = None
    filename: Optional[str] = None
