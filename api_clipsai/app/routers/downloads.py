"""
Download endpoints for clip outputs.

ASSET_STORAGE=local serves files from the job upload directory.
ASSET_STORAGE=r2 redirects to a presigned R2 URL when the object exists.
No authentication is added here — add middleware at the gateway layer if needed.

Available routes:
    GET /downloads/{job_id}                        — list all downloadable files
    GET /downloads/{job_id}/clips/{filename}       — original trimmed clip (.mp4)
    GET /downloads/{job_id}/captions/{filename}    — word-level captions (.json)
    GET /downloads/{job_id}/cropped/{filename}     — YOLO-cropped clip (.mp4)
"""

from pathlib import Path
from typing import Any, Optional, Union
from urllib.parse import quote

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse

from app.services import storage as r2
from app.utils.job import job_manager

router = APIRouter(prefix="/downloads", tags=["downloads"])

# ── Helpers ───────────────────────────────────────────────────────────────────

_VIDEO_MIME = "video/mp4"
_JSON_MIME = "application/json"
_MIME_BY_EXT = {
    ".mp4": "video/mp4",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
}


def _require_job_dir(job_id: str) -> Path:
    job = job_manager.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return job_manager.job_dir(job_id)


def _attachment_disposition(filename: str) -> str:
    safe = filename.replace('"', "").replace("\r", "").replace("\n", "")
    return f"attachment; filename=\"{safe}\"; filename*=UTF-8''{quote(safe)}"


def _local_file(directory: Path, filename: str) -> Optional[Path]:
    path = (directory / filename).resolve()
    if path.is_relative_to(directory.resolve()) and path.is_file() and path.stat().st_size > 0:
        return path
    return None


def _serve_job_file(
    job_id: str,
    relative: str,
    filename: str,
    media_type: str,
    label: str,
    directory: Path,
) -> Union[RedirectResponse, FileResponse]:
    """Playback: local file if present, otherwise a short-lived R2 URL."""
    path = _local_file(directory, filename)
    if path is not None:
        return FileResponse(path=path, media_type=media_type, filename=filename)
    key = r2.key_for(job_id, relative)
    if r2.enabled() and r2.object_exists(key):
        url = r2.presigned_get(key)
        if url:
            return RedirectResponse(url, status_code=302)
    raise HTTPException(status_code=404, detail=f"{label} '{filename}' not found for this job.")


def _serve_attachment(
    job_id: str,
    relative: str,
    filename: str,
    media_type: str,
    label: str,
    directory: Path,
) -> Union[FileResponse, StreamingResponse]:
    """Force a file download (no new-tab playback). Prefer local, else stream from R2."""
    path = _local_file(directory, filename)
    if path is not None:
        return FileResponse(
            path=path,
            media_type=media_type,
            filename=filename,
            content_disposition_type="attachment",
        )
    key = r2.key_for(job_id, relative)
    if r2.enabled() and r2.object_exists(key):
        chunks, size = r2.stream_object(key)
        headers = {"Content-Disposition": _attachment_disposition(filename)}
        if size:
            headers["Content-Length"] = str(size)
        return StreamingResponse(chunks, media_type=media_type, headers=headers)
    raise HTTPException(status_code=404, detail=f"{label} '{filename}' not found for this job.")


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

    clips: list[dict] = []
    captions: list[dict] = []
    cropped: list[dict] = []

    if r2.enabled():
        prefix = f"{job_id}/output/"
        for key, size in r2.list_keys(prefix):
            rel = key[len(f"{job_id}/") :] if key.startswith(f"{job_id}/") else key
            name = Path(key).name
            if rel.startswith("output/cropped/") and name.endswith(".mp4"):
                cropped.append({
                    "filename": name,
                    "size_bytes": size,
                    "download_url": f"/downloads/{job_id}/cropped/{name}",
                })
            elif rel.startswith("output/rendered/"):
                continue
            elif rel.startswith("output/") and "/" not in rel[len("output/"):] and name.endswith(".mp4"):
                clips.append({
                    "filename": name,
                    "size_bytes": size,
                    "download_url": f"/downloads/{job_id}/clips/{name}",
                })
            elif rel.startswith("output/") and "/" not in rel[len("output/"):] and name.endswith(".json"):
                captions.append({
                    "filename": name,
                    "size_bytes": size,
                    "download_url": f"/downloads/{job_id}/captions/{name}",
                })
    else:
        output_dir = job_manager.output_dir(job_id)
        cropped_dir = job_manager.cropped_dir(job_id)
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
)
def download_clip(job_id: str, filename: str):
    """
    Download a trimmed (but not cropped) clip `.mp4` file.

    These are produced by `POST /process/export`.
    """
    _require_job_dir(job_id)
    output_dir = job_manager.output_dir(job_id)
    return _serve_job_file(
        job_id, f"output/{filename}", filename, _VIDEO_MIME, "Clip", output_dir
    )


# ── Download captions JSON ────────────────────────────────────────────────────


@router.get(
    "/{job_id}/captions/{filename}",
    summary="Download word-level captions JSON",
)
def download_captions(job_id: str, filename: str):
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
    return _serve_job_file(
        job_id, f"output/{filename}", filename, _JSON_MIME, "Captions file", output_dir
    )


# ── Download YOLO-cropped clip ────────────────────────────────────────────────


@router.get(
    "/{job_id}/cropped/{filename}",
    summary="Download a YOLO-cropped clip",
)
def download_cropped(job_id: str, filename: str):
    """
    Download a smart-cropped clip `.mp4` file.

    These are produced by `POST /process/crop` (or the async pipeline).
    Filename format: `<title>_<ratio>.mp4`  e.g. `my_clip_9x16.mp4`.
    """
    _require_job_dir(job_id)
    cropped_dir = job_manager.cropped_dir(job_id)
    return _serve_job_file(
        job_id,
        f"output/cropped/{filename}",
        filename,
        _VIDEO_MIME,
        "Cropped clip",
        cropped_dir,
    )


# ── Download rendered editor export ───────────────────────────────────────────


@router.get(
    "/{job_id}/rendered/{filename}",
    summary="Download an editor-rendered clip",
)
def download_rendered(job_id: str, filename: str):
    """Download the MP4 produced by POST /jobs/clips/{id}/export."""
    _require_job_dir(job_id)
    rendered_dir = job_manager.output_dir(job_id) / "rendered"
    return _serve_attachment(
        job_id,
        f"output/rendered/{filename}",
        filename,
        _VIDEO_MIME,
        "Rendered clip",
        rendered_dir,
    )


# ── Download editor overlay / music assets ────────────────────────────────────


@router.get(
    "/{job_id}/editor-assets/{filename}",
    summary="Serve an editor-uploaded overlay or music file",
)
def download_editor_asset(job_id: str, filename: str):
    _require_job_dir(job_id)
    assets_dir = job_manager.job_dir(job_id) / "editor-assets"
    mime = _MIME_BY_EXT.get(Path(filename).suffix.lower(), "application/octet-stream")
    return _serve_job_file(
        job_id,
        f"editor-assets/{filename}",
        filename,
        mime,
        "Editor asset",
        assets_dir,
    )


# ── Download thumbnail ────────────────────────────────────────────────────────


@router.get(
    "/{job_id}/thumbnail",
    summary="Download job thumbnail image",
)
def download_thumbnail(job_id: str):
    """Return the JPEG thumbnail extracted from the original video before deletion."""
    job_dir = _require_job_dir(job_id)
    key = r2.key_for(job_id, "thumbnail.jpg")
    if r2.enabled() and r2.object_exists(key):
        url = r2.presigned_get(key)
        if url:
            return RedirectResponse(url, status_code=302)
    thumb = (job_dir / "thumbnail.jpg").resolve()
    if not thumb.is_relative_to(job_dir.resolve()) or not thumb.exists():
        raise HTTPException(status_code=404, detail="Thumbnail not found for this job.")
    return FileResponse(path=thumb, media_type="image/jpeg", filename="thumbnail.jpg")
