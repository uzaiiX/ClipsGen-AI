# ClipsAI Editor — Hybrid Development Plan

**Strategy:** Build core editor UI first → freeze a JSON contract → wire backend → add storage → expand to v2 features.

**Rule:** No backend export work until `EditorStateV1` is frozen. No v2 UI (b-roll, effects, etc.) until v1 exports successfully end-to-end.

---

## Current state (baseline)

| Area | Status |
|------|--------|
| Editor page shell | ✅ Done |
| Captions edit + live preview | ✅ Done |
| Caption templates + style | ✅ Done |
| Image overlays + canvas control | ✅ Done |
| Timeline (scrub, zoom, overlay blocks) | ✅ Done |
| Trim | ❌ Not started |
| Undo / Redo | ❌ Buttons exist, no logic |
| Text overlays | ❌ Tab placeholder |
| Audio (music, volume) | ❌ Tab placeholder |
| Per-clip state | ❌ Overlays in global localStorage |
| Export button | ❌ No onClick |
| Backend editor APIs | ❌ None |
| Asset storage | ❌ localStorage / ObjectURL only |

**Contract file:** `web_clipsai/lib/editor-state.ts`  
**Types source of truth:** extends `web_clipsai/store/editorStore.ts`

---

## Architecture overview

```
┌─────────────────────────────────────────────────────────────┐
│  PHASE 1 — Frontend only (UI/UX + in-memory state)          │
│                                                             │
│  Editor UI ──► Zustand store ──► buildEditorStateV1()       │
│                      │                    │                 │
│                      │                    ▼                 │
│                      │            Mock Export (JSON download) │
└──────────────────────┼──────────────────────────────────────┘
                       │
                       ▼  FREEZE v1 contract
┌─────────────────────────────────────────────────────────────┐
│  PHASE 2 — Backend integration                              │
│                                                             │
│  PUT/GET /clips/{id}/editor-state  ◄── EditorStateV1        │
│  POST /clips/{id}/export           ◄── Celery render task   │
└──────────────────────┼──────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  PHASE 3 — Real storage (R2/S3)                             │
│                                                             │
│  Upload assets ──► storage key in editor state              │
│  Render output  ──► downloads/{job_id}/rendered/            │
└──────────────────────┼──────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  PHASE 4 — Editor v2 (UI first, then backend render support)│
│  B-roll · Effects · Transitions · Translation · AI voice    │
└─────────────────────────────────────────────────────────────┘
```

---

## Phase 0 — Foundation (start here)

**Goal:** One shared contract between UI and future backend. No backend changes yet.

### Phase 0 — Foundation (start here)

**Goal:** One shared contract between UI and future backend. No backend changes yet.

### Tasks

- [x] Create `web_clipsai/lib/editor-state.ts` — `EditorStateV1` types + `buildEditorStateV1()`
- [x] Add `editor-plan.md` link in `notes.md`
- [x] Refactor `editorStore` — scope all persisted UI state **per `clipId`**
- [x] Wire **Export** button → build JSON → download as `{clip-title}-editor-state.json` (mock)
- [x] Add `version: 1` field to every exported payload

### Phase 1 — Core editor UI (frontend only)

### 1.1 Trim

- [x] State: `trim: { start, end }` in store + `EditorStateV1`
- [x] Timeline: Draggable in/out handles on video track
- [x] Preview: VideoPlayer respects trim range
- [x] Captions: Words outside trim hidden on timeline

### 1.2 Undo / Redo

- [x] Snapshot stack in Zustand (`historyPast[]`, `historyFuture[]`)
- [x] Navbar: Wire Undo2 / Redo2 buttons
- [x] Keyboard: `Cmd+Z` / `Cmd+Shift+Z`

### 1.3 Text tab

- [x] `TextTab.tsx` — add/edit/delete text overlays
- [x] Preview on canvas in `VideoPlayer`
- [x] Text track on timeline

### 1.4 Audio tab (UI only)

- [x] `AudioTab.tsx` — upload music, volume, ducking toggle

### 1.5 Details tab

- [x] `DetailsTab.tsx` — title edit, duration, word count, source info

### 1.6 Editor polish

- [x] Split button on timeline (image overlays at playhead)
- [x] Per-clip autosave to localStorage
- [x] Unsaved changes indicator in navbar
- [x] Keyboard: `Space` play/pause

---

## Phase 2 — Backend integration (after v1 freeze)

**Goal:** Editor edits persist and export produces a real video file.

### 2.1 Database

```sql
-- Alembic migration
ALTER TABLE clips ADD COLUMN editor_state JSONB;
ALTER TABLE clips ADD COLUMN rendered_filename VARCHAR(500);
ALTER TABLE clips ADD COLUMN editor_updated_at TIMESTAMPTZ;
```

### 2.2 API endpoints

| Method | Path | Body / Response |
|--------|------|-----------------|
| `GET` | `/jobs/clips/{clip_id}/editor-state` | `EditorStateV1` |
| `PUT` | `/jobs/clips/{clip_id}/editor-state` | `EditorStateV1` → saved |
| `POST` | `/jobs/clips/{clip_id}/export` | `{ task_id }` — starts Celery render |
| `GET` | `/jobs/clips/{clip_id}/export/status` | `{ status, progress, download_url? }` |

Existing `GET /jobs/clips/{clip_id}/editor` stays for initial load (clip + raw captions). Frontend merges server `editor_state` if present.

### 2.3 Render pipeline (Celery)

**Input:** `EditorStateV1` + source video path + caption JSON

**Steps:**
1. Apply trim (`ffmpeg -ss / -to`)
2. Burn captions → ASS subtitles from `activeStyle` + `words[]`
3. Composite image overlays (`overlay` filter, time-gated)
4. Composite text overlays (`drawtext` or ASS)
5. Mix audio track if present (volume + optional ducking)
6. Output → `output/rendered/{clip_id}.mp4`
7. Update `clips.rendered_filename`, notify via WebSocket

**Files:** new `app/services/render.py`, `app/tasks/render.py`, router in `jobs.py`

### 2.4 Frontend wiring

- [ ] Load `editor_state` from API on editor open (fallback to captions-only)
- [ ] Autosave `PUT` debounced every 3s when dirty
- [ ] Export button → `POST /export` → progress via existing WebSocket hook
- [ ] Download link when complete

### Phase 2 done when

- User edits clip → refreshes page → edits restored
- User clicks Export → receives rendered MP4 with captions burned in

**Estimated time:** 1–2 weeks

---

## Phase 3 — Real asset storage

**Goal:** Assets and renders survive across devices; FFmpeg can fetch overlay images.

### 3.1 Storage setup

- Cloudflare R2 or AWS S3 bucket
- Env: `STORAGE_BUCKET`, `STORAGE_ENDPOINT`, `STORAGE_PUBLIC_URL`

### 3.2 API

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/editor/assets/upload` | multipart → storage key + public URL |
| `GET` | `/editor/assets/{key}` | signed or public URL |

### 3.3 State change

```ts
// EditorStateV1 asset reference (v1 used blob url, v1.1 uses storage)
interface AssetRef {
  id: string;
  name: string;
  storageKey: string;  // replaces blob url for persistence
  type: "image" | "audio";
}
```

### 3.4 Migration

- On save: upload any blob URLs → storage keys
- Render task reads from storage, not local blob

**Estimated time:** 1 week

---

## Phase 4 — Editor v2 (advanced features)

Build UI first for each feature, extend schema to `EditorStateV2`, then add render support.

| Feature | UI first | Backend render | Priority |
|---------|----------|----------------|----------|
| B-roll clips | Insert video overlay on timeline | FFmpeg overlay second video stream | Medium |
| Effects (filter presets) | Style picker per clip | FFmpeg `eq`, `hue`, `vignette` | Low |
| Transitions | Crossfade between segments | FFmpeg `xfade` | Low |
| Caption translation | Language picker in Captions tab | LLM translate words → re-render ASS | High |
| AI voice dub | Voice picker | TTS API (ElevenLabs etc.) | Low |
| Bulk apply edits | "Apply to all clips" modal | Copy `editor_state` across clips | High |

---

## EditorStateV1 schema (frozen contract)

Defined in `web_clipsai/lib/editor-state.ts`.

```ts
EditorStateV1 {
  version: 1
  clipId: string
  updatedAt: string          // ISO timestamp

  trim: {
    start: number            // seconds, default 0
    end: number              // seconds, default clip.duration
  }

  metadata: {
    title: string
    aspectRatio?: string     // "9:16" | "1:1" | "16:9"
  }

  captions: {
    words: Word[]
    style: CaptionStyle
    templateId: string | null
  }

  overlays: {
    images: VideoOverlayImage[]
    texts: VideoOverlayText[]   // Phase 1.3
  }

  audio: {
    musicTrack?: {
      assetId: string
      name: string
      url: string              // blob until Phase 3, then storageKey
      volume: number           // 0–1
    }
    ducking: boolean
  }
}
```

**Not in v1:** b-roll video layers, effect filters, transitions, translation, AI voice.

---

## Sidebar tab roadmap

| Tab | Phase 1 UI | Phase 2 backend | Phase 4 v2 |
|-----|------------|-----------------|------------|
| Templates | ✅ Done | — | — |
| Style | ✅ Done | Render reads style | — |
| Captions | ✅ Done | Render burns ASS | Translation |
| Uploads | ✅ Done | Storage keys | — |
| Text | Build | Render drawtext | — |
| Audio | Build UI | Render mix audio | Voice enhance |
| Details | Build | Save metadata | — |
| Elements | v2 placeholder | — | Stickers pack |
| B-Roll | v2 placeholder | — | Full feature |
| Effects | v2 placeholder | — | Full feature |
| Transitions | v2 placeholder | — | Full feature |

---

## Processing pipeline improvements (parallel track)

Can run alongside Phase 1–2 without blocking editor UI.

| Task | Why | When |
|------|-----|------|
| YouTube segment download resilience | ffmpeg 187 failures kill whole job | ASAP |
| Grid layout cropping fixes | Quality differentiator | Phase 1–2 |
| Hook score in clip detection prompt | Market fit — retention | Phase 2 |
| Title/caption matching | User trust | Phase 2 |

---

## Milestones & success criteria

| Milestone | Criteria | Target |
|-----------|----------|--------|
| **M0 — Contract** | `EditorStateV1` types + mock export | Week 1 |
| **M1 — Editor UI v1** | Trim, undo, text, audio, per-clip state | Week 3 |
| **M2 — v1 freeze** | Schema signed off, no more breaking changes | End Week 3 |
| **M3 — Persist + Export** | Save/load + rendered MP4 download | Week 5 |
| **M4 — Storage** | Assets in R2, cross-device | Week 6 |
| **M5 — v2 features** | Bulk edit, translation UI | Week 8+ |

---

## Immediate next steps (this week)

1. **Implement per-clip state** in `editorStore.ts` (stop global overlay bleed)
2. **Wire Export mock** in `EditorNavbar.tsx` using `buildEditorStateV1()`
3. **Start trim UI** on `Timeline.tsx` video track
4. **Start undo/redo** snapshot stack in store

Do **not** start backend migration or FFmpeg render until M1 checklist is complete.

---

## File map (new / modified)

```
web_clipsai/
  lib/
    editor-state.ts          ← NEW: v1 contract + builder
  store/
    editorStore.ts           ← MODIFY: per-clip, trim, undo, text, audio
  components/editor/
    TextTab.tsx              ← NEW
    AudioTab.tsx             ← NEW
    DetailsTab.tsx           ← NEW
    EditorNavbar.tsx         ← MODIFY: export mock, undo/redo
    Timeline.tsx             ← MODIFY: trim handles, text track
    VideoPlayer.tsx          ← MODIFY: trim bounds, text overlays
    editor/[id]/page.tsx     ← MODIFY: register new tabs

api_clipsai/                 ← Phase 2 only
  app/services/render.py
  app/tasks/render.py
  alembic/versions/xxx_editor_state.py
```
