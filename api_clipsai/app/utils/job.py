import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from app.config import settings


class JobManager:
    def __init__(self) -> None:
        self.base_dir = Path(settings.upload_dir)

    def create_job(self) -> str:
        job_id = str(uuid.uuid4())
        job_dir = self.base_dir / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        (job_dir / "output").mkdir(exist_ok=True)

        job_data: dict[str, Any] = {
            "job_id": job_id,
            "status": "created",
            "created_at": _now(),
            "updated_at": _now(),
            "error": None,
        }
        self._write_job(job_id, job_data)
        return job_id

    def get_job(self, job_id: str) -> Optional[dict[str, Any]]:
        job_file = self.base_dir / job_id / "job.json"
        if not job_file.exists():
            return None
        with open(job_file, encoding="utf-8") as f:
            return json.load(f)

    def update_status(
        self, job_id: str, status: str, extra: Optional[dict[str, Any]] = None
    ) -> None:
        job_data = self.get_job(job_id)
        if job_data is None:
            raise ValueError(f"Job {job_id} not found")
        job_data["status"] = status
        job_data["updated_at"] = _now()
        if extra:
            job_data.update(extra)
        self._write_job(job_id, job_data)

    def set_error(self, job_id: str, error: str) -> None:
        self.update_status(job_id, "failed", {"error": error})

    def job_dir(self, job_id: str) -> Path:
        return self.base_dir / job_id

    def video_path(self, job_id: str) -> Path:
        return self.job_dir(job_id) / "video.mp4"

    def transcript_path(self, job_id: str) -> Path:
        return self.job_dir(job_id) / "transcript.json"

    def clips_path(self, job_id: str) -> Path:
        return self.job_dir(job_id) / "clips.json"

    def output_dir(self, job_id: str) -> Path:
        return self.job_dir(job_id) / "output"

    def cropped_dir(self, job_id: str) -> Path:
        return self.job_dir(job_id) / "output" / "cropped"

    def editor_assets_dir(self, job_id: str) -> Path:
        path = self.job_dir(job_id) / "editor-assets"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def rendered_dir(self, job_id: str) -> Path:
        path = self.output_dir(job_id) / "rendered"
        path.mkdir(parents=True, exist_ok=True)
        return path

    def _write_job(self, job_id: str, data: dict[str, Any]) -> None:
        job_file = self.base_dir / job_id / "job.json"
        with open(job_file, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


job_manager = JobManager()
