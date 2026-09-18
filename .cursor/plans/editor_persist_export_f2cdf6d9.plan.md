---
name: Editor Persist Export
overview: "Wire the existing editor UI to the API: explicit Save writes EditorStateV1 to Postgres, reopen hydrates from the DB, Export saves then FFmpeg-renders an MP4, and leaving the page with unsaved edits shows Save / Discard."
todos:
  - id: db-migration
    content: "Alembic migration: editor_state JSONB + export/render columns on clips"
    status: completed
  - id: editor-state-api
    content: GET editor returns editor_state; PUT editor-state; asset upload + download routes; auth by job owner
    status: completed
  - id: frontend-save-leave
    content: Hydrate from DB, explicit Save, isDirty vs last saved, leave modal + beforeunload, stop clip localStorage
    status: completed
  - id: render-pipeline
    content: "Celery render_clip: trim, ASS captions, overlays, music mix, write rendered MP4"
    status: completed
  - id: frontend-export
    content: Export PUT+POST, poll status, download rendered MP4, replace JSON mock
    status: completed
isProject: false
---

# Editor persist, leave guard, and FFmpeg export

The editor UI is already Phase 1 complete. This work is **backend + wiring**, not new editor tabs. Save is **explicit only** (navbar Save, leave-popup Save, Export). Discard never writes. Next open loads the last saved DB row.

## How it works today (internals)

```mermaid
flowchart LR
  EditorUI --> Zustand
  Zustand -->|"every edit"| LocalStorage["localStorage clipsai_editor_clipId"]
  Zustand -->|"Export"| JsonFile["JSON download"]
  PageLoad --> GetEditor["GET /jobs/clips/id/editor"]
  GetEditor --> ClipPlusCaptions["clip metadata + captions.json"]
  ClipPlusCaptions --> Zustand
  Zustand --> LocalStorage
```

- Load: [`GET /jobs/clips/{id}/editor`](api_clipsai/app/routers/jobs.py) returns clip + captions from disk. **No `editor_state`.**
- Hydration: [`setClip`](web_clipsai/store/editorStore.ts) overlays localStorage session on top of API captions.
- Dirty flag: `commitChange()` sets `isDirty: true` and writes localStorage. Nothing talks to the DB.
- Back: [`EditorNavbar`](web_clipsai/components/editor/EditorNavbar.tsx) is a raw `Link` to recent-projects. [`DetailsTab`](web_clipsai/components/editor/DetailsTab.tsx) has another unguarded link.
- Export: `downloadEditorStateJson()` — mock.
- Preview source: cropped MP4 at `/downloads/{job_id}/cropped/...` ([`VideoPlayer.tsx`](web_clipsai/components/editor/VideoPlayer.tsx)).
- Overlays: `x`/`y` are **percent of the frame**, `scale` is relative to a **140px CSS** image in the player. Images/music are `blob:` URLs — FFmpeg cannot read them, and they die on reopen.

Postgres [`Clip`](api_clipsai/app/models/db_models.py) has no editor columns. Downloads live under `uploads/{job_id}/output/` via [`JobManager`](api_clipsai/app/utils/job.py).

## Target flow

```mermaid
flowchart TD
  Open["Open editor"] --> Load["GET editor: clip + captions + editor_state"]
  Load --> Work["Edit in memory"]
  Work --> SaveBtn["Save"]
  Work --> Leave{"Leave while dirty?"}
  Leave -->|Save| Put["PUT editor-state"]
  Leave -->|Discard| Exit["Navigate, do not PUT"]
  SaveBtn --> Put
  Put --> Clean["isDirty = false"]
  Work --> Export["Export"]
  Export --> Put
  Put --> Celery["Celery render_clip"]
  Celery --> FFmpeg["trim + ASS captions + overlays + music"]
  FFmpeg --> File["output/rendered/clipId.mp4"]
  File --> Download["GET downloads/.../rendered"]
```

## Save semantics (locked)

- **Source of truth:** `clips.editor_state` JSONB (`EditorStateV1`).
- **Write on:** navbar Save, leave-dialog Save, Export (always PUT first).
- **Do not:** debounce PUT while typing. Discard would be fake.
- **Stop** using `clipsai_editor_{clipId}` as hydration. DB wins. Remove clip-session localStorage writes so Discard actually discards.
- **`isDirty`:** working state !== last successful PUT snapshot (not “any edit happened”).
- Custom caption templates can stay in `clipsai_custom_templates` (user-level, not clip-level).

## Overlay files must upload now

Without this, “reopen and see all edits” is false for images and music.

- On image/audio pick: `POST /jobs/clips/{clip_id}/assets` (multipart) → save under `uploads/{job_id}/editor-assets/{clip_id}/`.
- Response: `{ id, name, url, storageKey, type, size }`.
- `url` is a real download path, e.g. `/downloads/{job_id}/editor-assets/{filename}`.
- Store that URL in `EditorStateV1` overlays/audio (replace `blob:`).
- Preview keeps working; FFmpeg reads the same file from disk.
- Seed Unsplash assets stay as remote URLs (render downloads them at export time, or skip if unreachable).

No S3/R2 in this slice. Same local-disk pattern as cropped clips.

## Backend

### DB (Alembic, revises `fd1fcafda175`)

On `clips`:

- `editor_state` JSONB nullable
- `editor_updated_at` timestamptz
- `rendered_filename` varchar
- `rendered_path` varchar
- `export_status` varchar default `idle` (`idle` | `rendering` | `completed` | `failed`)
- `export_progress` int
- `export_error` text
- `export_task_id` varchar

Do **not** overwrite `jobs.status` (that is the long-to-short pipeline).

### Endpoints (extend [`jobs.py`](api_clipsai/app/routers/jobs.py) + [`downloads.py`](api_clipsai/app/routers/downloads.py))

Auth: clip’s `job.user_id` must match the current user (same JWT pattern as `/auth/me/jobs`).

| Method | Path | Behavior |
|--------|------|----------|
| GET | `/jobs/clips/{id}/editor` | Add `editor_state: EditorStateV1 \| null`. Captions still from disk if state has no words. |
| PUT | `/jobs/clips/{id}/editor-state` | Body = `EditorStateV1`. Validate `version === 1` and `clipId`. Persist JSONB. Return saved state. |
| POST | `/jobs/clips/{id}/assets` | Multipart image/audio. Return public URL + storageKey. |
| POST | `/jobs/clips/{id}/export` | PUT-equivalent persist, then Celery `render_clip`. Return `{ task_id, export_status }`. |
| GET | `/jobs/clips/{id}/export/status` | `{ status, progress, message, download_url? }` |
| GET | `/downloads/{job_id}/rendered/{filename}` | FileResponse of the MP4 |
| GET | `/downloads/{job_id}/editor-assets/{filename}` | Serve uploaded overlays/music |

Progress: Redis pub/sub on `clip:{clip_id}:export` (same helper style as [`pipeline.py`](api_clipsai/app/tasks/pipeline.py) `_publish`). Frontend polls status every ~1s during export. No new WebSocket required.

### Render (new files)

- [`api_clipsai/app/services/render.py`](api_clipsai/app/services/render.py) — build FFmpeg graph from `EditorStateV1`
- [`api_clipsai/app/tasks/render.py`](api_clipsai/app/tasks/render.py) — Celery task; add to `include` in [`celery_app.py`](api_clipsai/app/celery_app.py)

Source video: cropped file if present, else trimmed clip (same as the player).

FFmpeg steps (already on the machine; no new Python ML deps):

1. Trim `-ss trim.start -to trim.end` (re-encode; overlays need a filter graph).
2. Burn captions via generated **ASS** from `captions.words` + `captions.style` (font, colors, stroke, `positionY`, `wordsPerLine`, karaoke active-word color). CSS pop/glow/slide will not match 1:1 — burn readable karaoke, skip CSS animation.
3. Image overlays: `overlay` + `enable='between(t,start,end)'`. Map `x,y` percent to pixels; `scale` 1.0 = 140 CSS px converted using `previewWidth` sent in the export/save payload (player container width). Rotation via `rotate`.
4. Text overlays: ASS or `drawtext` with the same percent placement.
5. Music: `amix` with `volume`; ducking ~0.35 while a caption chunk is active (same as [`VideoPlayer`](web_clipsai/components/editor/VideoPlayer.tsx)).
6. Write `uploads/{job_id}/output/rendered/{clip_id}.mp4`, set `rendered_filename` / `export_status=completed`.

Reject export if any overlay/music URL is still `blob:`.

## Frontend

- [`lib/api.ts`](web_clipsai/lib/api.ts): add `put` and multipart `upload` (do not force `Content-Type: application/json` on FormData).
- [`store/editorStore.ts`](web_clipsai/store/editorStore.ts): `lastSavedState`, `markClean()`, `hydrateFromEditorState(state)`, stop clip-session localStorage. `isDirty` = current `getEditorStateV1()` !== last saved (ignore `updatedAt`).
- [`editor/[id]/page.tsx`](web_clipsai/app/(dashboards)/my-clips/editor/[id]/page.tsx): if `editor_state` present, hydrate store; else current captions-only path. Leave-guard modal. `beforeunload` when dirty.
- [`EditorNavbar.tsx`](web_clipsai/components/editor/EditorNavbar.tsx): back button intercepts if dirty; **Save** next to Export; Export = PUT then POST export, progress UI, then download MP4.
- [`UploadsTab.tsx`](web_clipsai/components/editor/UploadsTab.tsx) + [`AudioTab.tsx`](web_clipsai/components/editor/AudioTab.tsx): upload to assets API, store server URL.
- New `UnsavedChangesModal`: Save / Discard / Cancel.
- DetailsTab job link must go through the same leave guard (lift navigation to the page).

Export UX: disable button while `rendering`, show progress text (reuse the cyan button). On complete, trigger download of the rendered file (same pattern as recent-projects cropped download).

## Out of scope

B-roll, effects, transitions, S3/R2, caption translation, the missing `process_video_pipeline` Celery decorator (unrelated; fix separately if uploads are broken).
