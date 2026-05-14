import json
import re
from pathlib import Path
from typing import Any, Optional

import yt_dlp
from yt_dlp.utils import download_range_func
import httpx

from app.config import settings
from app.utils.job import job_manager

def get_video_info(url: str) -> dict[str, Any]:
    """
    Extract metadata from YouTube URL without downloading the video.
    """
    ydl_opts = {
        'skip_download': True,
        'writesubtitles': True,
        'writeautomaticsub': True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)
        
    duration = info.get('duration', 0)
    if duration > 7200:
        raise ValueError("Video is too long. Maximum duration is 2 hours.")
        
    # Check for subtitles
    auto_subs = info.get('automatic_captions', {})
    manual_subs = info.get('subtitles', {})
    
    has_captions = bool(auto_subs or manual_subs)
    
    # Preferred language: 'en'
    lang = 'en'
    if lang not in auto_subs and lang not in manual_subs:
        # Fallback to first available if 'en' not found
        available_langs = list(manual_subs.keys()) + list(auto_subs.keys())
        if available_langs:
            lang = available_langs[0]

    video_id = info.get('id')
    thumbnail_url = f"https://img.youtube.com/vi/{video_id}/maxresdefault.jpg"

    return {
        "id": video_id,
        "title": info.get('title'),
        "duration": duration,
        "uploader": info.get('uploader'),
        "has_auto_captions": bool(auto_subs),
        "has_manual_captions": bool(manual_subs),
        "caption_lang": lang,
        "thumbnail_url": thumbnail_url,
    }

def download_captions(url: str, job_id: str, lang: str = "en") -> Path:
    """
    Download YouTube captions as VTT.
    """
    job_dir = job_manager.job_dir(job_id)
    ydl_opts = {
        'skip_download': True,
        'writeautomaticsub': True,
        'writesubtitles': True,
        'subtitleslangs': [lang],
        'outtmpl': str(job_dir / "captions"),
        'subtitlesformat': 'vtt',
        'quiet': True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        ydl.download([url])
        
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
    ydl_opts = {
        'format': 'bestaudio/best',
        'postprocessors': [{
            'key': 'FFmpegExtractAudio',
            'preferredcodec': 'mp3',
            'preferredquality': '192',
        }],
        'outtmpl': str(output_path),
        'quiet': True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        ydl.download([url])
        
    return job_dir / "audio.mp3"

def download_clip_segment(url: str, start_sec: float, end_sec: float, output_path: Path) -> None:
    """
    Download a specific time range of a YouTube video.
    """
    ydl_opts = {
        'format': 'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080][ext=mp4]/best',
        'download_ranges': download_range_func(None, [(start_sec, end_sec)]),
        'force_keyframes_at_cuts': True,
        'outtmpl': str(output_path.with_suffix('')), # yt-dlp adds extension
        'merge_output_format': 'mp4',
        'quiet': True,
        'noplaylist': True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        ydl.download([url])
        
    # Ensure it's named exactly as expected if yt-dlp added extra extension info
    actual_path = output_path.with_suffix('.mp4')
    if not actual_path.exists():
        # Search for any mp4 created in that dir with similar name
        for f in output_path.parent.glob(f"{output_path.stem}*.mp4"):
            f.rename(actual_path)
            break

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
