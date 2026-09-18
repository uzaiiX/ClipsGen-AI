from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ── Database ──────────────────────────────────────────────────────────────
    # Format: postgresql://user:password@host:port/dbname
    database_url: str = "postgresql://postgres:postgres@localhost:5432/clipsai"

    # ── Redis / Celery ────────────────────────────────────────────────────────
    # Redis is the Celery broker and result backend
    redis_url: str = "redis://localhost:6379/0"

    # ── LLM: OpenRouter (active for testing) ─────────────────────────────────
    openrouter_api_key: str
    # Free lightweight model — swap in .env for any model on openrouter.ai/models
    openrouter_model: str = "qwen/qwen-2.5-7b-instruct:free"

    # ── AssemblyAI (active — used for transcription) ──────────────────────────
    assemblyai_api_key: str = ""

    # ── LLM: Gemini (switch later once billing is enabled) ───────────────────
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"

    # ── Clip detection constraints ────────────────────────────────────────────
    min_clip_duration: float = 30.0   # seconds — clips shorter than this are dropped
    max_clip_duration: float = 180.0  # seconds — clips longer than this are truncated

    # ── YOLO crop settings ────────────────────────────────────────────────────
    # Model size: yolov8n.pt (fastest) | yolov8s.pt | yolov8m.pt (best quality)
    # Downloaded automatically from ultralytics on first use (~6 MB for nano)
    yolo_model: str = "yolov8s.pt"
    # Device to use: 'cpu' | 'mps' (macOS) | 'cuda' (NVIDIA) | 'auto'
    yolo_device: str = "auto"
    # How many times per second to run AI detection (higher = more accurate, lower = faster)
    yolo_sample_rate: float = 5.0
    # Min confidence threshold for a person detection to count (0-1)
    yolo_confidence: float = 0.5
    # EMA smoothing factor: lower = smoother but slower to follow movement
    # 0.1 = very smooth, 0.5 = responsive, 1.0 = no smoothing
    yolo_smoothing_alpha: float = 0.15
    # Moving average window for tracked center smoothing
    yolo_moving_avg_window: int = 12
    # Ignore tiny center movement (pixels)
    yolo_deadzone_px: float = 12.0
    # Max pan speed and acceleration for cinematic movement
    yolo_max_pan_speed_px_sec: float = 210.0
    yolo_max_pan_accel_px_sec2: float = 1200.0
    # Keep crop away from exact frame edges (ratio of crop width)
    yolo_crop_margin_ratio: float = 0.08
    # Min confidence to consider a person box valid
    yolo_min_subject_conf: float = 0.35
    # If selected subject is too small, prefer preserve/blur framing
    yolo_min_subject_area_ratio: float = 0.035
    # Two-person stacked mode thresholds
    yolo_dual_min_stable_frames: int = 10
    yolo_dual_min_spread_ratio: float = 0.25
    yolo_dual_max_spread_ratio: float = 0.92
    yolo_stack_padding_ratio: float = 0.24
    # Blur background strength and preserve hysteresis
    yolo_blur_sigma: float = 28.0
    yolo_preserve_hysteresis_frames: int = 8
    # Default crop ratio used when none is passed to /process/crop
    default_aspect_ratio: str = "9:16"

    # ── Auth — JWT ────────────────────────────────────────────────────────────
    jwt_secret: str = "change-me-in-production-use-a-long-random-string"
    jwt_expire_minutes: int = 1440  # 24 hours

    # ── Auth — Google OAuth ───────────────────────────────────────────────────
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/auth/google/callback"

    # ── Frontend URL (for OAuth redirects) ───────────────────────────────────
    frontend_url: str = "http://localhost:3000"

    # ── Email — Resend ────────────────────────────────────────────────────────
    resend_api_key: str = ""
    from_email: str = "ClipsAI <onboarding@resend.dev>"

    # ── YouTube ────────────────────────────────────────────────────────────────
    # Official Data API key (Google Cloud → enable YouTube Data API v3).
    # Used for public video metadata so every user can paste a link.
    # Not tied to anyone being logged into YouTube.
    youtube_api_key: str = ""
    # Optional operator-only fallback for yt-dlp media downloads if YouTube
    # bot-checks the server. Use a dedicated Google account that stays signed
    # in — never a personal account, and never cookies from end users.
    youtube_cookies_file: str = ""
    youtube_cookies_from_browser: str = ""

    # ── Storage ───────────────────────────────────────────────────────────────
    hf_token: str = ""
    upload_dir: str = "uploads"
    # Where finished clips/captions/assets live: "local" (dev) or "r2" (production).
    # Processing still uses a local scratch folder; r2 mode uploads then deletes those files.
    asset_storage: str = "local"
    # Cloudflare R2 (S3 API). Empty keys = local disk only.
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket_name: str = "clipsgenai"
    r2_endpoint_url: str = ""
    # Optional CDN / custom domain (https://media.example.com). If empty, downloads
    # use short-lived presigned URLs against the S3 API endpoint.
    r2_public_base_url: str = ""
    r2_presign_expires: int = 3600

    # ── WhisperX (disabled — replaced by AssemblyAI) ─────────────────────────
    # Uncomment to re-enable local WhisperX transcription.
    # whisperx_model: str = "large-v2"
    # whisperx_device: str = "auto"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
