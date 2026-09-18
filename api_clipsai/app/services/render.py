"""FFmpeg render of EditorStateV1 onto the source clip.

Produces a trimmed MP4 with burned-in captions, image/text overlays, and optional music.
"""

from __future__ import annotations

import os
import json
import re
import shutil
import subprocess
import tempfile
import urllib.request
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urlparse

from fontTools.ttLib import TTFont
from PIL import ImageFont

from app.models.db_models import Clip
from app.utils.job import job_manager

ProgressFn = Callable[[int, str], None]

_BLOB_PREFIXES = ("blob:", "data:")
# Editor player frame is w-[260px]; used when metadata.previewWidth is missing.
_DEFAULT_PREVIEW_WIDTH = 260.0
_IMAGE_BASE_CSS_PX = 140.0
_DUCK_LEVEL = 0.35
_CAPTION_HOLD = 0.4
# FFmpeg/libass cannot use Google Fonts CSS. Local TTF/OTF only.
_API_FONTS_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
_PUBLIC_FONTS_DIR = Path(__file__).resolve().parents[3] / "web_clipsai" / "public" / "fonts"
_SFNT_MAGICS = (b"\x00\x01\x00\x00", b"true", b"OTTO")


def _run_ffmpeg(command: list[str], env: Optional[dict[str, str]] = None) -> None:
    merged = os.environ.copy()
    if env:
        merged.update(env)
    result = subprocess.run(command, capture_output=True, text=True, check=False, env=merged)
    if result.returncode != 0:
        raise RuntimeError(
            f"ffmpeg exited with code {result.returncode}.\nSTDERR: {result.stderr[-4000:]}"
        )


def _ffprobe_size(path: Path) -> tuple[int, int]:
    result = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "csv=p=0",
            str(path),
        ],
        capture_output=True, text=True, check=False,
    )
    if result.returncode != 0 or not result.stdout.strip():
        raise RuntimeError(f"ffprobe failed for {path}: {result.stderr}")
    parts = result.stdout.strip().split(",")
    return int(parts[0]), int(parts[1])


def _ffprobe_has_audio(path: Path) -> bool:
    result = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "a:0",
            "-show_entries", "stream=codec_type", "-of", "csv=p=0",
            str(path),
        ],
        capture_output=True, text=True, check=False,
    )
    return result.returncode == 0 and bool(result.stdout.strip())


def _css_hex(color: str) -> str:
    if not color:
        return "FFFFFF"
    c = color.strip()
    if c.startswith("rgba") or c.startswith("rgb"):
        nums = re.findall(r"[\d.]+", c)
        if len(nums) >= 3:
            return f"{int(float(nums[0])):02X}{int(float(nums[1])):02X}{int(float(nums[2])):02X}"
        return "FFFFFF"
    named = {
        "white": "FFFFFF", "black": "000000", "red": "FF0000",
        "yellow": "FFFF00", "cyan": "00FFFF", "transparent": "000000",
    }
    if c.lower() in named:
        return named[c.lower()]
    if c.startswith("#"):
        h = c[1:]
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        return h[:6].upper().ljust(6, "0")
    return "FFFFFF"


def _ass_color(css: str, alpha_hex: str = "00") -> str:
    """CSS #RRGGBB -> ASS &HAABBGGRR"""
    h = _css_hex(css)
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha_hex}{b}{g}{r}"


def _ass_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = seconds % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def _escape_ass(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace("{", "\\{")
        .replace("}", "\\}")
        .replace("\n", "\\N")
    )


def _is_sfnt(path: Path) -> bool:
    try:
        with path.open("rb") as f:
            return f.read(4) in _SFNT_MAGICS
    except OSError:
        return False


def _font_search_dirs() -> list[Path]:
    dirs: list[Path] = []
    for d in (_PUBLIC_FONTS_DIR, _API_FONTS_DIR):
        if d.is_dir():
            dirs.append(d)
    return dirs


def _ttf_family(path: Path) -> str:
    try:
        family, _style = ImageFont.truetype(str(path), 16).getname()
        if family:
            return family
    except Exception:
        pass
    return re.sub(r"[-_](Regular|Bold|ExtraBold|Black|Medium)$", "", path.stem, flags=re.I)


def _prepare_fonts_dir(tmp_dir: Path) -> Path:
    """Copy valid TTFs into one folder for libass. Public fonts win over API copies."""
    dest = tmp_dir / "fonts"
    dest.mkdir(parents=True, exist_ok=True)
    seen_families: set[str] = set()
    for src_dir in _font_search_dirs():
        for ttf in sorted(src_dir.glob("*.ttf")):
            if not _is_sfnt(ttf):
                continue
            family = _ttf_family(ttf)
            key = family.lower()
            if key in seen_families:
                continue
            shutil.copy2(ttf, dest / ttf.name)
            seen_families.add(key)
    return dest


def _write_fonts_conf(fonts_dir: Path, tmp_dir: Path) -> Path:
    conf = tmp_dir / "fonts.conf"
    conf.write_text(
        f"""<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>{fonts_dir}</dir>
  <cachedir>{tmp_dir / "fontcache"}</cachedir>
  <config></config>
</fontconfig>
""",
        encoding="utf-8",
    )
    return conf


def _font_index(fonts_dir: Path) -> dict[str, tuple[str, Path]]:
    index: dict[str, tuple[str, Path]] = {}
    if not fonts_dir.is_dir():
        return index
    for ttf in fonts_dir.glob("*.ttf"):
        if not _is_sfnt(ttf):
            continue
        family = _ttf_family(ttf)
        index[family.lower()] = (family, ttf)
        stem = re.sub(r"[-_](Regular|Bold|ExtraBold|Black|Medium)$", "", ttf.stem, flags=re.I)
        index.setdefault(stem.lower().replace("_", " "), (family, ttf))
    index["system-ui"] = index.get("inter") or index.get("montserrat") or next(iter(index.values()), ("Arial", Path()))
    return index


def _css_font_family(font_family: str) -> str:
    raw = (font_family or "Montserrat").split(",")[0].strip().strip("'").strip('"')
    if raw.lower() in ("system-ui", "sans-serif", "ui-sans-serif"):
        return "Inter"
    return raw or "Montserrat"


def _font_file(font_family: str, fonts_dir: Optional[Path] = None) -> tuple[str, Path]:
    family = _css_font_family(font_family)
    index = _font_index(fonts_dir or _PUBLIC_FONTS_DIR)
    hit = index.get(family.lower())
    if hit and hit[1].exists():
        return hit
    mont = index.get("montserrat")
    if mont:
        return mont
    return family, (fonts_dir or _PUBLIC_FONTS_DIR) / "Montserrat-Bold.ttf"


def _font_name(font_family: str, fonts_dir: Optional[Path] = None) -> str:
    return _font_file(font_family, fonts_dir)[0]


def _pil_font(ttf: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(ttf), max(8, int(size)))


def _text_width(ttf: Path, size: int, text: str) -> int:
    if not text:
        return 0
    font = _pil_font(ttf, size)
    if hasattr(font, "getlength"):
        return int(round(font.getlength(text)))
    bbox = font.getbbox(text)
    return int(bbox[2] - bbox[0])


def _ass_size_ratio(ttf: Path) -> float:
    """CSS font-size (em square) -> libass \\fs (usWinAscent + usWinDescent).

    libass treats \\fs as the font's Windows line height, not the em-square, so
    the same number is optically smaller than CSS/Pillow unless we scale it.
    """
    try:
        tt = TTFont(str(ttf), lazy=True)
        try:
            units = float(tt["head"].unitsPerEm or 1000)
            os2 = tt["OS/2"]
            win = float(os2.usWinAscent + os2.usWinDescent)
        finally:
            tt.close()
        if units > 0 and win > 0:
            return min(1.85, max(1.05, win / units))
    except Exception:
        pass
    return 1.25


def _css_px_to_ass_fs(ttf: Path, css_px: float) -> int:
    return max(12, int(round(max(8.0, css_px) * _ass_size_ratio(ttf))))


def _shadow_offsets(text_shadow: str, scale: float) -> tuple[float, float, float, str]:
    """CSS text-shadow -> scaled (x, y, blur, color). Hard 4px 4px 0 offset = chip stack."""
    if not text_shadow or text_shadow.strip().lower() == "none":
        return 0.0, 0.0, 0.0, "#000000"
    colors = re.findall(r"#(?:[0-9a-fA-F]{3,8})|rgba?\([^)]+\)", text_shadow)
    color = colors[-1] if colors else "#000000"
    nums = [float(n) for n in re.findall(r"(-?[\d.]+)px", text_shadow)]
    sx = nums[0] * scale if len(nums) >= 1 else 0.0
    sy = nums[1] * scale if len(nums) >= 2 else sx
    blur = nums[2] * scale if len(nums) >= 3 else 0.0
    return sx, sy, min(8.0, blur), color


def _ass_alpha(css: str) -> str:
    """CSS color alpha -> ASS alpha (00 opaque, FF transparent)."""
    if css.startswith("rgba"):
        nums = re.findall(r"[\d.]+", css)
        if len(nums) >= 4:
            a = float(nums[3])
            a = a if a <= 1.0 else a / 255.0
            return f"{int((1.0 - max(0.0, min(1.0, a))) * 255):02X}"
    return "00"


def _rounded_rect_path(w: int, h: int, r: int) -> str:
    """ASS drawing path for a rounded rect from (0,0) to (w,h); \\an5 centers it on \\pos."""
    w = max(8, int(w))
    h = max(8, int(h))
    r = max(2, min(int(r), w // 2, h // 2))
    k = max(1, int(round(r * 0.5523)))
    return (
        f"m {r} 0 "
        f"l {w - r} 0 "
        f"b {w - r + k} 0 {w} {r - k} {w} {r} "
        f"l {w} {h - r} "
        f"b {w} {h - r + k} {w - r + k} {h} {w - r} {h} "
        f"l {r} {h} "
        f"b {r - k} {h} 0 {h - r + k} 0 {h - r} "
        f"l 0 {r} "
        f"b 0 {r - k} {r - k} 0 {r} 0"
    )


def _wrap_word_indices(
    widths: list[int],
    max_width: int,
    gap: int,
) -> list[list[int]]:
    lines: list[list[int]] = []
    current: list[int] = []
    current_w = 0
    for i, w in enumerate(widths):
        extra = 0 if not current else gap
        if current and current_w + extra + w > max_width:
            lines.append(current)
            current = [i]
            current_w = w
        else:
            current.append(i)
            current_w += extra + w
    if current:
        lines.append(current)
    return lines or [[]]


def _source_video(clip: Clip) -> Path:
    from app.services import storage as r2

    if clip.cropped_filename:
        path = job_manager.cropped_dir(clip.job_id) / clip.cropped_filename
        local = r2.ensure_local(clip.job_id, f"output/cropped/{clip.cropped_filename}", path)
        if local and local.exists():
            return local
    if clip.video_filename:
        path = job_manager.output_dir(clip.job_id) / clip.video_filename
        local = r2.ensure_local(clip.job_id, f"output/{clip.video_filename}", path)
        if local and local.exists():
            return local
    raise FileNotFoundError("Source clip video not found on disk or R2")


def _assert_no_blobs(state: dict) -> None:
    overlays = state.get("overlays") or {}
    for img in overlays.get("images") or []:
        url = str(img.get("url") or "")
        if url.startswith(_BLOB_PREFIXES):
            raise ValueError("Image overlay uses a local blob URL; re-upload the asset before export.")
    track = (state.get("audio") or {}).get("musicTrack") or {}
    url = str(track.get("url") or "")
    if url.startswith(_BLOB_PREFIXES):
        raise ValueError("Music track uses a local blob URL; re-upload the asset before export.")


def resolve_asset_path(job_id: str, url: str, tmp_dir: Path) -> Optional[Path]:
    """Map a saved editor URL to a local file. Downloads http(s) assets. Returns None if skippable."""
    if not url or url.startswith(_BLOB_PREFIXES):
        return None
    parsed = urlparse(url)
    path = parsed.path

    marker = f"/downloads/{job_id}/editor-assets/"
    if marker in url or path.startswith(marker):
        filename = path.split("/editor-assets/")[-1]
        disk = job_manager.job_dir(job_id) / "editor-assets" / filename
        from app.services import storage as r2
        local = r2.ensure_local(job_id, f"editor-assets/{filename}", disk)
        return local if local and local.exists() else None

    if url.startswith("/downloads/"):
        # Relative API path on this host
        filename = Path(path).name
        disk = job_manager.job_dir(job_id) / "editor-assets" / filename
        from app.services import storage as r2
        local = r2.ensure_local(job_id, f"editor-assets/{filename}", disk)
        return local if local and local.exists() else None

    if parsed.scheme in ("http", "https"):
        dest = tmp_dir / f"remote_{abs(hash(url)) & 0xFFFFFFFF:x}{Path(parsed.path).suffix or '.img'}"
        try:
            urllib.request.urlretrieve(url, dest)
            return dest if dest.exists() and dest.stat().st_size > 0 else None
        except Exception:
            return None

    # Already an absolute filesystem path (storageKey style)
    candidate = Path(url)
    if candidate.is_absolute() and candidate.exists():
        return candidate
    storage = job_manager.base_dir / url
    if storage.exists():
        return storage
    return None


def _chunk_words(words: list[dict], size: int) -> list[list[dict]]:
    size = max(1, int(size or 3))
    return [words[i:i + size] for i in range(0, len(words), size)]


def _caption_chunks(state: dict) -> list[tuple[float, float]]:
    """Non-overlapping clip-relative ranges where a caption line is visible."""
    captions = state.get("captions") or {}
    words = captions.get("words") or []
    style = captions.get("style") or {}
    size = int(style.get("wordsPerLine") or 3)
    chunks = [c for c in _chunk_words(words, size) if c]
    ranges: list[tuple[float, float]] = []
    for i, chunk in enumerate(chunks):
        start = float(chunk[0].get("start") or 0)
        end = float(chunk[-1].get("end") or start) + _CAPTION_HOLD
        if i + 1 < len(chunks):
            next_start = float(chunks[i + 1][0].get("start") or end)
            end = min(end, next_start)
        if end > start:
            ranges.append((start, end))
    return ranges


def _build_ass(
    state: dict,
    video_w: int,
    video_h: int,
    trim_start: float,
    trim_end: float,
    preview_width: float,
    fonts_dir: Optional[Path] = None,
) -> str:
    captions = state.get("captions") or {}
    words = captions.get("words") or []
    style = captions.get("style") or {}
    style_id = str(style.get("id") or "")
    texts = (state.get("overlays") or {}).get("texts") or []

    scale = video_w / max(preview_width, 1.0)
    font, font_path = _font_file(str(style.get("fontFamily") or "Montserrat"), fonts_dir)
    # Preview fontSize is CSS px on the player; map that onto the video frame.
    css_px = max(8.0, float(style.get("fontSize") or 28) * scale)
    # libass \\fs is Windows line-height, not CSS em-square — convert so glyphs match preview.
    ass_fs = _css_px_to_ass_fs(font_path, css_px)
    measure_size = max(8, int(round(css_px)))
    primary = _ass_color(str(style.get("color") or "#FFFF00"))
    secondary = _ass_color(str(style.get("inactiveColor") or "#FFFFFF"))
    outline_c = _ass_color(str(style.get("strokeColor") or "#000000"))
    # Preview stroke/shadow are CSS px on the player; scale onto the video frame.
    outline_w = max(0.0, float(style.get("strokeWidth") or 0) * scale)
    pos_y = float(style.get("positionY") or 70)
    cy = int(video_h * (pos_y / 100.0))
    cx = video_w // 2
    words_per_line = int(style.get("wordsPerLine") or 3)
    transform = str(style.get("textTransform") or "none")
    animation = str(style.get("animation") or "none")
    bg = str(style.get("backgroundColor") or "transparent")
    is_karaoke_pill = bool(bg) and bg != "transparent" and style_id != "dev-terminal"
    highlight_radius = str(style.get("highlightRadius") or "soft")
    sh_x, sh_y, sh_blur, sh_color = _shadow_offsets(str(style.get("textShadow") or "none"), scale)
    sh_c = _ass_color(sh_color)
    # Preview has px-3 on the overlay AND px-3 on the flex wrap (24px each side).
    side_pad = max(16, int(round(24 * scale)))
    # Preview gap-x-2 is 8px. Keep word centers on measured text width (no extra box pads).
    gap = max(8, int(round(8 * scale)))
    max_width = max(80, video_w - 2 * side_pad)
    # Preview karaoke padding is 2px 8px. Full-pill ends need extra X so letters
    # sit in the straight middle, not inside the rounded cap.
    pill_pad_x = max(4, int(round(8 * scale)))
    pill_pad_y = max(2, int(round(2 * scale)))
    if is_karaoke_pill:
        gap = max(gap, pill_pad_x + int(round(8 * scale)))
    # Preview uses 6px CSS radius for "soft"; "pill" is a full capsule (h/2).
    soft_corner = max(2, int(round(6 * scale)))
    pill_fill = _ass_color(bg) if is_karaoke_pill else "&H00FFFFFF"
    pill_alpha = _ass_alpha(bg) if is_karaoke_pill else "FF"

    header = f"""[Script Info]
Title: ClipsAI Editor Export
ScriptType: v4.00+
PlayResX: {video_w}
PlayResY: {video_h}
LayoutResX: {video_w}
LayoutResY: {video_h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,{font},{ass_fs},{secondary},{primary},{outline_c},&H00000000,0,0,0,0,100,100,0,0,1,{outline_w:.1f},0,5,{side_pad},{side_pad},20,1
Style: Overlay,{font},64,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,10,10,10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events: list[str] = []

    def apply_transform(word: str) -> str:
        if transform == "uppercase":
            return word.upper()
        if transform == "lowercase":
            return word.lower()
        if transform == "capitalize":
            return word.capitalize()
        return word

    def to_out(t: float) -> float:
        return t - trim_start

    def chip_tags(is_active: bool) -> str:
        tags = [
            f"\\fn{font}",
            f"\\fs{ass_fs}",
            f"\\bord{outline_w:.1f}",
            f"\\3c{outline_c}",
            f"\\xshad{sh_x:.1f}",
            f"\\yshad{sh_y:.1f}",
            f"\\4c{sh_c}",
        ]
        if sh_blur > 0.4:
            tags.append(f"\\blur{min(4.0, sh_blur / 4.0):.1f}")
        else:
            tags.append("\\blur0")
        if is_active:
            tags.append(f"\\1c{primary}")
            if animation in ("pop", "slide"):
                tags.append("\\fscx108\\fscy108")
            elif animation == "glow":
                tags.append("\\blur3")
            else:
                tags.append("\\fscx100\\fscy100")
        else:
            tags.append(f"\\1c{secondary}\\fscx100\\fscy100")
        return "{" + "".join(tags) + "}"

    chunks = [c for c in _chunk_words(words, words_per_line) if c]
    for i, chunk in enumerate(chunks):
        tokens = [apply_transform(str(cw.get("word") or "").strip()) for cw in chunk]
        if not any(tokens):
            continue
        can_measure = font_path.exists() and _is_sfnt(font_path)
        widths = [
            _text_width(font_path, measure_size, token) if can_measure else max(8, int(len(token) * css_px * 0.52))
            for token in tokens
        ]
        line_idxs = [ln for ln in _wrap_word_indices(widths, max_width, gap) if ln]
        if not line_idxs:
            continue

        line_height = max(measure_size + 4, int(round(css_px * 1.3)))
        placed: list[tuple[int, int, int, int]] = []  # index, cx, cy, width
        total_h = len(line_idxs) * line_height
        block_top = cy - total_h / 2.0
        for li, idxs in enumerate(line_idxs):
            line_w = sum(widths[k] for k in idxs) + gap * (len(idxs) - 1)
            x = cx - line_w / 2.0
            wy = block_top + li * line_height + line_height / 2.0
            for k in idxs:
                wx = x + widths[k] / 2.0
                placed.append((k, int(round(wx)), int(round(wy)), widths[k]))
                x += widths[k] + gap

        chunk_start = float(chunk[0].get("start") or 0)
        chunk_last_end = float(chunk[-1].get("end") or chunk_start)
        visible_end = chunk_last_end + _CAPTION_HOLD
        if i + 1 < len(chunks):
            next_start = float(chunks[i + 1][0].get("start") or visible_end)
            visible_end = min(visible_end, next_start)
        visible_end = min(visible_end, trim_end)
        if visible_end <= max(chunk_start, trim_start):
            continue

        for j, _w in enumerate(chunk):
            w_start = float(chunk[j].get("start") or chunk_start)
            if j + 1 < len(chunk):
                w_end = float(chunk[j + 1].get("start") or w_start)
            else:
                w_end = visible_end
            ev_start = max(w_start, chunk_start, trim_start)
            ev_end = min(w_end, visible_end, trim_end)
            if ev_end - ev_start < 0.04:
                continue
            start_s = _ass_time(to_out(ev_start))
            end_s = _ass_time(to_out(ev_end))

            for k, wx, wy, ww in placed:
                token = _escape_ass(tokens[k])
                if not token:
                    continue
                is_active = k == j
                if is_active and is_karaoke_pill:
                    pill_h = int(round(css_px + 2 * pill_pad_y))
                    side = pill_pad_x
                    if highlight_radius == "pill":
                        # Stadium cap is h/2; keep glyphs out of the curve on both ends.
                        side = max(side, int(round(pill_h * 0.42)))
                    pill_w = int(ww + 2 * side)
                    corner = pill_h // 2 if highlight_radius == "pill" else soft_corner
                    path = _rounded_rect_path(pill_w, pill_h, corner)
                    # Text ink sits a bit left of the drawing box; shift the pill left
                    # so the start of the word is not tight against the rounded end.
                    px = int(round(wx - 3 * scale))
                    events.append(
                        f"Dialogue: 1,{start_s},{end_s},Overlay,,0,0,0,,"
                        f"{{\\an5\\pos({px},{wy})\\p1\\bord0\\shad0\\blur0\\1c{pill_fill}\\1a&H{pill_alpha}&}}"
                        f"{path}"
                    )
                events.append(
                    f"Dialogue: 2,{start_s},{end_s},Caption,,0,0,0,,"
                    f"{{\\an5\\pos({wx},{wy})}}{chip_tags(is_active)}{token}"
                )

    for item in texts:
        clip_s = float(item.get("start") or 0)
        clip_e = float(item.get("end") or clip_s)
        start = max(0.0, clip_s - trim_start)
        end = clip_e - trim_start
        if end <= start:
            continue
        tx = int(video_w * float(item.get("x") or 50) / 100.0)
        ty = int(video_h * float(item.get("y") or 50) / 100.0)
        t_font, t_path = _font_file(str(item.get("fontFamily") or "Montserrat"), fonts_dir)
        t_css = max(8.0, float(item.get("fontSize") or 28) * scale * float(item.get("scale") or 1))
        t_size = _css_px_to_ass_fs(t_path, t_css)
        t_color = _ass_color(str(item.get("color") or "#FFFFFF"))
        t_outline = _ass_color(str(item.get("strokeColor") or "#000000"))
        t_ow = float(item.get("strokeWidth") or 0)
        rot = float(item.get("rotation") or 0)
        opacity = float(item.get("opacity") or 1)
        alpha = f"{int((1.0 - max(0.0, min(1.0, opacity))) * 255):02X}"
        raw = str(item.get("text") or "")
        tform = str(item.get("textTransform") or "none")
        if tform == "uppercase":
            raw = raw.upper()
        elif tform == "lowercase":
            raw = raw.lower()
        elif tform == "capitalize":
            raw = raw.capitalize()
        body = _escape_ass(raw)
        style_override = (
            f"{{\\an5\\pos({tx},{ty})\\fn{t_font}\\fs{t_size}\\1c{t_color}\\3c{t_outline}"
            f"\\bord{t_ow:.1f}\\frz{-rot}\\1a&H{alpha}&}}{body}"
        )
        events.append(
            f"Dialogue: 1,{_ass_time(start)},{_ass_time(end)},Overlay,,0,0,0,,{style_override}"
        )

    return header + "\n".join(events) + "\n"


def _music_volume_expr(state: dict, trim_start: float, base_volume: float, ducking: bool) -> str:
    vol = max(0.0, min(1.0, base_volume))
    if not ducking:
        return str(vol)
    parts = []
    for start, end in _caption_chunks(state):
        a = max(0.0, start - trim_start)
        b = max(0.0, end - trim_start)
        if b > a:
            parts.append(f"between(t,{a:.3f},{b:.3f})")
    if not parts:
        return str(vol)
    cond = "+".join(parts)
    return f"if({cond},{vol * _DUCK_LEVEL:.4f},{vol:.4f})"


def render_editor_clip(
    clip: Clip,
    state: dict[str, Any],
    progress: Optional[ProgressFn] = None,
) -> Path:
    def report(pct: int, msg: str) -> None:
        if progress:
            progress(pct, msg)

    _assert_no_blobs(state)
    source = _source_video(clip)
    video_w, video_h = _ffprobe_size(source)
    has_audio = _ffprobe_has_audio(source)

    trim = state.get("trim") or {}
    duration = float(clip.duration or 0) or 60.0
    trim_start = max(0.0, float(trim.get("start") or 0))
    trim_end = min(duration, float(trim.get("end") or duration))
    if trim_end - trim_start < 0.4:
        trim_end = min(duration, trim_start + 0.4)

    preview_width = float((state.get("metadata") or {}).get("previewWidth") or _DEFAULT_PREVIEW_WIDTH)
    preview_width = max(120.0, preview_width)

    out_dir = job_manager.rendered_dir(clip.job_id)
    out_path = out_dir / f"{clip.id}.mp4"

    report(10, "Preparing captions…")
    tmp_dir = Path(tempfile.mkdtemp(prefix="clipsai_render_"))
    fonts_dir = _prepare_fonts_dir(tmp_dir)
    fonts_conf = _write_fonts_conf(fonts_dir, tmp_dir)
    ass_path = tmp_dir / "captions.ass"
    ass_path.write_text(
        _build_ass(state, video_w, video_h, trim_start, trim_end, preview_width, fonts_dir),
        encoding="utf-8",
    )

    images = list((state.get("overlays") or {}).get("images") or [])
    image_files: list[tuple[dict, Path]] = []
    for img in images:
        path = resolve_asset_path(clip.job_id, str(img.get("url") or ""), tmp_dir)
        if path is None:
            continue
        image_files.append((img, path))

    music = (state.get("audio") or {}).get("musicTrack")
    music_path: Optional[Path] = None
    if music and music.get("url"):
        music_path = resolve_asset_path(clip.job_id, str(music.get("url")), tmp_dir)

    report(25, "Compositing video…")

    inputs: list[str] = ["-y", "-ss", f"{trim_start:.3f}", "-to", f"{trim_end:.3f}", "-i", str(source)]
    for _, path in image_files:
        inputs += ["-i", str(path)]
    if music_path is not None:
        inputs += ["-i", str(music_path)]

    filter_parts: list[str] = []
    last_v = "0:v"

    base_px = (_IMAGE_BASE_CSS_PX / preview_width) * video_w
    for idx, (img, _) in enumerate(image_files):
        in_idx = idx + 1
        scale = float(img.get("scale") or 1)
        rotation = float(img.get("rotation") or 0)
        opacity = max(0.0, min(1.0, float(img.get("opacity") or 1)))
        x_pct = float(img.get("x") or 50)
        y_pct = float(img.get("y") or 50)
        start = max(0.0, float(img.get("start") or 0) - trim_start)
        end = max(0.0, float(img.get("end") or 0) - trim_start)
        flip = ",hflip" if img.get("isFlipped") else ""
        scale_expr = (
            f"iw*{base_px * scale}/max(iw\\,ih):ih*{base_px * scale}/max(iw\\,ih)"
        )
        ov = f"ov{idx}"
        rot = f",rotate={rotation}*PI/180:c=none:ow=rotw({rotation}*PI/180):oh=roth({rotation}*PI/180)" if abs(rotation) > 0.01 else ""
        filter_parts.append(
            f"[{in_idx}:v]format=rgba{flip},scale={scale_expr}{rot},"
            f"colorchannelmixer=aa={opacity:.3f}[{ov}]"
        )
        nxt = f"vmx{idx}"
        ox = f"(W*{x_pct}/100)-(w/2)"
        oy = f"(H*{y_pct}/100)-(h/2)"
        filter_parts.append(
            f"[{last_v}][{ov}]overlay={ox}:{oy}:enable='between(t,{start:.3f},{end:.3f})'[{nxt}]"
        )
        last_v = nxt

    # Burn captions LAST so they sit above overlay images.
    ass_escaped = str(ass_path).replace("\\", "/").replace(":", "\\:")
    fonts_escaped = str(fonts_dir.resolve()).replace("\\", "/").replace(":", "\\:")
    fonts_opt = f":fontsdir='{fonts_escaped}'" if fonts_dir.is_dir() else ""
    filter_parts.append(f"[{last_v}]subtitles='{ass_escaped}'{fonts_opt}[vcap]")
    last_v = "vcap"

    audio_map = ""
    maps = ["-map", f"[{last_v}]"]
    if music_path is not None:
        music_in = 1 + len(image_files)
        base_vol = float(music.get("volume") or 0.5)
        ducking = bool((state.get("audio") or {}).get("ducking", True))
        vol_expr = _music_volume_expr(state, trim_start, base_vol, ducking)
        if has_audio:
            filter_parts.append("[0:a]aformat=sample_fmts=fltp:channel_layouts=stereo[va]")
            filter_parts.append(
                f"[{music_in}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,"
                f"volume='{vol_expr}'[ma]"
            )
            filter_parts.append("[va][ma]amix=inputs=2:duration=first:dropout_transition=0[aout]")
        else:
            filter_parts.append(
                f"[{music_in}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,"
                f"volume='{vol_expr}'[aout]"
            )
        maps += ["-map", "[aout]"]
        audio_map = "mixed"
    elif has_audio:
        maps += ["-map", "0:a"]
        audio_map = "source"
    else:
        audio_map = "none"

    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", *inputs]
    cmd += ["-filter_complex", ";".join(filter_parts), *maps]
    cmd += [
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(out_path),
    ]
    if audio_map == "none":
        cmd += ["-an"]
    elif audio_map == "source":
        cmd += ["-c:a", "aac", "-b:a", "192k"]
    else:
        cmd += ["-c:a", "aac", "-b:a", "192k", "-shortest"]

    report(55, "Encoding MP4…")
    _run_ffmpeg(cmd, env={"FONTCONFIG_FILE": str(fonts_conf), "FONTCONFIG_PATH": str(tmp_dir)})
    if not out_path.exists() or out_path.stat().st_size == 0:
        raise RuntimeError("Render produced an empty file")
    report(95, "Finishing…")
    return out_path
