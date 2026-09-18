"""
Full async video processing pipeline.

Execution order:
    transcribe → detect_clips → export → crop → thumbnail → notify

Progress is broadcast to Redis pub/sub (channel: job:{job_id}:progress) so the
WebSocket endpoint can forward live updates to the connected frontend client.
"""

import json
import uuid
from datetime import datetime, timezone

import redis as _redis_sync

from app.celery_app import celery_app
from app.config import settings
from app.database import SessionLocal
from app.models.db_models import Clip, Job, User
from app.services import detect_clips as detect_clips_svc
from app.services import export as export_svc
from app.services import transcribe as transcribe_svc
from app.services import youtube as youtube_svc
from app.services import youtube_export as youtube_export_svc
from app.services.crop import PIPELINE_ASPECT_RATIOS, smart_crop_clip
from app.services.email import send_clips_ready_email
from app.services.thumbnail import extract_thumbnail
from app.utils.job import job_manager


# ── Redis pub/sub helper ──────────────────────────────────────────────────────

_redis_client = None


def _get_redis():
    global _redis_client
    if _redis_client is None:
        _redis_client = _redis_sync.from_url(settings.redis_url, decode_responses=True)
    return _redis_client


def _publish(job_id: str, step: str, progress: int, message: str, status: str = "processing") -> None:
    """Broadcast a progress update to the Redis pub/sub channel for this job."""
    try:
        _get_redis().publish(
            f"job:{job_id}:progress",
            json.dumps({
                "status": status,
                "step": step,
                "progress": progress,
                "message": message,
            }),
        )
    except Exception:
        pass  # Never fail the pipeline because Redis pub/sub failed


# ── DB helper ─────────────────────────────────────────────────────────────────


def _db_update(db, job_id: str, **kwargs) -> None:
    """
    Update fields on the Job row and commit.
    Rolls back on error so the session stays usable for subsequent calls.
    """
    try:
        job = db.query(Job).filter(Job.id == job_id).first()
        if job is None:
            return
        for key, value in kwargs.items():
            setattr(job, key, value)
        job.updated_at = datetime.now(timezone.utc)
        db.commit()
    except Exception:
        db.rollback()
        raise


# ── Pipeline task ─────────────────────────────────────────────────────────────


@celery_app.task(
    bind=True,
    name="tasks.process_youtube_pipeline",
    max_retries=0,
    acks_late=True,
)
def process_youtube_pipeline(self, job_id: str, youtube_url: str, aspect_ratio: str = "9:16", language: str = "auto", target_clips_range: str = "3 to 8") -> dict:
    """
    Run the full YouTube pipeline:
        1. Check captions availability
        2. If captions: Pipeline A (VTT parser + parallel clip DL/transcribe)
        3. If no captions: Pipeline B (audio DL + full transcribe + parallel clip DL)
        4. YOLO crop
        5. Download YouTube thumbnail
        6. Notify
    """
    db = SessionLocal()
    try:
        # ── Step 1: Check info ────────────────────────────────────────────────
        _db_update(db, job_id, status="processing", current_step="checking", progress=2, error=None)
        _publish(job_id, "checking", 2, "Checking YouTube video…")
        
        info = youtube_svc.get_video_info(youtube_url)
        has_captions = info["has_auto_captions"] or info["has_manual_captions"]
        caption_lang = info.get("caption_lang", "en")
        video_id = info["id"]
        
        # ── Step 2: Handle Captions / Transcription ──────────────────────────
        flow = "audio"
        transcript_data = None
        if has_captions:
            _db_update(db, job_id, current_step="downloading_captions", progress=5)
            _publish(job_id, "downloading_captions", 5, f"Fetching {caption_lang} captions from YouTube…")
            try:
                vtt_path = youtube_svc.download_captions(youtube_url, job_id, caption_lang)
                parsed = youtube_svc.parse_vtt_to_transcript(vtt_path, info["duration"])
                if parsed.get("word_count", 0) > 0:
                    flow = "captions"
                    transcript_data = parsed
            except Exception:
                transcript_data = None

        if flow == "captions" and transcript_data:
            transcript_path = job_manager.transcript_path(job_id)
            with open(transcript_path, "w", encoding="utf-8") as f:
                json.dump(transcript_data, f, indent=2, ensure_ascii=False)
                
            _db_update(
                db, job_id,
                status="transcribed",
                current_step="detecting_clips",
                progress=25,
                language=caption_lang,
                word_count=transcript_data["word_count"],
                video_duration=info["duration"],
            )
            _publish(job_id, "detecting_clips", 25, "Finding the most viral moments with AI…")
        else:
            _db_update(db, job_id, current_step="downloading_audio", progress=5)
            _publish(job_id, "downloading_audio", 5, "Downloading audio for transcription…")
            
            audio_path = youtube_svc.download_audio(youtube_url, job_id)
            
            _db_update(db, job_id, current_step="transcribing", progress=15)
            _publish(job_id, "transcribing", 15, "Transcribing with AssemblyAI (audio only)…")
            
            # This calls the refactored transcribe_file and saves transcript.json
            result = transcribe_svc.transcribe_file(audio_path, language)
            
            # Manually save to transcript.json as transcribe_file doesn't do it
            transcript_path = job_manager.transcript_path(job_id)
            with open(transcript_path, "w", encoding="utf-8") as f:
                json.dump(result, f, indent=2, ensure_ascii=False)
            
            # Delete audio
            if audio_path.exists():
                audio_path.unlink()
                
            _db_update(
                db, job_id,
                status="transcribed",
                current_step="detecting_clips",
                progress=40,
                language=result["language"],
                word_count=result["word_count"],
                video_duration=result["duration"],
            )
            _publish(job_id, "detecting_clips", 40, "Finding the most viral moments with AI…")

        # ── Step 3: Detect clips ──────────────────────────────────────────────
        clips = detect_clips_svc.detect_clips(job_id, target_clips_range)
        
        _db_update(
            db, job_id,
            status="clips_detected",
            current_step="exporting",
            progress=55,
            clips_count=len(clips),
        )
        _publish(job_id, "exporting", 55, f"Detected {len(clips)} clips — downloading from YouTube…")

        # ── Step 4: Export (YouTube partial downloads) ────────────────────────
        exported = youtube_export_svc.export_youtube_clips(job_id, youtube_url, flow)
        
        _db_update(db, job_id, status="exported", current_step="cropping", progress=75)
        _publish(job_id, "cropping", 75, "Smart-cropping clips with YOLO subject tracking…")

        # ── Step 5: YOLO crop ─────────────────────────────────────────────────
        # (Same as process_video_pipeline logic)
        import concurrent.futures
        if aspect_ratio not in PIPELINE_ASPECT_RATIOS:
            aspect_ratio = "9:16"
            
        output_dir = job_manager.output_dir(job_id)
        cropped_dir = job_manager.cropped_dir(job_id)
        cropped_dir.mkdir(parents=True, exist_ok=True)
        
        ratio_slug = aspect_ratio.replace(":", "x")
        cropped_list: list[dict] = []
        
        from pathlib import Path
        def crop_worker(exp_clip):
            idx = exp_clip["index"]
            clip_path = Path(exp_clip["path"])
            stem = clip_path.stem
            out_filename = f"{stem}_{ratio_slug}.mp4"
            out_path = cropped_dir / out_filename
            meta = smart_crop_clip(input_path=clip_path, output_path=out_path, aspect_ratio=aspect_ratio)
            return {"index": idx, "filename": out_filename, "path": str(out_path), **meta}

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            future_to_clip = {
                executor.submit(crop_worker, exp_clip): exp_clip["index"] 
                for exp_clip in exported
            }
            completed_count = 0
            for future in concurrent.futures.as_completed(future_to_clip):
                result = future.result()
                cropped_list.append(result)
                completed_count += 1
                progress = 75 + int((completed_count / max(len(exported), 1)) * 15)
                _db_update(db, job_id, progress=progress)
                _publish(job_id, "cropping", progress, f"Finished cropping {completed_count} of {len(exported)} clips…")

        cropped_list.sort(key=lambda x: x["index"])

        # ── Step 6: YouTube Thumbnail ─────────────────────────────────────────
        _publish(job_id, "finalizing", 92, "Fetching YouTube thumbnail and wrapping up…")
        thumb_path = job_manager.job_dir(job_id) / "thumbnail.jpg"
        youtube_svc.download_thumbnail(video_id, thumb_path)

        # ── Step 7: Persist clips & Notify ────────────────────────────────────
        exported_map = {e["index"]: e for e in exported}
        cropped_map = {c["index"]: c for c in cropped_list}

        for clip_idx in range(1, len(exported) + 1):
            exp = exported_map.get(clip_idx, {})
            crop = cropped_map.get(clip_idx, {})
            db_clip = Clip(
                id=str(uuid.uuid4()), job_id=job_id, index=clip_idx,
                title=exp.get("title"), start_time=exp.get("start_time"), end_time=exp.get("end_time"),
                duration=exp.get("duration"), video_filename=exp.get("filename"), video_path=exp.get("path"),
                captions_filename=exp.get("captions_filename"), captions_path=exp.get("captions_path"),
                captions_count=exp.get("captions_count", 0), cropped_filename=crop.get("filename"),
                cropped_path=crop.get("path"), subject_detections=crop.get("subject_detections"),
                crop_method=crop.get("method"), crop_w=crop.get("crop_w"), crop_h=crop.get("crop_h"),
            )
            db.add(db_clip)

        from app.services import storage as r2
        r2.sync_job_outputs(job_id, job_manager.job_dir(job_id))

        _db_update(
            db, job_id, status="completed", current_step=None, progress=100,
            clips_count=len(exported), completed_at=datetime.now(timezone.utc),
        )
        db.commit()
        _publish(job_id, "completed", 100, f"Done! {len(exported)} clips are ready.", status="completed")

        job_row = db.query(Job).filter(Job.id == job_id).first()
        if job_row and job_row.user_id:
            user = db.query(User).filter(User.id == job_row.user_id).first()
            if user and user.email:
                send_clips_ready_email(
                    to_email=user.email, user_name=user.name, job_id=job_id,
                    clips_count=len(exported), frontend_url=settings.frontend_url,
                )

        return {"job_id": job_id, "status": "completed", "clips": len(exported)}

    except Exception as exc:
        try:
            db.rollback()
            db_job = db.query(Job).filter(Job.id == job_id).first()
            if db_job:
                db_job.status = "failed"
                db_job.current_step = None
                db_job.error = youtube_svc.friendly_youtube_error(exc)[:2000]
                db_job.updated_at = datetime.now(timezone.utc)
                db.commit()
        except Exception:
            pass
        fail_msg = youtube_svc.friendly_youtube_error(exc)
        _publish(job_id, "failed", 0, f"Processing failed: {fail_msg[:200]}", status="failed")
        job_manager.set_error(job_id, fail_msg)
        raise
    finally:
        db.close()
def process_video_pipeline(self, job_id: str, aspect_ratio: str = "9:16", language: str = "auto", target_clips_range: str = "3 to 8") -> dict:
    """
    Run the full ClipsAI pipeline:
        1. Transcribe   (WhisperX word-level)
        2. Detect clips (LLM via OpenRouter)
        3. Export clips (FFmpeg trim + captions)
        4. YOLO crop
        5. Extract thumbnail
        6. Send completion email
    """
    db = SessionLocal()
    try:
        # ── Step 1: Transcribe ────────────────────────────────────────────────
        _db_update(db, job_id, status="processing", current_step="transcribing", progress=5, error=None)
        job_manager.update_status(job_id, "transcribing")
        _publish(job_id, "transcribing", 5, "Transcribing your video with WhisperX…")

        result = transcribe_svc.transcribe(job_id, language)

        lang = str(result["language"])
        word_count = int(result["word_count"])
        duration = float(result["duration"])

        _db_update(
            db, job_id,
            status="transcribed",
            current_step="detecting_clips",
            progress=30,
            language=lang,
            word_count=word_count,
            video_duration=duration,
        )
        job_manager.update_status(job_id, "transcribed", {
            "language": lang, "word_count": word_count, "duration": duration,
        })
        _publish(job_id, "detecting_clips", 30, "Finding the most viral moments with AI…")

        # ── Step 2: Detect clips ──────────────────────────────────────────────
        _db_update(db, job_id, current_step="detecting_clips", progress=35)

        clips = detect_clips_svc.detect_clips(job_id, target_clips_range)

        _db_update(
            db, job_id,
            status="clips_detected",
            current_step="exporting",
            progress=50,
            clips_count=len(clips),
        )
        job_manager.update_status(job_id, "clips_detected", {"clips_count": len(clips)})
        _publish(job_id, "exporting", 50, f"Detected {len(clips)} clips — exporting with FFmpeg…")

        # ── Step 3: Export clips ──────────────────────────────────────────────
        _db_update(db, job_id, current_step="exporting", progress=55)

        exported = export_svc.export_clips(job_id)

        _db_update(db, job_id, status="exported", current_step="cropping", progress=70)
        job_manager.update_status(job_id, "exported", {"exported_clips": len(exported)})
        _publish(job_id, "cropping", 70, "Smart-cropping clips with YOLO subject tracking…")

        # ── Step 4: YOLO crop ─────────────────────────────────────────────────
        _db_update(db, job_id, current_step="cropping", progress=75)

        if aspect_ratio not in PIPELINE_ASPECT_RATIOS:
            aspect_ratio = "9:16"

        output_dir = job_manager.output_dir(job_id)
        cropped_dir = job_manager.cropped_dir(job_id)
        cropped_dir.mkdir(parents=True, exist_ok=True)

        import concurrent.futures
        from pathlib import Path

        ratio_slug = aspect_ratio.replace(":", "x")
        cropped_list: list[dict] = []

        _publish(job_id, "cropping", 75, f"Cropping {len(exported)} clips in parallel…")

        def crop_worker(exp_clip):
            idx = exp_clip["index"]
            clip_path = Path(exp_clip["path"])
            stem = clip_path.stem
            out_filename = f"{stem}_{ratio_slug}.mp4"
            out_path = cropped_dir / out_filename

            meta = smart_crop_clip(
                input_path=clip_path,
                output_path=out_path,
                aspect_ratio=aspect_ratio,
            )
            return {"index": idx, "filename": out_filename, "path": str(out_path), **meta}

        # Use ThreadPoolExecutor to process clips in parallel.
        # 4 threads is a good balance for MacBook Air (8 cores).
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            future_to_clip = {
                executor.submit(crop_worker, exp_clip): exp_clip["index"] 
                for exp_clip in exported
            }
            
            completed_count = 0
            for future in concurrent.futures.as_completed(future_to_clip):
                result = future.result()
                cropped_list.append(result)
                completed_count += 1
                
                # Update progress
                progress = 75 + int((completed_count / max(len(exported), 1)) * 15)
                _db_update(db, job_id, progress=progress)
                _publish(job_id, "cropping", progress, f"Finished cropping {completed_count} of {len(exported)} clips…")

        # Sort back by index to maintain order
        cropped_list.sort(key=lambda x: x["index"])

        job_manager.update_status(job_id, "cropped", {
            "cropped_clips": len(cropped_list), "aspect_ratio": aspect_ratio,
        })

        # ── Step 5: Extract thumbnail ─────────────────────────────────────────
        _publish(job_id, "finalizing", 92, "Extracting thumbnail and wrapping up…")
        original_video = job_manager.video_path(job_id)

        if original_video.exists():
            thumb_path = job_manager.job_dir(job_id) / "thumbnail.jpg"
            extract_thumbnail(original_video, thumb_path)

        # ── Persist clips to DB ───────────────────────────────────────────────
        exported_map = {e["index"]: e for e in exported}
        cropped_map = {c["index"]: c for c in cropped_list}

        for clip_idx in range(1, len(exported) + 1):
            exp = exported_map.get(clip_idx, {})
            crop = cropped_map.get(clip_idx, {})

            db_clip = Clip(
                id=str(uuid.uuid4()),
                job_id=job_id,
                index=clip_idx,
                title=exp.get("title"),
                start_time=exp.get("start_time"),
                end_time=exp.get("end_time"),
                duration=exp.get("duration"),
                video_filename=exp.get("filename"),
                video_path=exp.get("path"),
                captions_filename=exp.get("captions_filename"),
                captions_path=exp.get("captions_path"),
                captions_count=exp.get("captions_count", 0),
                cropped_filename=crop.get("filename"),
                cropped_path=crop.get("path"),
                subject_detections=crop.get("subject_detections"),
                crop_method=crop.get("method"),
                crop_w=crop.get("crop_w"),
                crop_h=crop.get("crop_h"),
            )
            db.add(db_clip)

        from app.services import storage as r2
        r2.sync_job_outputs(job_id, job_manager.job_dir(job_id))

        _db_update(
            db, job_id,
            status="completed",
            current_step=None,
            progress=100,
            clips_count=len(exported),
            completed_at=datetime.now(timezone.utc),
        )
        db.commit()
        _publish(job_id, "completed", 100, f"Done! {len(exported)} clips are ready.", status="completed")

        # ── Step 6: Delete original video + send email ────────────────────────
        if original_video.exists():
            original_video.unlink()

        # Look up user email for notification
        job_row = db.query(Job).filter(Job.id == job_id).first()
        if job_row and job_row.user_id:
            user = db.query(User).filter(User.id == job_row.user_id).first()
            if user and user.email:
                send_clips_ready_email(
                    to_email=user.email,
                    user_name=user.name,
                    job_id=job_id,
                    clips_count=len(exported),
                    frontend_url=settings.frontend_url,
                )

        return {"job_id": job_id, "status": "completed", "clips": len(exported)}

    except Exception as exc:
        try:
            db.rollback()
            db_job = db.query(Job).filter(Job.id == job_id).first()
            if db_job:
                db_job.status = "failed"
                db_job.current_step = None
                db_job.error = str(exc)[:2000]
                db_job.updated_at = datetime.now(timezone.utc)
                db.commit()
        except Exception:
            pass
        _publish(job_id, "failed", 0, f"Processing failed: {str(exc)[:200]}", status="failed")
        job_manager.set_error(job_id, str(exc))
        raise

    finally:
        db.close()
