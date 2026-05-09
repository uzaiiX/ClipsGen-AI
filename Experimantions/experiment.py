"""
Clips AI Simple Experiment
==========================
This script demonstrates the core features of Clips AI:
1. Transcribing a video using WhisperX
2. Finding clips from the transcription
3. Creating physical clip files with ffmpeg/MediaEditor
4. Resizing each generated clip (instead of the entire video) to (9:16)

Requirements:
- Python 3.8+
- ffmpeg installed
- libmagic installed
- For resizing: HuggingFace token for Pyannote
"""

import json
import os
import subprocess
import tempfile
from pathlib import Path

from clipsai import Transcriber, ClipFinder, resize
from clipsai.media.audiovideo_file import AudioVideoFile
from clipsai.media.editor import MediaEditor


def transcribe_video(video_path):
    """
    Transcribe a video file using WhisperX.
    
    Args:
        video_path (str): Absolute path to the video file
        
    Returns:
        Transcription object with word-level, character-level, and sentence-level timestamps
    """
    print(f"\n{'='*60}")
    print("STEP 1: Transcribing Video")
    print(f"{'='*60}")
    print(f"Video path: {video_path}")
    
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video file not found: {video_path}")
    
    transcriber = Transcriber()
    print("Starting transcription... This may take a while depending on video length.")
    transcription = transcriber.transcribe(audio_file_path=video_path)
    
    print("✓ Transcription completed and ready for clip detection.")
    
    return transcription


def export_transcription_json(transcription, output_path: Path) -> None:
    """
    Persist transcription metadata, sentences, and word-level timestamps.
    """
    ensure_directory(output_path.parent)
    payload = {
        "text": transcription.text,
        "language": transcription.language,
        "created_time": str(transcription.created_time),
        "words": transcription.get_word_info(),
        "sentences": transcription.get_sentence_info(),
        "characters": transcription.get_char_info(),
    }
    with output_path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2)
    print(f"✓ Stored transcription JSON at {output_path}")


def ensure_directory(path: Path) -> None:
    """
    Create directory if missing.
    """
    path.mkdir(parents=True, exist_ok=True)


def create_clip_files(video_path: str, clips, output_dir: Path):
    """
    Trim the original video into discrete clip files using MediaEditor.
    """
    ensure_directory(output_dir)
    media_file = AudioVideoFile(video_path)
    editor = MediaEditor()

    clip_outputs = []
    for idx, clip in enumerate(clips, 1):
        clip_filename = output_dir / f"clip_{idx:02d}.mp4"
        trimmed = editor.trim(
            media_file=media_file,
            start_time=clip.start_time,
            end_time=clip.end_time,
            trimmed_media_file_path=str(clip_filename),
            overwrite=True,
        )
        if trimmed is None:
            print(f"⚠ Failed to trim clip {idx} ({clip.start_time:.2f}-{clip.end_time:.2f}s)")
            continue
        clip_outputs.append((idx, clip_filename))
        print(f"✓ Created clip_{idx:02d}.mp4")
    return clip_outputs


def run_ffmpeg(command: list[str]) -> None:
    """
    Execute ffmpeg command and raise on failure.
    """
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"ffmpeg failed ({result.returncode}).\nSTDOUT: {result.stdout}\nSTDERR: {result.stderr}"
        )


def render_resized_clip(source_path: Path, crops, destination_path: Path) -> bool:
    """
    Apply crop instructions (per segment) to build a vertical clip.
    """
    if not crops or not crops.segments:
        print("⚠ No crop segments detected; skipping resized export.")
        return False

    with tempfile.TemporaryDirectory(prefix="clipsai_resize_") as tmp_dir:
        tmp_dir_path = Path(tmp_dir)
        segment_files = []
        for seg_idx, segment in enumerate(crops.segments, 1):
            start = max(segment.start_time, 0.0)
            duration = max(segment.end_time - segment.start_time, 0.0)
            if duration <= 0.05:
                continue
            seg_output = tmp_dir_path / f"seg_{seg_idx:03d}.mp4"
            filter_expr = f"crop={crops.crop_width}:{crops.crop_height}:{segment.x}:{segment.y}"
            command = [
                "ffmpeg",
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-ss",
                f"{start:.3f}",
                "-t",
                f"{duration:.3f}",
                "-i",
                str(source_path),
                "-vf",
                filter_expr,
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "18",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                str(seg_output),
            ]
            try:
                run_ffmpeg(command)
            except RuntimeError as exc:
                print(f"⚠ Failed segment {seg_idx}: {exc}")
                return False
            segment_files.append(seg_output)

        if not segment_files:
            print("⚠ No valid segments produced for resizing.")
            return False

        concat_list = tmp_dir_path / "segments.txt"
        with concat_list.open("w", encoding="utf-8") as handle:
            for seg_file in segment_files:
                handle.write(f"file '{seg_file}'\n")

        concat_command = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c",
            "copy",
            str(destination_path),
        ]
        try:
            run_ffmpeg(concat_command)
        except RuntimeError as exc:
            print(f"⚠ Failed to concatenate resized segments: {exc}")
            return False

    return True


def save_crops_json(crops, output_path: Path) -> None:
    """
    Store crop segments for later inspection.
    """
    with output_path.open("w", encoding="utf-8") as handle:
        json.dump(crops.to_dict(), handle, indent=2)


def find_clips(transcription):
    """
    Find clips from the transcription using TextTiling algorithm.
    
    Args:
        transcription: Transcription object from transcribe_video()
        
    Returns:
        List of Clip objects with start_time and end_time
    """
    print(f"\n{'='*60}")
    print("STEP 2: Finding Clips")
    print(f"{'='*60}")
    
    clipfinder = ClipFinder()
    print("Analyzing transcription to find coherent clips...")
    clips = clipfinder.find_clips(transcription=transcription)
    
    print(f"✓ Found {len(clips)} clips!")
    print("\nClip Details:")
    for i, clip in enumerate(clips, 1):
        print(f"  Clip {i}:")
        print(f"    Start Time: {clip.start_time:.2f} seconds")
        print(f"    End Time: {clip.end_time:.2f} seconds")
        print(f"    Duration: {clip.end_time - clip.start_time:.2f} seconds")
    
    return clips


def resize_clip_file(clip_idx: int, clip_path: Path, pyannote_token: str, resized_dir: Path):
    """
    Run ClipsAI's resize pipeline against a single clip and emit a vertical video.
    """
    if not pyannote_token:
        print("⚠ Skipping resize phase - Pyannote token not provided.")
        return False

    ensure_directory(resized_dir)
    print(f"\n{'-'*60}")
    print(f"Resizing clip {clip_idx:02d}: {clip_path}")
    print(f"{'-'*60}")

    try:
        crops = resize(
            video_file_path=str(clip_path),
            pyannote_auth_token=pyannote_token,
            aspect_ratio=(9, 16),
        )
    except Exception as exc:  # pylint: disable=broad-except
        print(f"❌ Resize failed for clip {clip_idx:02d}: {exc}")
        return False

    crops_json_path = resized_dir / f"clip_{clip_idx:02d}_crops.json"
    save_crops_json(crops, crops_json_path)

    resized_path = resized_dir / f"clip_{clip_idx:02d}_9x16.mp4"
    success = render_resized_clip(clip_path, crops, resized_path)
    if success:
        print(f"✓ Resized clip saved to {resized_path}")
    else:
        print(f"⚠ Resized video not created for clip {clip_idx:02d}")
    return success


def main():
    """
    Main experiment function demonstrating all Clips AI features.
    """
    print("\n" + "="*60)
    print("CLIPS AI SIMPLE EXPERIMENT")
    print("="*60)
    
    # Configuration - UPDATE THESE PATHS
    VIDEO_PATH = "./video.mp4"  # Update with your video path
    PYANNOTE_TOKEN = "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"  # Optional: Add your HuggingFace token here for resize feature
    CLIPS_DIR = Path("videoClips")
    RESIZED_DIR = CLIPS_DIR / "resized"
    TRANSCRIPTION_PATH = CLIPS_DIR / "transcription.json"
    
    # Check if video path is set
    if VIDEO_PATH == "/Users/mac/Developer/clipsAI/video.mp4":
        print("\n⚠ Please update VIDEO_PATH in the script with your actual video file path")
        print("\nExample usage:")
        print("  1. Set VIDEO_PATH to your video file")
        print("  2. (Optional) Set PYANNOTE_TOKEN for resize feature")
        print("  3. Run: python experiment.py")
        return
    
    try:
        # Step 1: Transcribe the video
        transcription = transcribe_video(VIDEO_PATH)
        export_transcription_json(transcription, TRANSCRIPTION_PATH)
        
        # Step 2: Find clips from transcription
        clips = find_clips(transcription)
        
        # Step 3: Generate discrete clip files
        clip_outputs = create_clip_files(VIDEO_PATH, clips, CLIPS_DIR)
        print(f"Created {len(clip_outputs)} clip file(s) under {CLIPS_DIR}")

        # Step 4: Resize each clip individually (optional)
        resized_count = 0
        for clip_idx, clip_path in clip_outputs:
            if resize_clip_file(clip_idx, clip_path, PYANNOTE_TOKEN, RESIZED_DIR):
                resized_count += 1
        
        print(f"\n{'='*60}")
        print("EXPERIMENT COMPLETED SUCCESSFULLY!")
        print(f"{'='*60}")
        print(f"\nSummary:")
        print(f"  - Transcribed video: {VIDEO_PATH}")
        print(f"  - Found {len(clips)} clips")
        print(f"  - Clip files: {len(clip_outputs)} saved to {CLIPS_DIR}")
        print(
            f"  - Resized clips: {resized_count} (stored in {RESIZED_DIR})"
            if PYANNOTE_TOKEN
            else "  - Resized clips skipped (no token provided)"
        )
        print(f"  - Transcription JSON: {TRANSCRIPTION_PATH}")
        
    except FileNotFoundError as e:
        print(f"\n❌ Error: {e}")
    except Exception as e:
        print(f"\n❌ Unexpected error: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    main()

