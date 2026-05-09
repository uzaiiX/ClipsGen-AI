"""
Download endpoints for clip outputs.

All files are served directly from the job's upload directory on disk.
No authentication is added here — add middleware at the gateway layer if needed.

Available routes:
    GET /downloads/{job_id}                        — list all downloadable files
    GET /downloads/{job_id}/clips/{filename}       — original trimmed clip (.mp4)
    GET /downloads/{job_id}/captions/{filename}    — word-level captions (.json)
    GET /downloads/{job_id}/cropped/{filename}     — YOLO-cropped clip (.mp4)
"""

from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.utils.job import job_manager

router = APIRouter(prefix="/downloads", tags=["downloads"])

# ── Helpers ───────────────────────────────────────────────────────────────────

_VIDEO_MIME = "video/mp4"
_JSON_MIME = "application/json"


def _require_job_dir(job_id: str) -> Path:
    job = job_manager.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return job_manager.job_dir(job_id)


def _safe_file(directory: Path, filename: str, label: str) -> Path:
    """Resolve the path and make sure it stays inside *directory* (no path traversal)."""
    path = (directory / filename).resolve()
    if not path.is_relative_to(directory.resolve()):
        raise HTTPException(status_code=400, detail="Invalid filename.")
    if not path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"{label} '{filename}' not found for this job.",
        )
    return path


# ── List all downloads for a job ─────────────────────────────────────────────


@router.get("/{job_id}", summary="List all downloadable files for a job")
def list_downloads(job_id: str) -> dict[str, Any]:
    """
    Returns three categorised lists of downloadable files:

    - **clips** — original trimmed clips (`.mp4`)
    - **captions** — word-level caption files (`.json`)
    - **cropped** — YOLO-cropped clips (`.mp4`)

    Use the `filename` values to build the download URLs below.
    """
    _require_job_dir(job_id)

    output_dir = job_manager.output_dir(job_id)
    cropped_dir = job_manager.cropped_dir(job_id)

    clips: list[dict] = []
    captions: list[dict] = []
    cropped: list[dict] = []

    if output_dir.exists():
        for f in sorted(output_dir.iterdir()):
            if f.suffix == ".mp4" and f.is_file():
                clips.append({
                    "filename": f.name,
                    "size_bytes": f.stat().st_size,
                    "download_url": f"/downloads/{job_id}/clips/{f.name}",
                })
            elif f.suffix == ".json" and f.is_file():
                captions.append({
                    "filename": f.name,
                    "size_bytes": f.stat().st_size,
                    "download_url": f"/downloads/{job_id}/captions/{f.name}",
                })

    if cropped_dir.exists():
        for f in sorted(cropped_dir.iterdir()):
            if f.suffix == ".mp4" and f.is_file():
                cropped.append({
                    "filename": f.name,
                    "size_bytes": f.stat().st_size,
                    "download_url": f"/downloads/{job_id}/cropped/{f.name}",
                })

    return {
        "job_id": job_id,
        "clips": clips,
        "captions": captions,
        "cropped": cropped,
    }


# ── Download original trimmed clip ────────────────────────────────────────────


@router.get(
    "/{job_id}/clips/{filename}",
    summary="Download an original trimmed clip",
    response_class=FileResponse,
)
def download_clip(job_id: str, filename: str) -> FileResponse:
    """
    Download a trimmed (but not cropped) clip `.mp4` file.

    These are produced by `POST /process/export`.
    """
    _require_job_dir(job_id)
    output_dir = job_manager.output_dir(job_id)
    path = _safe_file(output_dir, filename, "Clip")
    return FileResponse(path=path, media_type=_VIDEO_MIME, filename=filename)


# ── Download captions JSON ────────────────────────────────────────────────────


@router.get(
    "/{job_id}/captions/{filename}",
    summary="Download word-level captions JSON",
    response_class=FileResponse,
)
def download_captions(job_id: str, filename: str) -> FileResponse:
    """
    Download a captions `.json` file containing word-level timestamps
    for a specific clip.

    These are produced alongside each clip by `POST /process/export`.

    Schema:
    ```json
    {
      "clip_title": "...",
      "clip_start": 0.0,
      "clip_end": 60.0,
      "clip_duration": 60.0,
      "word_count": 120,
      "words": [{ "word": "Hello", "start": 0.1, "end": 0.4, "score": 0.99 }]
    }
    ```
    """
    _require_job_dir(job_id)
    output_dir = job_manager.output_dir(job_id)
    path = _safe_file(output_dir, filename, "Captions file")
    return FileResponse(path=path, media_type=_JSON_MIME, filename=filename)


# ── Download YOLO-cropped clip ────────────────────────────────────────────────


@router.get(
    "/{job_id}/cropped/{filename}",
    summary="Download a YOLO-cropped clip",
    response_class=FileResponse,
)
def download_cropped(job_id: str, filename: str) -> FileResponse:
    """
    Download a smart-cropped clip `.mp4` file.

    These are produced by `POST /process/crop` (or the async pipeline).
    Filename format: `<title>_<ratio>.mp4`  e.g. `my_clip_9x16.mp4`.
    """
    _require_job_dir(job_id)
    cropped_dir = job_manager.cropped_dir(job_id)
    path = _safe_file(cropped_dir, filename, "Cropped clip")
    return FileResponse(path=path, media_type=_VIDEO_MIME, filename=filename)


# ── Download thumbnail ────────────────────────────────────────────────────────


@router.get(
    "/{job_id}/thumbnail",
    summary="Download job thumbnail image",
    response_class=FileResponse,
)
def download_thumbnail(job_id: str) -> FileResponse:
    """Return the JPEG thumbnail extracted from the original video before deletion."""
    job_dir = _require_job_dir(job_id)
    thumb = (job_dir / "thumbnail.jpg").resolve()
    if not thumb.is_relative_to(job_dir.resolve()) or not thumb.exists():
        raise HTTPException(status_code=404, detail="Thumbnail not found for this job.")
    return FileResponse(path=thumb, media_type="image/jpeg", filename="thumbnail.jpg")
