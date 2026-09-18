# ClipsAI — Software Requirements Specification (SRS)

**Document type:** Product + technical SRS  
**System name:** ClipsAI  
**Version:** 0.1.0 (current codebase)  
**Date:** September 2026  

This document describes the ClipsAI software as implemented in this repository: purpose, scope, architecture, data model, processing workflows, AI/tools, APIs, the clip editor, storage, operations, completed work, and planned next achievements.

---

## 1. Introduction

### 1.1 Purpose

ClipsAI is an AI-native short-form video production system. A creator provides one long-form source (uploaded file or YouTube URL). The system transcribes speech, selects viral-worthy moments, trims those moments, smart-crops them to a social aspect ratio, and delivers an editor where the creator can style captions, add overlays and music, then export a finished MP4.

### 1.2 Problem

Creators run the same talk or tutorial across TikTok, Instagram Reels, YouTube Shorts, and similar surfaces. Doing that by hand means watching a long video, cutting clips, reframing 16:9 to 9:16, adding captions, and exporting per platform. ClipsAI automates the heavy pipeline and keeps a human-in-the-loop editor for taste and brand.

### 1.3 Scope (in)

- User accounts (email/password and Google OAuth)
- File upload jobs and YouTube URL jobs
- Async transcription, clip detection, FFmpeg export, YOLO crop
- Live job progress (WebSocket)
- Per-clip editor: captions, templates, style, images, text, music, trim, save, render
- Local disk or Cloudflare R2 for finished media
- Email when clips are ready

### 1.4 Scope (out / future)

Not implemented in the current build (see Section 14):

- Bulk apply-one-edit-to-many-clips
- B-roll, effects, transitions, voice enhance
- Caption translation and AI dubbed voices
- Voice studio (TTS, voice changer)
- In-app AI help desk
- Direct publish/schedule to YouTube, TikTok, Instagram, Facebook
- Blog/newsletter/carousel generation from the same source
- Billing, teams, credits

### 1.5 Intended readers

Engineers, operators, and product owners working on this repo. This SRS is the source of truth for *what the code does now* plus *what is planned*.

### 1.6 Observed performance (current implementation)

| Source | Source length (approx.) | Wall time (approx.) |
|--------|-------------------------|---------------------|
| File upload | 10 minutes | ~3 minutes processing |
| YouTube URL | 10 minutes | ~5 minutes processing |
| YOLO crop phase | 12-minute source | ~2.5 minutes |

Times vary with resolution, number of people on screen, clip count, and CPU vs GPU.

---

## 2. Product overview

### 2.1 Users

| Actor | Description |
|-------|-------------|
| Creator (authenticated user) | Uploads or pastes a link, waits for clips, edits, exports, downloads |
| System (Celery worker) | Runs pipelines and editor renders |
| External AI/APIs | AssemblyAI, OpenRouter, YouTube, R2, Resend, Google OAuth |

### 2.2 Primary use cases

1. **UC-01 Register / login** — email+password or Google; JWT stored in the browser.
2. **UC-02 Create from file** — choose aspect ratio, language, target clip count; upload; watch live steps; receive clips.
3. **UC-03 Create from YouTube** — paste a public URL; same options; system picks captions-first or audio-first flow.
4. **UC-04 Browse jobs** — dashboard of in-progress and completed jobs with preview players.
5. **UC-05 Edit a clip** — open editor; change captions/style/overlays/text/music/trim; save; export MP4 to downloads.
6. **UC-06 Download artifacts** — trimmed clip, cropped clip, captions JSON, thumbnail, rendered export.

### 2.3 Aspect ratios

Pipeline crop targets:

- `9:16` — Shorts / Reels / TikTok (default)
- `1:1` — Instagram feed
- `4:3`
- `16:9`
- `original` — keep source framing (passthrough copy)

The editor preview sizes itself to the **cropped file’s real ratio**, not a hardcoded 9:16 phone frame.

### 2.4 Clip duration policy

LLM and export enforce:

- Minimum clip length: **30 seconds** (`MIN_CLIP_DURATION`)
- Maximum clip length: **180 seconds** (`MAX_CLIP_DURATION`)
- Default number of clips requested: **"3 to 8"** (`target_clips_range`)

---

## 3. System architecture

### 3.1 Logical view

```
┌──────────────────────────────────────────────────────────────────────────┐
│  CLIENT                                                                   │
│  web_clipsai  — Next.js 16, React 19, Tailwind 4, Zustand                │
│  Routes: landing, /my-clips, /my-clips/recent-projects,                  │
│          /my-clips/editor/[clipId], /auth/callback                         │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ HTTPS REST + WebSocket
                                │ Authorization: Bearer JWT
┌───────────────────────────────▼──────────────────────────────────────────┐
│  API  api_clipsai  — FastAPI 0.136, Uvicorn                              │
│  Routers: /auth  /upload  /youtube  /process  /jobs  /downloads  /ws     │
└───────┬─────────────────┬─────────────────┬──────────────────────────────┘
        │                 │                 │
        ▼                 ▼                 ▼
┌───────────────┐ ┌───────────────┐ ┌─────────────────────────────────────┐
│ PostgreSQL    │ │ Redis         │ │ Celery worker                       │
│ users,        │ │ broker,       │ │ tasks.process_video_pipeline        │
│ projects,     │ │ results,      │ │ tasks.process_youtube_pipeline      │
│ jobs, clips,  │ │ pub/sub       │ │ tasks.render_clip                   │
│ editor_state  │ │ job:{id}:     │ │ Prefetch 1, acks_late               │
│ Alembic       │ │ progress      │ │ macOS: celery … -P solo             │
└───────────────┘ └───────────────┘ └─────────────────┬───────────────────┘
                                                      │
                      ┌───────────────────────────────┼─────────────────┐
                      ▼                               ▼                 ▼
              Scratch disk                    Durable media      External AI
              uploads/{job_id}/               ASSET_STORAGE=     AssemblyAI
              FFmpeg / YOLO /                 local → disk       OpenRouter
              job.json                        r2 → Cloudflare    YouTube API
                                              R2 then delete     yt-dlp
                                              local copies       YOLOv8
                                                                 Resend
```

### 3.2 Physical / repo layout

| Path | Responsibility |
|------|----------------|
| `web_clipsai/` | Creator UI, editor, dashboard |
| `api_clipsai/` | HTTP API, Celery tasks, services, Alembic |
| `api_clipsai/app/routers/` | HTTP/WebSocket endpoints |
| `api_clipsai/app/services/` | Transcription, LLM, crop, export, YouTube, R2, render, email |
| `api_clipsai/app/tasks/` | `pipeline.py`, `render.py` |
| `api_clipsai/alembic/` | Schema migrations |
| `Experimantions/` | Historical Python experiments (not the production path) |

### 3.3 Runtime processes (local)

Must all be running for a full job + editor export:

1. PostgreSQL  
2. Redis  
3. FastAPI (`fastapi run` or `fastapi dev` from `api_clipsai/`)  
4. Celery worker (`celery -A app.celery_app worker --loglevel=info -P solo` on macOS)  
5. Next.js (`npm run dev` from `web_clipsai/`)

Changing `.env` (especially `ASSET_STORAGE`) requires restarting **both** FastAPI and Celery.

### 3.4 Communication

| Channel | Purpose |
|---------|---------|
| REST JSON | Auth, upload, YouTube submit, job status, editor save/export, downloads |
| WebSocket `/ws/{job_id}` | Live pipeline step, progress %, message |
| Redis pub/sub `job:{job_id}:progress` | Worker → API → WS |
| Redis pub/sub `clip:{clip_id}:export` | Render progress (export status is also polled via REST) |
| Presigned R2 GET or API stream | Media to browser |

---

## 4. Technology stack

### 4.1 Frontend

- Next.js 16 (App Router), React 19, TypeScript  
- Tailwind CSS 4, Lucide icons, Base UI / shadcn-style components  
- Zustand for editor state  
- `fetch` to FastAPI (`NEXT_PUBLIC_API_URL`, default `http://localhost:8000`)

### 4.2 Backend

- FastAPI, Pydantic v2, SQLAlchemy 2, Alembic  
- Celery 5, Redis, psycopg2  
- FFmpeg (CLI), MoviePy, OpenCV, Ultralytics YOLO, Pillow, fontTools  
- boto3 (R2 S3 API), yt-dlp, webvtt-py, AssemblyAI SDK, httpx, Resend  

### 4.3 Data stores

- PostgreSQL — source of truth for users/jobs/clips/editor JSON  
- Redis — queue + pub/sub  
- Filesystem `UPLOAD_DIR` (default `uploads/`) — scratch + optional durable local media  
- Cloudflare R2 bucket (default name `clipsgenai`) — durable objects when `ASSET_STORAGE=r2`

---

## 5. External AI and tools (by workflow step)

| Step | Vendor / tool | Role in ClipsAI |
|------|----------------|-----------------|
| Speech-to-text | **AssemblyAI** Universal-2 | Upload file or YouTube audio → word-level `transcript.json`. Replaced local WhisperX (still commented in requirements). |
| Viral moment selection | **OpenRouter** chat completions | Prompted editor LLM; model from `OPENROUTER_MODEL` (e.g. Qwen / Llama). Returns JSON array of `{start_time, end_time, title, reason}`. |
| Optional LLM | **Google Gemini** | Config present (`GEMINI_API_KEY`); not the default detect-clips path. |
| Person detection / crop | **YOLOv8** via Ultralytics (`yolov8s.pt` default) | Sample ~5 frames/sec; track subject; dual-speaker stack; blur-preserve; cinematic pan limits. |
| Video encode / mux | **FFmpeg** | Trim, crop encode, burn ASS captions, overlay images/text, mix music. |
| YouTube metadata | **YouTube Data API v3** | Title, duration, whether captions exist. No user YouTube login required. |
| YouTube download | **yt-dlp** | VTT captions, audio-only, or time-range clip download. Optional operator cookies if bot-checked. |
| Caption parse | **webvtt-py** | YouTube VTT → word timestamps. |
| Email | **Resend** | “Your clips are ready” after a successful job. |
| Identity | **Google OAuth 2** + **JWT** | Login; JWT expiry default 24h. |
| Object storage | **Cloudflare R2** | Production artifacts; presigned GET or API proxy. |
| Caption burn | **libass** + local TTF | Editor export maps CSS caption style to ASS; fontTools for size metrics. |

**Design rule:** heavy CPU/GPU work (YOLO, FFmpeg) runs in Celery, not in the HTTP request.

---

## 6. Data model

### 6.1 Entities

**User**  
`id`, `email`, `hashed_password` (nullable for Google-only), `google_id`, `name`, `avatar_url`, `is_active`, timestamps.

**Project**  
Named folder of jobs: `user_id`, `name`, `description`.

**Job**  
One pipeline run.

- Ownership: `user_id`, `project_id`  
- State: `status`, `current_step`, `progress`, `celery_task_id`, `error`  
- Input: `filename`, `size_bytes`, `aspect_ratio`, `source_type` (`upload` | `youtube`), `youtube_url`, `youtube_title`  
- Results: `language`, `video_duration`, `word_count`, `clips_count`, `completed_at`

Typical `status` / `current_step` values: `uploaded`, `processing`, `transcribing`, `detecting_clips`, `exporting`, `cropping`, `completed`, `failed`, plus YouTube-specific `checking`, `downloading_captions`, `downloading_audio`.

**Clip**  
One short derived from a job.

- Timing: `index`, `title`, `reason`, `start_time`, `end_time`, `duration`  
- Files: `video_filename` (trimmed), `captions_filename`, `cropped_filename`  
- Crop: `crop_w`, `crop_h`, `crop_method`, `subject_detections`  
- Editor: `editor_state` (JSONB `EditorStateV1`), `editor_updated_at`  
- Export: `rendered_filename`, `export_status` (`idle` | `rendering` | `completed` | `failed`), `export_progress`, `export_error`, `export_task_id`

### 6.2 On-disk job folder

```
uploads/{job_id}/
  job.json                 # always kept (even in R2 mode)
  video.mp4                # upload source; not uploaded to R2 (too large)
  transcript.json
  clips.json
  thumbnail.jpg
  output/
    {slug}.mp4             # trimmed
    {slug}_captions.json   # word-level captions for that clip
    cropped/{slug}_{ratio}.mp4
    rendered/{clip_id}.mp4
  editor-assets/           # overlay images, music
```

R2 object keys mirror this relative path: `{job_id}/output/...`.

### 6.3 EditorStateV1 (frozen contract)

File: `web_clipsai/lib/editor-state.ts`. Backend persist and FFmpeg render both read this JSON.

```
version: 1
clipId, updatedAt
trim: { start, end }          # seconds within the clip
metadata: { title, aspectRatio, previewWidth }
captions: { words[], style, templateId }
overlays: { images[], texts[] }
audio: { musicTrack?, ducking }
```

Overlay positions `x`, `y` are **percent of the preview frame**. `previewWidth` maps CSS pixels to output video pixels at render time.

---

## 7. Functional requirements — processing

### 7.1 FR-Upload

- Authenticated user uploads a video file.  
- API writes `uploads/{job_id}/video.mp4`, creates Job `source_type=upload`, status `uploaded`.  
- Client then `POST /process/{job_id}/start` with `aspect_ratio`, `language`, `target_clips_range`.  
- Celery runs **Workflow 1** (Section 8.1).

### 7.2 FR-YouTube

- Client `POST /youtube/submit` with URL + same options.  
- API validates via YouTube Data API, creates Job `source_type=youtube`, enqueues **Workflow 2 or 3**.  
- Full source file is not required when captions exist (segment download).

### 7.3 FR-Transcribe

- Produce canonical `transcript.json`: `words[]` with `word, start, end, score`, sentence `segments[]`, `duration`, `language`, full text.  
- Language `auto` or a specific code (speeds cloud STT when known).

### 7.4 FR-Detect clips

- LLM must return a bare JSON array.  
- Each clip: complete thought, no mid-sentence end, no overlap, duration in [min, max].  
- Persist `clips.json`. Invalid durations are dropped or truncated in post-validation.

### 7.5 FR-Export (pipeline trim)

- For each detected clip, FFmpeg trims the source (or downloads that YouTube range).  
- Writes `{slug}.mp4` and `{slug}_captions.json` with words clipped to the window.  
- Filenames stay paired (title slug + `_captions.json`).

### 7.6 FR-Crop

- Reframe each trimmed MP4 to the job aspect ratio using YOLO tracking.  
- Modes include single-subject follow, dual stacked speakers, blur-preserve when the subject is too small, passthrough for `original`.  
- Output name includes ratio, e.g. `my_clip_9x16.mp4` or `my_clip_1x1.mp4`.

### 7.7 FR-Progress and notify

- Worker publishes progress; UI shows step labels (transcribing, finding clips, exporting, cropping, wrapping up).  
- On success: job `completed`, clips rows inserted, optional Resend email, navbar notification.  
- On failure: `failed` + `error` message; WS status `failed`.

### 7.8 FR-Storage after pipeline

- If `ASSET_STORAGE=local`: files remain under `uploads/`.  
- If `ASSET_STORAGE=r2`: upload all finished artifacts except `video.mp4`, then delete local media except `job.json`. Upload failure fails the job; local files are kept.

---

## 8. Workflows (detailed)

There are **four production workflows**.

### 8.1 Workflow 1 — File upload pipeline

**Task:** `tasks.process_video_pipeline`  
**Trigger:** `POST /process/{job_id}/start`

```
uploaded video.mp4
    │
    ▼
[1] Transcribe          AssemblyAI on full file
    → transcript.json
    │
    ▼
[2] Detect clips        OpenRouter LLM
    → clips.json
    │
    ▼
[3] FFmpeg export       trim + caption JSON per clip
    → output/*.mp4, output/*_captions.json
    │
    ▼
[4] YOLO crop           parallel per clip
    → output/cropped/*
    │
    ▼
[5] Thumbnail           from source
    │
    ▼
[6] Persist Clip rows, sync R2 if enabled, email, WS completed
```

### 8.2 Workflow 2 — YouTube captions-first

**Task:** `tasks.process_youtube_pipeline`  
**Condition:** video has auto or manual captions and VTT parses to words.

```
YouTube URL
    │
    ▼
[1] Metadata            YouTube Data API + yt-dlp info
    │
    ▼
[2] Download VTT        yt-dlp  → parse webvtt → transcript.json
    │
    ▼
[3] Detect clips        same LLM as upload
    │
    ▼
[4] Download segments   only each clip’s time range (not full video)
    + caption JSON
    │
    ▼
[5] YOLO crop → thumbnail → R2/email/WS
```

This is the faster YouTube path.

### 8.3 Workflow 3 — YouTube audio-first

**Same Celery task**, `flow = "audio"` when captions are missing or empty.

```
YouTube URL
    │
    ▼
[1] Download audio only
    │
    ▼
[2] AssemblyAI on audio → transcript.json  (audio file deleted after)
    │
    ▼
[3] Detect clips → download video segments → crop → thumbnail → notify
```

### 8.4 Workflow 4 — Editor render / export

**Task:** `tasks.render_clip`  
**Trigger:** `POST /jobs/clips/{clip_id}/export` with optional `EditorStateV1` body.

```
Saved editor_state
    │
    ▼
[1] Resolve source      cropped MP4 preferred, else trimmed; pull from R2 if needed
    │
    ▼
[2] Build captions.ass  style, karaoke, fontsdir
    │
    ▼
[3] FFmpeg composite    trim + captions + images + text + optional music (ducking)
    │
    ▼
[4] Mark export completed  (file still local)
    │
    ├─► Browser polls GET .../export/status
    │   then GET /downloads/{job_id}/rendered/{file} as attachment (blob download, no new tab)
    │
    └─► Background: upload rendered file to R2; do not block the download
```

Blob URLs (`blob:`, `data:`) in overlays/music are rejected until the user re-uploads through `/jobs/clips/{id}/assets`.

---

## 9. Functional requirements — editor (Phase 1, implemented)

### 9.1 Shell

- Route `/my-clips/editor/[id]`  
- Left icon rail: Templates, Style, Captions, Uploads, Text, Audio, Details; v2 placeholders (Elements, B-roll, Effects, Transitions)  
- Navbar: back, title, unsaved dot, undo/redo, save, export with %  
- Center: aspect-correct preview (movable/resizable; captions and overlays stick to the frame)  
- Bottom: timeline toolbar (split, delete, aspect badge + fit), playhead, caption/video/overlay tracks, zoom  

### 9.2 Captions

- Load words from `{slug}_captions.json` (disk or R2) or from saved `editor_state`  
- Paragraph and timestamp views; double-click to edit a word  
- Live overlay on preview (karaoke highlight, templates, pop/glow)  
- Style: font, size, colors, stroke, shadow, words-per-line, Y position, highlight radius (soft vs pill)

### 9.3 Overlays and text

- Upload image/audio via API (max 20 MB); stored as job editor-assets  
- Move / resize / rotate / opacity / crop / flip / z-index; timeline in/out  
- Text overlays with fonts, stroke, background, transform  

### 9.4 Audio

- Optional music track, volume, ducking when caption words are on screen  

### 9.5 Persistence

- `PUT /jobs/clips/{id}/editor-state`  
- Dirty tracking; Cmd+S save; leave modal if unsaved  
- Undo/redo history in Zustand  

### 9.6 Preview vs export

- Preview aspect from `crop_w`/`crop_h` or filename `_9x16` / `_1x1`  
- Composition canonical width 260 CSS px; scale-to-fit on small screens  
- Export uses real video pixels and `previewWidth` so overlays match what was seen  

---

## 10. HTTP and WebSocket API (summary)

Base URL: `http://localhost:8000` (dev). CORS allows `FRONTEND_URL` and localhost:3000/3001.

### Auth — `/auth`

| Method | Path | Notes |
|--------|------|--------|
| POST | `/auth/register` | Returns JWT + user |
| POST | `/auth/login` | Returns JWT + user |
| GET | `/auth/google` | Redirect to Google |
| GET | `/auth/google/callback` | Sets session, redirects to frontend |
| GET | `/auth/me` | Current user |
| GET | `/auth/me/jobs` | User’s jobs + clips |
| POST/GET | `/auth/projects` | Project CRUD (create/list) |

### Ingest

| Method | Path | Notes |
|--------|------|--------|
| POST | `/upload` | Multipart file → job_id |
| POST | `/youtube/submit` | URL + aspect + language + clip range |

### Process (also used internally / retry)

| Method | Path | Notes |
|--------|------|--------|
| POST | `/process/transcribe` | Step retry |
| POST | `/process/detect-clips` | Step retry |
| POST | `/process/export` | Trim export retry |
| POST | `/process/crop` | Crop retry |
| POST | `/process/{job_id}/start` | Full upload pipeline |

### Jobs / editor

| Method | Path | Notes |
|--------|------|--------|
| GET | `/jobs/{job_id}` | Status + files + clips |
| POST | `/jobs/{job_id}/reset` | Reset job if source still present |
| GET | `/jobs/clips/{clip_id}` | Clip detail |
| GET | `/jobs/clips/{clip_id}/editor` | Clip + captions + editor_state |
| PUT | `/jobs/clips/{clip_id}/editor-state` | Persist v1 JSON |
| POST | `/jobs/clips/{clip_id}/assets` | Overlay/music upload |
| POST | `/jobs/clips/{clip_id}/export` | Start render |
| GET | `/jobs/clips/{clip_id}/export/status` | Progress + download_url |

### Downloads — `/downloads`

| GET | `/downloads/{job_id}` | List clips / captions / cropped |
| GET | `/downloads/{job_id}/clips/{filename}` | Trimmed MP4 |
| GET | `/downloads/{job_id}/captions/{filename}` | Captions JSON |
| GET | `/downloads/{job_id}/cropped/{filename}` | Cropped MP4 |
| GET | `/downloads/{job_id}/rendered/{filename}` | Editor export (attachment) |
| GET | `/downloads/{job_id}/editor-assets/{filename}` | Overlay/music |
| GET | `/downloads/{job_id}/thumbnail` | JPEG |

Playback URLs may 302 to R2. Rendered export is streamed as a file download (not a new-tab video player).

### Realtime

| | |
|--|--|
| WS | `/ws/{job_id}` | Pipeline progress JSON |

Health: `GET /` → `{ "status": "ok", "service": "clipsai-api" }`.

---

## 11. Non-functional requirements

| ID | Requirement | Current approach |
|----|-------------|------------------|
| NFR-1 Performance | Interactive UI while jobs run in background | Celery + WS progress |
| NFR-2 Throughput | Heavy models one-at-a-time per worker | `worker_prefetch_multiplier=1` |
| NFR-3 Reliability | Crash mid-job should not lose the ack forever | `task_acks_late=True` |
| NFR-4 Storage cost | Do not keep source + all outputs on app disk in prod | `ASSET_STORAGE=r2`, skip uploading `video.mp4` |
| NFR-5 Security | Secrets not in git | `.env` gitignored; JWT; owner checks on clips |
| NFR-6 CORS | Browser on :3000 talks to :8000 | FastAPI CORSMiddleware |
| NFR-7 Caption fidelity | Export matches preview | Shared fonts, ASS mapping, previewWidth |

Downloads router currently has no JWT (comment: add at gateway). Editor/job mutations require `get_current_user`.

---

## 12. Configuration

Copy `api_clipsai/.env.example` → `.env`. Important variables:

| Variable | Meaning |
|----------|---------|
| `DATABASE_URL` | PostgreSQL |
| `REDIS_URL` | Celery + pub/sub |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | Clip detection LLM |
| `ASSEMBLYAI_API_KEY` | Transcription |
| `JWT_SECRET` | Auth tokens |
| `GOOGLE_CLIENT_*` | OAuth |
| `YOUTUBE_API_KEY` | Public video metadata |
| `RESEND_API_KEY` / `FROM_EMAIL` | Completion mail |
| `UPLOAD_DIR` | Scratch/local root |
| `ASSET_STORAGE` | `local` or `r2` |
| `R2_*` | Bucket credentials (required if `r2`) |
| `YOLO_MODEL`, `YOLO_DEVICE`, `YOLO_SAMPLE_RATE` | Crop |
| `MIN_CLIP_DURATION` / `MAX_CLIP_DURATION` | Clip bounds |
| `FRONTEND_URL` | OAuth redirect and email links |

Frontend: `NEXT_PUBLIC_API_URL`.

---

## 13. Installation and operations

### 13.1 Prerequisites

**Host workflow:** Python 3.11+, Node 20+, PostgreSQL, Redis, FFmpeg on `PATH`.

**Docker backend (recommended on a new PC):** Docker Desktop (or Engine + Compose v2) and Node 20+. Postgres, Redis, FFmpeg, YOLO, and Python deps run in containers. Next.js still runs on the host.

### 13.2 Database

```bash
cd api_clipsai
alembic upgrade head
# full reset:
# alembic downgrade base && alembic upgrade head
```

Optional GUI (does not replace Alembic):

```bash
npx prisma studio --url "postgresql://USER:PASS@localhost:5432/clipsai"
```

### 13.3 API and worker

```bash
cd api_clipsai
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
fastapi run
# other terminal:
celery -A app.celery_app worker --loglevel=info -P solo
```

Clear stuck queue: `redis-cli flushall`.

### 13.4 Frontend

```bash
cd web_clipsai
npm install
npm run dev
```

Open http://localhost:3000 — API http://localhost:8000.

### 13.5 Docker backend (other PCs / no Homebrew stack)

This does **not** replace the host venv workflow. Compose overrides `DATABASE_URL` and `REDIS_URL` so [api_clipsai/.env](api_clipsai/.env) can keep `localhost` for non-Docker runs. Postgres and Redis are **not** published on 5432/6379 (no clash with Homebrew). The API is `localhost:8000`. Cropping uses `YOLO_DEVICE=cpu`.

Run **from the repo root** (the folder that contains `docker-compose.yml`). You do not need host Python, Postgres, Redis, or FFmpeg.

```bash
# 1. Secrets (never committed)
cp api_clipsai/.env.example api_clipsai/.env
# fill OPENROUTER_API_KEY, ASSEMBLYAI_API_KEY, JWT_SECRET, YOUTUBE_API_KEY, …

# 2. Backend: Postgres + Redis + API + Celery
docker compose up --build
# first build downloads Torch/YOLO — several minutes and a few GB
# Apple Silicon: torchcodec 0.7.0 has no linux/arm64 wheel and is skipped
# (unused at runtime; transcription is AssemblyAI).

# 3. Frontend (host) — other terminal
cd web_clipsai && npm install && npm run dev
```

Open http://localhost:3000. API: http://localhost:8000 (docs: http://localhost:8000/docs). Stop a host `fastapi run` / Celery process if port 8000 is already taken.

Windows laptop: install Docker Desktop (WSL2 backend), clone the repo, run the same `docker compose up --build` from the repo root. Do not `pip install` the API on the host.

Useful:

```bash
docker compose logs -f api worker
docker compose down          # keep volumes
docker compose down -v       # wipe Docker Postgres/Redis/YOLO cache
```

Job files persist in `api_clipsai/uploads/` on the host. Alembic runs automatically when the API container starts (`RUN_MIGRATIONS=1`).

---

## 14. Completed work (this codebase)

Engineering outcomes already in production code:

1. **Pipeline speed** — AssemblyAI instead of WhisperX; YOLO at ~5 fps; YouTube segment download. Reported ~80% faster vs early local STT + dense detection.  
2. **Crop quality** — Tracking, dual-speaker grid, blur-preserve, removed weak fallback crop.  
3. **Storage** — `ASSET_STORAGE` local vs R2; ~70% less durable local media in R2 mode.  
4. **Clip finding** — Stricter prompt (complete thoughts, duration, no overlap).  
5. **YouTube** — Two workflows (captions vs audio).  
6. **Caption/file pairing** — Clip title, video file, and `_captions.json` stay matched.  
7. **Product shell** — Auth, my-clips UX, WebSocket progress, navbar notifications, completion email.  
8. **Editor Phase 1** — Captions, templates, style, uploads, text, audio, details, timeline, trim, undo/redo, save, R2-aware assets, FFmpeg export with in-page download.  
9. **Editor preview** — Frame uses real crop ratio; movable/resizable; overlays locked to the frame; aspect badge on the timeline toolbar.

---

## 15. Next achievements (requirements backlog)

These are **not** built yet. They are the next SRS increments.

### 15.1 P2 — Editor and crop

| Item | Requirement |
|------|-------------|
| Crop polish | Fix remaining dual/grid layout bugs |
| Bulk edit | Apply one clip’s editor state (style, overlays, captions treatment) to selected or all clips in the job |
| Editor v2 | B-roll track, effects, transitions |
| Audio v2 | Sound effects library, voice enhance |
| Localization | Translate captions; TTS/AI voice in the target language |

### 15.2 P2 — Voice studio (new product area)

- Text-to-speech  
- Voice changer  
- Translate spoken audio and re-voice  

### 15.3 P2 — Help

- In-app AI helper: how the pipeline works, where features live, contact/support  

### 15.4 P2 — Distribution

- Publish or schedule finished exports to YouTube, TikTok, Instagram, Facebook from ClipsAI  

### 15.5 P3 — Omni-channel (market, not scheduled in code)

- One source → shorts **and** written posts / carousels  
- Hook generator for first 3 seconds  
- Unified comments inbox  
- Pre-publish copyright/compliance scan  
- Freemium / Pro / compute credits  

Editor roadmap notes: [`editor-plan.md`](./editor-plan.md). Scratchpad: [`notes.md`](./notes.md).

---

## 16. Constraints and assumptions

- Source videos are legal for the user to process.  
- YouTube download may fail if the platform bot-checks the server; operator cookies are optional and must not be end-user cookies.  
- One Celery worker with `-P solo` processes one heavy job at a time (typical macOS dev).  
- Download endpoints are unauthenticated in-app; production should put auth at a gateway or add the same JWT used by `/jobs`.  
- `video.mp4` is never stored on R2; re-running a full upload pipeline after R2 cleanup needs the original file only if it was not deleted by the pipeline’s “delete original” step.

---

## 17. Glossary

| Term | Meaning |
|------|---------|
| Job | One pipeline run (one source video) |
| Clip | One short segment + files + editor state |
| Trimmed clip | Time-cut MP4, original framing |
| Cropped clip | YOLO-reframed MP4 |
| EditorStateV1 | JSON contract for persist + render |
| Captions JSON | Word-level timings for one clip |
| R2 | Cloudflare object storage (S3-compatible) |
| Workflow 1–4 | Upload pipeline, YT captions, YT audio, editor export |

---

## 18. Git policy

Ignore venvs, `.env`, `uploads/`, node_modules, and build artifacts (root, `api_clipsai/`, `web_clipsai/`, `Experimantions/`). Never commit API keys or R2 secrets.
