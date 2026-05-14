# YouTube Link Support — Speed-First Architecture (Final)

## Goal

Add YouTube URL processing to ClipsAI that is **faster than downloading the full video** by:
- Using YouTube captions (when available) to skip full audio transcription.
- Downloading only the identified clip segments — never the full video.
- Fetching YouTube thumbnails directly.
- Enforcing a 2-hour maximum duration limit.
- Excluding YouTube Shorts support.

---

## Two Pipelines Based on Caption Availability

### Pipeline A — YouTube Auto-Captions Available ⚡ (Fastest)

1. **yt-dlp extract_info** (no download) → Metadata + caption check + thumbnail URL.
2. **Duration Check**: If > 7200s, reject.
3. **yt-dlp download auto-captions VTT only** → Parse VTT to `transcript.json` (segment-level).
4. **LLM detect_clips** (reuse existing) → `clips.json` (start/end times).
5. **For each clip in parallel**:
    - **yt-dlp download ONLY that time range** → `output/{clip_title}.mp4`.
    - **AssemblyAI transcribe that clip only** → `output/{clip_title}_captions.json` (word-level).
6. **YOLO smart crop** (reuse existing).
7. **Download YouTube Thumbnail** (maxresdefault.jpg) → `thumbnail.jpg`.
8. **DB persist + Email** (reuse).

---

### Pipeline B — No YouTube Captions ⚡

1. **yt-dlp extract_info** (no download) → Metadata + duration check.
2. **yt-dlp download audio only** (MP3, ~5–20MB) → `audio.mp3`.
3. **AssemblyAI transcribe audio.mp3** → `transcript.json` (full word-level).
4. **LLM detect_clips** (reuse existing) → `clips.json`.
5. **Delete audio.mp3**.
6. **For each clip in parallel**:
    - **yt-dlp download ONLY that time range** → `output/{clip_title}.mp4`.
    - **Extract captions from transcript.json** → `output/{clip_title}_captions.json` (existing logic).
7. **YOLO smart crop** (reuse existing).
8. **Download YouTube Thumbnail** (maxresdefault.jpg) → `thumbnail.jpg`.
9. **DB persist + Email** (reuse).

---

## Technical Details

### Backend Changes

#### Models & DB
- Add `source_type` ("upload" | "youtube"), `youtube_url`, and `youtube_title` to `Job` model.
- New Alembic migration.

#### Services
- `app/services/youtube.py`: yt-dlp wrapper for metadata, VTT download, partial download, and thumbnail fetch.
- `app/services/transcribe.py`: Add `transcribe_file` and `transcribe_clip` for flexible transcription.
- `app/services/youtube_export.py`: Parallel downloader for clip segments.

#### Routers
- `app/routers/youtube.py`: `POST /youtube/submit` to kick off the background job.

#### Tasks
- `app/tasks/pipeline.py`: New `process_youtube_pipeline` Celery task implementing the logic above.

### Frontend Changes
- Tab switcher in `MyClipsPage` (Upload vs. YouTube).
- YouTube-specific input flow.
- `AspectRatioUploadModal` update to handle YouTube previews.
- `JobCard` update to show YouTube badge.

---

## Verification Plan
1. **Manual Test (Pipeline A)**: Test with a standard YouTube video (with captions). Verify only segments are downloaded.
2. **Manual Test (Pipeline B)**: Test with a video without captions. Verify audio-only download.
3. **Duration Gate**: Test with a >2h video to ensure rejection.
4. **Thumbnail**: Verify `thumbnail.jpg` is fetched from YouTube URL.
5. **Shorts**: Ensure Shorts URLs are not processed if possible, or handled as requested.
