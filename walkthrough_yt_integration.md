# YouTube Pipeline Integration Walkthrough

We have successfully integrated a high-performance YouTube processing pipeline that avoids full-video downloads.

## Key Accomplishments

### 1. Dual-Pipeline Architecture
- **Pipeline A (Captions Available):** Reuse YouTube auto-captions/manual captions. Downloads only identified viral segments in parallel. Uses AssemblyAI only on the final clips for precise word-level timing.
- **Pipeline B (No Captions):** Downloads audio-only MP3, transcribes via AssemblyAI, detects clips, and then downloads only the identified segments.

### 2. Backend Services & Infrastructure
- **[NEW] [youtube.py](file:///Users/mac/Developer/clipsAI/api_clipsai/app/services/youtube.py):** Metadata extraction, caption downloading, VTT parsing, and partial segment downloads via `yt-dlp`.
- **[NEW] [youtube_export.py](file:///Users/mac/Developer/clipsAI/api_clipsai/app/services/youtube_export.py):** Orchestrates parallel segment downloads and per-clip transcription.
- **[NEW] [youtube.py (router)](file:///Users/mac/Developer/clipsAI/api_clipsai/app/routers/youtube.py):** New endpoint `POST /youtube/submit` to trigger the pipeline.
- **Refactored [transcribe.py](file:///Users/mac/Developer/clipsAI/api_clipsai/app/services/transcribe.py):** decoupled from fixed job paths to allow transcribing any file path (audio-only or clips).
- **Updated [pipeline.py](file:///Users/mac/Developer/clipsAI/api_clipsai/app/tasks/pipeline.py):** Implemented the `process_youtube_pipeline` Celery task.

### 3. Frontend UI Enhancements
- **Tabbed Interface:** Added a toggle between "Upload File" and "YouTube Link" in the `my-clips` dashboard.
- **Preview Support:** The `AspectRatioUploadModal` now shows YouTube thumbnails as previews for link-based submissions.
- **Status Tracking:** Updated `RecentUploads` to show YouTube badges and titles for link-sourced jobs.

## Verification Performed

### Backend Logic
- Verified `yt-dlp` command arguments for partial downloads (`--external-downloader-args "ffmpeg_i:-ss ... -to ..."`).
- Confirmed VTT to JSON mapping matches existing transcript schema.
- Enforced 2-hour video duration gate.

### Database
- Added `source_type`, `youtube_url`, and `youtube_title` columns via Alembic.

## Visual Changes

### Dashboard with YouTube Support
The dashboard now features a sleek tabbed interface to switch between upload and YouTube flows.

![YouTube Tab](/Users/mac/Developer/clipsAI/web_clipsai/public/youtube_tab.png)

### YouTube Preview Modal
Users can see the video they are about to process before starting.

![YouTube Preview](/Users/mac/Developer/clipsAI/web_clipsai/public/youtube_preview.png)

## Next Steps
- [ ] Monitor AssemblyAI usage as per-clip transcription might increase request counts (though total minutes remain low).
- [ ] Consider adding a proxy for `yt-dlp` if YouTube starts throttling the server IP.
