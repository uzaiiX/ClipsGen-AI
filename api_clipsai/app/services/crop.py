"""Smart crop service with stable tracking, dual stack, and blur-preserve modes."""

from collections import deque
from pathlib import Path
import subprocess
from typing import Any

import cv2
import numpy as np
from moviepy import VideoFileClip
from ultralytics import YOLO  # type: ignore[import-untyped]

from app.config import settings

SUPPORTED_ASPECT_RATIOS: dict[str, tuple[int, int]] = {
    "9:16": (9, 16),
    "1:1": (1, 1),
    "4:3": (4, 3),
    "16:9": (16, 9),
}

PIPELINE_ASPECT_RATIOS: frozenset[str] = frozenset((*SUPPORTED_ASPECT_RATIOS.keys(), "original"))

_yolo_model: YOLO | None = None


def _get_model() -> YOLO:
    global _yolo_model
    if _yolo_model is None:
        _yolo_model = YOLO(settings.yolo_model)
    return _yolo_model


def _run_ffmpeg(command: list[str]) -> None:
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(
            f"FFmpeg exited with code {result.returncode}.\nSTDERR: {result.stderr}"
        )


def _original_copy_cmd(inp: Path, out: Path) -> list[str]:
    return [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(inp),
        "-c", "copy",
        str(out),
    ]


class CFG:
    moving_avg_window: int = settings.yolo_moving_avg_window
    ema_alpha: float = settings.yolo_smoothing_alpha
    deadzone_px: float = settings.yolo_deadzone_px
    max_pan_speed_px_sec: float = settings.yolo_max_pan_speed_px_sec
    max_pan_accel_px_sec2: float = settings.yolo_max_pan_accel_px_sec2
    crop_margin_ratio: float = settings.yolo_crop_margin_ratio
    gaussian_sigma: float = settings.yolo_blur_sigma
    min_subject_conf: float = settings.yolo_min_subject_conf
    min_subject_area_ratio: float = settings.yolo_min_subject_area_ratio
    dual_min_stable_frames: int = settings.yolo_dual_min_stable_frames
    dual_min_spread_ratio: float = settings.yolo_dual_min_spread_ratio
    dual_max_spread_ratio: float = settings.yolo_dual_max_spread_ratio
    stack_padding_ratio: float = settings.yolo_stack_padding_ratio
    preserve_hysteresis_frames: int = settings.yolo_preserve_hysteresis_frames


class SmoothAxis:
    def __init__(
        self,
        initial: float,
        fps: float,
        window: int,
        ema_alpha: float,
        deadzone: float,
        max_speed: float,
        max_accel: float,
    ):
        self.current = initial
        self.fps = max(fps, 1.0)
        self.history = deque(maxlen=window)
        self.ema: float | None = None
        self.ema_alpha = ema_alpha
        self.deadzone = deadzone
        self.max_speed = max_speed
        self.max_accel = max_accel
        self.velocity = 0.0

    def update(self, raw_value: float) -> float:
        self.history.append(raw_value)
        moving_avg = float(np.mean(self.history))
        if self.ema is None:
            self.ema = moving_avg
        else:
            self.ema = self.ema_alpha * moving_avg + (1.0 - self.ema_alpha) * self.ema
        delta = self.ema - self.current
        if abs(delta) < self.deadzone:
            desired_velocity = 0.0
        else:
            desired_velocity = float(np.clip(delta * 2.1, -self.max_speed, self.max_speed))

        max_velocity_step = self.max_accel / self.fps
        velocity_delta = desired_velocity - self.velocity
        velocity_delta = float(np.clip(velocity_delta, -max_velocity_step, max_velocity_step))
        self.velocity += velocity_delta

        max_position_step = self.max_speed / self.fps
        self.current += float(np.clip(self.velocity / self.fps, -max_position_step, max_position_step))
        return self.current


class StableTargetSelector:
    def __init__(self, frame_w: int):
        self.frame_w = frame_w
        self.prev_track_id: int | None = None

    def select(self, boxes: np.ndarray, confs: np.ndarray, ids: np.ndarray) -> tuple[int, float]:
        centers = (boxes[:, 0] + boxes[:, 2]) / 2.0
        areas = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])

        if self.prev_track_id is not None:
            same_id = np.where(ids == self.prev_track_id)[0]
            if same_id.size > 0:
                idx = int(same_id[0])
                return idx, float(areas[idx])

        center_prior = 1.0 - (np.abs(centers - (self.frame_w / 2.0)) / (self.frame_w / 2.0))
        area_norm = areas / max(float(np.max(areas)), 1.0)
        score = (area_norm * 0.40) + (confs * 0.45) + (center_prior * 0.15)
        idx = int(np.argmax(score))
        return idx, float(areas[idx])

    def remember(self, ids: np.ndarray, idx: int) -> None:
        candidate = int(ids[idx])
        self.prev_track_id = candidate if candidate >= 0 else None


class MotionCropper:
    def __init__(self, frame_w: int, crop_w: int, fps: float):
        self.frame_w = frame_w
        self.crop_w = crop_w
        self.selector = StableTargetSelector(frame_w)
        self.axis = SmoothAxis(
            initial=frame_w / 2.0,
            fps=fps,
            window=CFG.moving_avg_window,
            ema_alpha=CFG.ema_alpha,
            deadzone=CFG.deadzone_px,
            max_speed=CFG.max_pan_speed_px_sec,
            max_accel=CFG.max_pan_accel_px_sec2,
        )

    def center_crop_x(self) -> int:
        raw_x = self.axis.current - (self.crop_w / 2.0)
        return int(max(0, min(raw_x, self.frame_w - self.crop_w)))

    def update(self, boxes: np.ndarray, confs: np.ndarray, ids: np.ndarray) -> tuple[int, str, float]:
        if boxes.shape[0] == 0:
            self.selector.prev_track_id = None
            self.axis.update(self.frame_w / 2.0)
            return self.center_crop_x(), "NO DETECTION", 0.0

        idx, area = self.selector.select(boxes, confs, ids)
        cx = float((boxes[idx][0] + boxes[idx][2]) / 2.0)
        self.selector.remember(ids, idx)
        self.axis.update(cx)
        status = f"TRACK"
        return self.center_crop_x(), status, area


class TrackStability:
    def __init__(self):
        self.seen_frames: dict[int, int] = {}

    def update(self, ids: np.ndarray) -> None:
        current_ids = {int(i) for i in ids.tolist() if int(i) >= 0}
        for track_id in list(self.seen_frames.keys()):
            if track_id in current_ids:
                self.seen_frames[track_id] += 1
            else:
                self.seen_frames[track_id] = max(0, self.seen_frames[track_id] - 1)
                if self.seen_frames[track_id] == 0:
                    del self.seen_frames[track_id]
        for track_id in current_ids:
            if track_id not in self.seen_frames:
                self.seen_frames[track_id] = 1

    def stable(self, track_id: int) -> bool:
        return self.seen_frames.get(track_id, 0) >= CFG.dual_min_stable_frames


def extract_boxes(result: Any) -> tuple[Any, Any, Any]:
    import numpy as np
    if result is None or result.boxes is None or result.boxes.xyxy is None or result.boxes.xyxy.numel() == 0:
        return (
            np.empty((0, 4), dtype=np.float32),
            np.empty((0,), dtype=np.float32),
            np.empty((0,), dtype=np.int32),
        )
    boxes = result.boxes.xyxy.cpu().numpy()
    confs = result.boxes.conf.cpu().numpy() if result.boxes.conf is not None else np.ones((boxes.shape[0],))
    if result.boxes.id is not None:
        ids = result.boxes.id.int().cpu().numpy()
    else:
        ids = np.full((boxes.shape[0],), -1, dtype=np.int32)
    mask = confs >= CFG.min_subject_conf
    return boxes[mask], confs[mask], ids[mask]


def make_blurred_vertical(frame: np.ndarray, target_w: int, target_h: int) -> np.ndarray:
    src_h, src_w = frame.shape[:2]
    scale = min(target_w / src_w, target_h / src_h)
    fg_w = max(2, int(src_w * scale))
    fg_h = max(2, int(src_h * scale))
    fg = cv2.resize(frame, (fg_w, fg_h), interpolation=cv2.INTER_AREA)
    bg = cv2.resize(frame, (target_w, target_h), interpolation=cv2.INTER_LINEAR)
    bg = cv2.GaussianBlur(bg, (0, 0), sigmaX=CFG.gaussian_sigma, sigmaY=CFG.gaussian_sigma)
    out = bg.copy()
    x_off = (target_w - fg_w) // 2
    y_off = (target_h - fg_h) // 2
    out[y_off:y_off + fg_h, x_off:x_off + fg_w] = fg
    return out


def clip_box(box: np.ndarray, frame_w: int, frame_h: int) -> tuple[int, int, int, int]:
    x1 = int(max(0, min(box[0], frame_w - 1)))
    y1 = int(max(0, min(box[1], frame_h - 1)))
    x2 = int(max(x1 + 1, min(box[2], frame_w)))
    y2 = int(max(y1 + 1, min(box[3], frame_h)))
    return x1, y1, x2, y2


def stack_two_people(frame: np.ndarray, top_box: np.ndarray, bottom_box: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    frame_h, frame_w = frame.shape[:2]
    panel_h = out_h // 2
    panel_ratio = out_w / max(panel_h, 1)

    def build_panel(box: np.ndarray) -> np.ndarray:
        x1, y1, x2, y2 = clip_box(box, frame_w, frame_h)
        bw = x2 - x1
        bh = y2 - y1
        cx = (x1 + x2) / 2.0
        cy = (y1 + y2) / 2.0
        padded_w = bw * (1.0 + CFG.stack_padding_ratio)
        padded_h = bh * (1.0 + CFG.stack_padding_ratio)

        crop_w = max(padded_w, padded_h * panel_ratio)
        crop_h = crop_w / panel_ratio
        crop_w = min(crop_w, frame_w)
        crop_h = min(crop_h, frame_h)

        sx1 = int(max(0, min(cx - crop_w / 2, frame_w - crop_w)))
        sy1 = int(max(0, min(cy - crop_h / 2, frame_h - crop_h)))
        sx2 = int(sx1 + crop_w)
        sy2 = int(sy1 + crop_h)

        patch = frame[sy1:sy2, sx1:sx2]
        return cv2.resize(patch, (out_w, panel_h), interpolation=cv2.INTER_LINEAR)

    top_panel = build_panel(top_box)
    bottom_panel = build_panel(bottom_box)
    return np.vstack([top_panel, bottom_panel])


def smart_crop_clip(
    input_path: Path,
    output_path: Path,
    aspect_ratio: str,
) -> dict[str, Any]:
    if aspect_ratio == "original":
        _run_ffmpeg(_original_copy_cmd(input_path, output_path))
        clip_tmp = VideoFileClip(str(input_path))
        ow, oh = clip_tmp.size
        clip_tmp.close()
        return {"crop_w": ow, "crop_h": oh, "crop_x": 0, "crop_y": 0, "subject_detections": 0, "method": "original"}

    if aspect_ratio not in SUPPORTED_ASPECT_RATIOS:
        raise ValueError(f"Unsupported aspect ratio '{aspect_ratio}'. Choose from: {list(SUPPORTED_ASPECT_RATIOS)}")

    ar_w, ar_h = SUPPORTED_ASPECT_RATIOS[aspect_ratio]
    
    model = _get_model()
    
    clip = VideoFileClip(str(input_path))
    width, height = clip.size
    fps = clip.fps
    
    target_ratio = ar_w / ar_h
    out_h = height
    out_w = int(out_h * target_ratio)
    out_w -= out_w % 2
    
    crop_w = min(out_w, width)
    crop_w -= crop_w % 2

    cropper = MotionCropper(frame_w=width, crop_w=crop_w, fps=fps)
    stability = TrackStability()

    state = {
        "detect_count": 0,
        "preserve_counter": 0,
        "first_crop_x": 0,
        "frame_idx": 0,
        "last_results": None,
        "mode_hits": {"TRACK_CROP": 0, "DUAL_STACK": 0, "BLUR_PRESERVE": 0}
    }
    frame_area = float(width * height)

    device = settings.yolo_device
    if device == "auto":
        import torch
        if torch.cuda.is_available():
            device = "cuda"
        elif torch.backends.mps.is_available():
            device = "mps"
        else:
            device = "cpu"

    # ── Temporal Sampling Setup ──────────────────────────────────────────────
    sample_interval = max(1, int(fps / settings.yolo_sample_rate))

    def process_frame(frame: Any) -> Any:
        import numpy as np
        
        # Only run YOLO tracking at the sampled interval
        if state["frame_idx"] % sample_interval == 0:
            result = model.track(frame, persist=True, classes=0, verbose=False, device=device)[0]
            boxes, confs, ids = extract_boxes(result)
            state["last_results"] = (boxes, confs, ids)
        else:
            # Reuse last detection results for intermediate frames
            boxes, confs, ids = state["last_results"] if state["last_results"] is not None else extract_boxes(None)

        state["frame_idx"] += 1
        stability.update(ids)

        start_x, track_status, selected_area = cropper.update(boxes, confs, ids)
        if boxes.shape[0] > 0:
            state["detect_count"] += 1
            if state["first_crop_x"] == 0 and state["detect_count"] == 1:
                state["first_crop_x"] = start_x

        selected_area_ratio = selected_area / max(frame_area, 1.0)

        dual_mode = False
        dual_indices: list[int] = []
        if boxes.shape[0] >= 2 and np.any(ids >= 0):
            stable_candidates = [i for i in range(boxes.shape[0]) if ids[i] >= 0 and stability.stable(int(ids[i]))]
            if len(stable_candidates) >= 2:
                centers_x = [float((boxes[i][0] + boxes[i][2]) / 2.0) for i in stable_candidates]
                best_pair = None
                best_spread = -1.0
                for i in range(len(stable_candidates)):
                    for j in range(i + 1, len(stable_candidates)):
                        spread = abs(centers_x[i] - centers_x[j]) / max(width, 1)
                        if spread > best_spread:
                            best_spread = spread
                            best_pair = (stable_candidates[i], stable_candidates[j])
                if best_pair is not None and CFG.dual_min_spread_ratio <= best_spread <= CFG.dual_max_spread_ratio:
                    dual_mode = True
                    dual_indices = [best_pair[0], best_pair[1]]

        should_preserve = boxes.shape[0] == 0 or selected_area_ratio < CFG.min_subject_area_ratio
        if should_preserve:
            state["preserve_counter"] += 1
        else:
            state["preserve_counter"] = max(0, state["preserve_counter"] - 2)

        if crop_w >= width:
            framed = make_blurred_vertical(frame, out_w, out_h)
            state["mode_hits"]["BLUR_PRESERVE"] += 1
        elif dual_mode and ar_h > ar_w:
            pair = sorted(dual_indices, key=lambda idx: (boxes[idx][1] + boxes[idx][3]) / 2.0)
            framed = stack_two_people(frame, boxes[pair[0]], boxes[pair[1]], out_w, out_h)
            state["mode_hits"]["DUAL_STACK"] += 1
        elif state["preserve_counter"] >= CFG.preserve_hysteresis_frames:
            framed = make_blurred_vertical(frame, out_w, out_h)
            state["mode_hits"]["BLUR_PRESERVE"] += 1
        else:
            end_x = start_x + crop_w
            cropped = frame[:, start_x:end_x]
            framed = cv2.resize(cropped, (out_w, out_h), interpolation=cv2.INTER_LINEAR)
            state["mode_hits"]["TRACK_CROP"] += 1

        return framed

    final_clip = clip.image_transform(process_frame)
    final_clip.write_videofile(
        str(output_path),
        codec="libx264",
        audio_codec="aac",
        preset="ultrafast",
        threads=4,
        logger=None,
    )
    
    final_clip.close()
    clip.close()

    mh = state["mode_hits"]
    if mh["DUAL_STACK"] > mh["TRACK_CROP"] and mh["DUAL_STACK"] >= mh["BLUR_PRESERVE"]:
        method = "dual_stack"
    elif mh["BLUR_PRESERVE"] > mh["TRACK_CROP"]:
        method = "blur_preserve"
    else:
        method = "track"

    return {
        "crop_w": out_w,
        "crop_h": out_h,
        "crop_x": state["first_crop_x"],
        "crop_y": 0,
        "subject_detections": state["detect_count"],
        "method": method,
    }
