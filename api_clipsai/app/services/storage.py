"""Cloudflare R2 (S3-compatible) object storage.

ASSET_STORAGE=local  — keep files on disk (development). No R2 uploads.
ASSET_STORAGE=r2     — upload finished artifacts to R2, then delete local copies.
                      FFmpeg/YOLO still use a scratch folder during a job.
"""

from __future__ import annotations

import json
import logging
import mimetypes
from pathlib import Path
from typing import Any, Optional

from app.config import settings

logger = logging.getLogger(__name__)

_SKIP_UPLOAD_NAMES = frozenset({"video.mp4"})
_KEEP_LOCAL_NAMES = frozenset({"job.json"})

_client = None


def backend() -> str:
    value = (settings.asset_storage or "local").strip().lower()
    return value if value in ("local", "r2") else "local"


def uses_r2() -> bool:
    return backend() == "r2"


def _credentials_ok() -> bool:
    return bool(
        settings.r2_access_key_id
        and settings.r2_secret_access_key
        and settings.r2_bucket_name
        and settings.r2_endpoint_url
    )


def enabled() -> bool:
    return uses_r2() and _credentials_ok()


def assert_r2_ready() -> None:
    if uses_r2() and not _credentials_ok():
        raise RuntimeError(
            "ASSET_STORAGE=r2 but R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / "
            "R2_BUCKET_NAME / R2_ENDPOINT_URL are not set."
        )


def key_for(job_id: str, relative: str) -> str:
    return f"{job_id}/{relative.lstrip('/')}"


def _client_s3():
    global _client
    if _client is not None:
        return _client
    assert_r2_ready()
    if not enabled():
        raise RuntimeError("R2 is not configured")
    import boto3
    from botocore.config import Config

    _client = boto3.client(
        "s3",
        endpoint_url=settings.r2_endpoint_url.rstrip("/"),
        aws_access_key_id=settings.r2_access_key_id,
        aws_secret_access_key=settings.r2_secret_access_key,
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )
    return _client


def _content_type(path: Path) -> str:
    guessed, _ = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


def _unlink_if_r2(local_path: Path) -> None:
    if not uses_r2() or not local_path.is_file():
        return
    if local_path.name in _KEEP_LOCAL_NAMES:
        return
    try:
        local_path.unlink()
    except OSError as exc:
        logger.warning("Could not remove local %s: %s", local_path, exc)


def upload_file(local_path: Path, key: str, remove_local: bool = True) -> None:
    if not enabled() or not local_path.is_file():
        return
    _client_s3().upload_file(
        str(local_path),
        settings.r2_bucket_name,
        key,
        ExtraArgs={"ContentType": _content_type(local_path)},
    )
    logger.info("R2 uploaded s3://%s/%s", settings.r2_bucket_name, key)
    if remove_local:
        _unlink_if_r2(local_path)


def upload_job_file(
    job_id: str,
    local_path: Path,
    job_dir: Path,
    remove_local: bool = True,
) -> Optional[str]:
    """Upload a file under the job directory. Returns the object key."""
    if not uses_r2():
        return None
    assert_r2_ready()
    if not local_path.is_file():
        return None
    rel = local_path.resolve().relative_to(job_dir.resolve()).as_posix()
    key = key_for(job_id, rel)
    upload_file(local_path, key, remove_local=remove_local)
    return key


def stream_object(key: str, chunk_size: int = 1024 * 1024):
    """Yield object bytes from R2. Returns (chunk_iter, content_length)."""
    if not enabled():
        raise FileNotFoundError(key)
    obj = _client_s3().get_object(Bucket=settings.r2_bucket_name, Key=key)
    body = obj["Body"]
    length = int(obj.get("ContentLength") or 0)

    def chunks():
        try:
            while True:
                data = body.read(chunk_size)
                if not data:
                    break
                yield data
        finally:
            body.close()

    return chunks(), length


def object_exists(key: str) -> bool:
    if not enabled():
        return False
    try:
        _client_s3().head_object(Bucket=settings.r2_bucket_name, Key=key)
        return True
    except Exception:
        return False


def presigned_get(key: str, expires: Optional[int] = None) -> Optional[str]:
    if not enabled():
        return None
    public = (settings.r2_public_base_url or "").rstrip("/")
    if public:
        return f"{public}/{key}"
    ttl = expires if expires is not None else settings.r2_presign_expires
    return _client_s3().generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.r2_bucket_name, "Key": key},
        ExpiresIn=max(60, ttl),
    )


def download_file(key: str, dest: Path) -> bool:
    if not enabled():
        return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        _client_s3().download_file(settings.r2_bucket_name, key, str(dest))
        return dest.exists() and dest.stat().st_size > 0
    except Exception as exc:
        logger.warning("R2 download failed for %s: %s", key, exc)
        return False


def ensure_local(job_id: str, relative: str, dest: Path) -> Optional[Path]:
    """Return dest if it exists on disk, otherwise pull it from R2."""
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    if download_file(key_for(job_id, relative), dest):
        return dest
    return dest if dest.exists() else None


def read_bytes(job_id: str, relative: str, local_path: Optional[Path] = None) -> Optional[bytes]:
    """Read a job file from disk, or from R2 when ASSET_STORAGE=r2."""
    if local_path is not None and local_path.is_file() and local_path.stat().st_size > 0:
        return local_path.read_bytes()
    if not enabled():
        return None
    try:
        obj = _client_s3().get_object(
            Bucket=settings.r2_bucket_name,
            Key=key_for(job_id, relative),
        )
        return obj["Body"].read()
    except Exception as exc:
        logger.warning("R2 read failed for %s/%s: %s", job_id, relative, exc)
        return None


def read_json(job_id: str, relative: str, local_path: Optional[Path] = None) -> Optional[dict[str, Any]]:
    raw = read_bytes(job_id, relative, local_path)
    if not raw:
        return None
    data = json.loads(raw)
    return data if isinstance(data, dict) else None


def list_keys(prefix: str) -> list[tuple[str, int]]:
    if not enabled():
        return []
    items: list[tuple[str, int]] = []
    paginator = _client_s3().get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=settings.r2_bucket_name, Prefix=prefix):
        for obj in page.get("Contents") or []:
            key = str(obj.get("Key") or "")
            if key:
                items.append((key, int(obj.get("Size") or 0)))
    return items


def cleanup_local_media(job_dir: Path) -> None:
    """Remove uploaded media from disk; keep job.json so the job folder still exists."""
    if not uses_r2() or not job_dir.is_dir():
        return
    for path in job_dir.rglob("*"):
        if path.is_file() and path.name not in _KEEP_LOCAL_NAMES:
            try:
                path.unlink()
            except OSError:
                pass


def sync_job_outputs(job_id: str, job_dir: Path) -> int:
    """Upload finished job artifacts, then drop local copies when ASSET_STORAGE=r2."""
    if not uses_r2():
        return 0
    assert_r2_ready()
    if not job_dir.is_dir():
        return 0
    uploaded = 0
    errors: list[str] = []
    for path in list(job_dir.rglob("*")):
        if not path.is_file() or path.name in _SKIP_UPLOAD_NAMES:
            continue
        try:
            upload_job_file(job_id, path, job_dir, remove_local=False)
            uploaded += 1
        except Exception as exc:
            logger.error("R2 upload failed for %s: %s", path, exc)
            errors.append(f"{path.name}: {exc}")
    if errors:
        raise RuntimeError(
            f"R2 upload failed for job {job_id} ({len(errors)} files). "
            f"Local copies were kept. First error: {errors[0]}"
        )
    cleanup_local_media(job_dir)
    logger.info("R2 synced %s files for job %s (local media removed)", uploaded, job_id)
    return uploaded
