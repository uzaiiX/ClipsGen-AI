"""Extract a JPEG thumbnail from a video at the 1-second mark using FFmpeg."""
import logging
import subprocess
from pathlib import Path

logger = logging.getLogger(__name__)


def extract_thumbnail(video_path: Path, output_path: Path, timestamp: str = "00:00:01") -> bool:
    """
    Extract a single frame from *video_path* and save it as a JPEG to *output_path*.

    Returns True on success, False if FFmpeg fails (non-fatal — pipeline continues).
    """
    cmd = [
        "ffmpeg",
        "-i", str(video_path),
        "-ss", timestamp,
        "-vframes", "1",
        "-vf", "scale=640:-2",   # scale to 640px wide, height auto (must be even)
        "-q:v", "3",             # JPEG quality 2–5 is good
        str(output_path),
        "-y",                    # overwrite if exists
    ]
    try:
        result = subprocess.run(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=30,
        )
        if result.returncode != 0:
            logger.warning("FFmpeg thumbnail failed: %s", result.stderr.decode(errors="replace"))
            return False
        return True
    except Exception as exc:
        logger.warning("Thumbnail extraction error: %s", exc)
        return False
