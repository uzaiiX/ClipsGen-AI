import json
import re
from pathlib import Path
from typing import Any, NoReturn, Optional

import yt_dlp
from yt_dlp.utils import download_range_func
import httpx

from app.config import settings
from app.utils.job import job_manager

# Matches CSI sequences and ESC-stripped leftovers like [0;31m that leak into the UI.
_ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]|\[[0-9;]*m")
_ISO_DURATION_RE = re.compile(
    r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$"
)
_VIDEO_ID_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/|live/)|youtu\.be/)"
    r"([A-Za-z0-9_-]{11})"
)


class YouTubeAccessError(Exception):
    """User-facing YouTube fetch/download failure."""


def _cookies_file_path() -> Optional[Path]:
    raw = (settings.youtube_cookies_file or "").strip()
    if not raw:
        return None
    path = Path(raw).expanduser()
    if not path.is_absolute():
        path = Path.cwd() / path
    return path


def _cookies_from_browser() -> Optional[tuple]:
    raw = (settings.youtube_cookies_from_browser or "").strip()
    if not raw:
        return None
    if ":" in raw:
        browser, profile = raw.split(":", 1)
        return (browser.strip().lower(), profile.strip())
    return (raw.strip().lower(),)


def _base_ydl_opts() -> dict[str, Any]:
    """
    Shared yt-dlp options: no color in logs, android/tv clients (less bot-prone),
    and cookies when configured.
    """
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "no_color": True,
        "noplaylist": True,
        "extractor_args": {
            "youtube": {
                "player_client": ["android", "tv", "web"],
            }
        },
    }

    cookies_path = _cookies_file_path()
    if cookies_path is not None:
        if not cookies_path.is_file():
            raise YouTubeAccessError(
                f"YouTube cookies file not found: {cookies_path}. "
                "Export a Netscape cookies.txt from a signed-in YouTube session "
                "and set YOUTUBE_COOKIES_FILE, then restart the API and worker."
            )
        opts["cookiefile"] = str(cookies_path)
    else:
        browser = _cookies_from_browser()
        if browser is not None:
            opts["cookiesfrombrowser"] = browser

    return opts


def _ydl(extra: Optional[dict[str, Any]] = None) -> yt_dlp.YoutubeDL:
    opts = _base_ydl_opts()
    if extra:
        opts.update(extra)
    return yt_dlp.YoutubeDL(opts)


def _strip_ydl_noise(text: str) -> str:
    cleaned = _ANSI_RE.sub("", text)
    cleaned = re.sub(r"^\s*ERROR:\s*", "", cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned).strip()


def friendly_youtube_error(exc: Exception) -> str:
    """Turn a yt-dlp exception into a short UI-safe message."""
    if isinstance(exc, YouTubeAccessError):
        return str(exc)
    if isinstance(exc, ValueError):
        return str(exc)

    raw = _strip_ydl_noise(str(exc))
    lower = raw.lower()

    if (
        "sign in to confirm" in lower
        or "not a bot" in lower
        or "use --cookies" in lower
    ):
        return (
            "YouTube blocked this video. Try another public link, "
            "or upload the file instead."
        )

    if "private video" in lower:
        return "This YouTube video is private."
    if "video unavailable" in lower:
        return "This YouTube video is unavailable."
    if "age-restricted" in lower or "confirm your age" in lower:
        return "This video is age-restricted. Upload the file instead."

    return raw[:400] if raw else "Could not read this YouTube video."


def _raise_youtube_error(exc: Exception) -> NoReturn:
    raise YouTubeAccessError(friendly_youtube_error(exc)) from exc


def extract_video_id(url: str) -> Optional[str]:
    match = _VIDEO_ID_RE.search(url or "")
    return match.group(1) if match else None


def _parse_iso8601_duration(value: str) -> int:
    match = _ISO_DURATION_RE.match((value or "").strip())
    if not match:
        return 0
    days, hours, minutes, seconds = match.groups()
    return (
        int(days or 0) * 86400
        + int(hours or 0) * 3600
        + int(minutes or 0) * 60
        + int(float(seconds or 0))
    )


def _video_info_from_data_api(video_id: str) -> dict[str, Any]:
    api_key = (settings.youtube_api_key or "").strip()
    if not api_key:
        raise YouTubeAccessError("YouTube API key is not configured.")

    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.get(
                "https://www.googleapis.com/youtube/v3/videos",
                params={
                    "part": "snippet,contentDetails,status",
                    "id": video_id,
                    "key": api_key,
                },
            )
    except Exception as e:
        raise YouTubeAccessError("Could not reach YouTube. Try again.") from e

    if resp.status_code == 403:
        raise YouTubeAccessError("YouTube API quota exceeded. Try again later.")
    if resp.status_code == 400:
        raise YouTubeAccessError("Invalid YouTube URL.")
    if resp.status_code != 200:
        raise YouTubeAccessError("Could not read this YouTube video.")

    items = (resp.json() or {}).get("items") or []
    if not items:
        raise YouTubeAccessError("This YouTube video is unavailable or private.")

    item = items[0]
    status = item.get("status") or {}
    if status.get("privacyStatus") == "private":
        raise YouTubeAccessError("This YouTube video is private.")
    if status.get("uploadStatus") and status.get("uploadStatus") != "processed":
        raise YouTubeAccessError("This YouTube video is not ready yet.")

    snippet = item.get("snippet") or {}
    details = item.get("contentDetails") or {}
    duration = _parse_iso8601_duration(details.get("duration", ""))
    if duration > 7200:
        raise ValueError("Video is too long. Maximum duration is 2 hours.")

    has_captions = str(details.get("caption", "")).lower() == "true"
    return {
        "id": video_id,
        "title": snippet.get("title"),
        "duration": duration,
        "uploader": snippet.get("channelTitle"),
        "has_auto_captions": has_captions,
        "has_manual_captions": has_captions,
        "caption_lang": "en",
        "thumbnail_url": f"https://img.youtube.com/vi/{video_id}/maxresdefault.jpg",
    }


def _video_info_from_ytdlp(url: str) -> dict[str, Any]:
    try:
        with _ydl({
            "skip_download": True,
            "writesubtitles": True,
            "writeautomaticsub": True,
        }) as ydl:
            info = ydl.extract_info(url, download=False)
    except YouTubeAccessError:
        raise
    except Exception as e:
        _raise_youtube_error(e)

    if not info:
        raise YouTubeAccessError("Could not read this YouTube video.")

    duration = info.get("duration", 0) or 0
    if duration > 7200:
        raise ValueError("Video is too long. Maximum duration is 2 hours.")

    auto_subs = info.get("automatic_captions") or {}
    manual_subs = info.get("subtitles") or {}
    lang = "en"
    if lang not in auto_subs and lang not in manual_subs:
        available_langs = list(manual_subs.keys()) + list(auto_subs.keys())
        if available_langs:
            lang = available_langs[0]

    video_id = info.get("id")
    return {
        "id": video_id,
        "title": info.get("title"),
        "duration": duration,
        "uploader": info.get("uploader"),
        "has_auto_captions": bool(auto_subs),
        "has_manual_captions": bool(manual_subs),
        "caption_lang": lang,
        "thumbnail_url": f"https://img.youtube.com/vi/{video_id}/maxresdefault.jpg",
    }


def get_video_info(url: str) -> dict[str, Any]:
    """
    Public video metadata. Prefers the official YouTube Data API (works for every
    user, no login). Falls back to yt-dlp if the API key is missing or the API fails.
    """
    video_id = extract_video_id(url)
    if not video_id:
        raise YouTubeAccessError("Invalid YouTube URL.")

    api_key = (settings.youtube_api_key or "").strip()
    if api_key:
        try:
            return _video_info_from_data_api(video_id)
        except ValueError:
            raise
        except YouTubeAccessError as e:
            msg = str(e).lower()
            if any(token in msg for token in ("private", "unavailable", "invalid", "not ready")):
                raise
        except Exception:
            pass

    return _video_info_from_ytdlp(url)

def download_captions(url: str, job_id: str, lang: str = "en") -> Path:
    """
    Download YouTube captions as VTT.
    """
    job_dir = job_manager.job_dir(job_id)
    try:
        with _ydl({
            "skip_download": True,
            "writeautomaticsub": True,
            "writesubtitles": True,
            "subtitleslangs": [lang],
            "outtmpl": str(job_dir / "captions"),
            "subtitlesformat": "vtt",
        }) as ydl:
            ydl.download([url])
    except YouTubeAccessError:
        raise
    except Exception as e:
        _raise_youtube_error(e)
        
    # Find the downloaded file (yt-dlp appends .lang.vtt)
    vtt_path = job_dir / f"captions.{lang}.vtt"
    if not vtt_path.exists():
        # Sometimes it might just be .vtt if manual? 
        # Actually yt-dlp is quite consistent with .lang.vtt
        for f in job_dir.glob("captions.*.vtt"):
            return f
            
    return vtt_path

def parse_vtt_to_transcript(vtt_path: Path, duration: float) -> dict[str, Any]:
    """
    Simplified VTT parser for YouTube's auto-generated subtitles.
    YouTube VTT is messy (duplicated lines for progressive display).
    This function flattens it into our segment-level transcript schema.
    """
    import webvtt
    
    segments = []
    full_text_parts = []
    
    try:
        for caption in webvtt.read(str(vtt_path)):
            text = caption.text.strip()
            # Basic deduplication for progressive lines
            lines = text.split('\n')
            unique_lines = []
            for line in lines:
                line = line.strip()
                if not unique_lines or line != unique_lines[-1]:
                    unique_lines.append(line)
            
            clean_text = " ".join(unique_lines).strip()
            if not clean_text:
                continue
                
            segments.append({
                "start": caption.start_in_seconds,
                "end": caption.end_in_seconds,
                "text": clean_text
            })
            full_text_parts.append(clean_text)
    except Exception as e:
        print(f"Error parsing VTT: {e}")
        # Return empty structure if parsing fails
        return {
            "language": "en",
            "text": "",
            "duration": duration,
            "word_count": 0,
            "words": [],
            "segments": []
        }

    # Further deduplicate segments if they have high overlap and identical text
    deduped_segments = []
    for seg in segments:
        if not deduped_segments:
            deduped_segments.append(seg)
            continue
            
        last = deduped_segments[-1]
        # If text is same and they overlap or are very close
        if seg['text'] == last['text'] and seg['start'] < last['end'] + 1.0:
            last['end'] = max(last['end'], seg['end'])
        else:
            deduped_segments.append(seg)

    full_text = " ".join(s['text'] for s in deduped_segments)
    
    return {
        "language": "en",
        "text": full_text,
        "duration": duration,
        "word_count": len(full_text.split()),
        "words": [], # Pipeline A doesn't have word-level until clip transcription
        "segments": deduped_segments
    }

def download_audio(url: str, job_id: str) -> Path:
    """
    Download audio only as MP3.
    """
    job_dir = job_manager.job_dir(job_id)
    output_path = job_dir / "audio"
    try:
        with _ydl({
            "format": "bestaudio/best",
            "postprocessors": [{
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": "192",
            }],
            "outtmpl": str(output_path),
        }) as ydl:
            ydl.download([url])
    except YouTubeAccessError:
        raise
    except Exception as e:
        _raise_youtube_error(e)
        
    return job_dir / "audio.mp3"

def _finalize_downloaded_media(dest: Path) -> Path:
    """
    yt-dlp sometimes writes the merged file with no extension (or .mkv/.webm).
    Rename whatever it produced to dest (.mp4).
    """
    dest = dest.with_suffix(".mp4")
    if dest.is_file() and dest.stat().st_size > 0:
        return dest

    stem = dest.with_suffix("")
    video_exts = {".mp4", ".mkv", ".webm", ".mov", ".m4a", ".mp3"}
    candidates: list[Path] = []
    if stem.is_file():
        candidates.append(stem)
    parent = dest.parent
    if parent.is_dir():
        for f in parent.iterdir():
            if not f.is_file() or f == dest:
                continue
            if f.name == stem.name or (
                f.stem == stem.name and f.suffix.lower() in video_exts
            ):
                candidates.append(f)

    chosen = next((f for f in candidates if f.stat().st_size > 0), None)
    if chosen is None:
        raise YouTubeAccessError(
            f"Clip download produced no video file ({dest.name})."
        )
    if chosen != dest:
        chosen.replace(dest)
    return dest


def download_clip_segment(url: str, start_sec: float, end_sec: float, output_path: Path) -> Path:
    """
    Download a specific time range of a YouTube video as MP4.
    """
    dest = output_path.with_suffix(".mp4")
    try:
        with _ydl({
            "format": "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best",
            "download_ranges": download_range_func(None, [(start_sec, end_sec)]),
            "force_keyframes_at_cuts": True,
            "outtmpl": str(dest.with_suffix("")) + ".%(ext)s",
            "merge_output_format": "mp4",
        }) as ydl:
            ydl.download([url])
    except YouTubeAccessError:
        raise
    except Exception as e:
        _raise_youtube_error(e)

    return _finalize_downloaded_media(dest)

def download_thumbnail(video_id: str, output_path: Path) -> bool:
    """
    Fetch thumbnail from YouTube.
    """
    qualities = [
        f"https://img.youtube.com/vi/{video_id}/maxresdefault.jpg",
        f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg",
        f"https://img.youtube.com/vi/{video_id}/mqdefault.jpg",
        f"https://img.youtube.com/vi/{video_id}/default.jpg",
    ]
    
    with httpx.Client() as client:
        for url in qualities:
            try:
                resp = client.get(url)
                if resp.status_code == 200:
                    with open(output_path, "wb") as f:
                        f.write(resp.content)
                    return True
            except Exception:
                continue
    return False
