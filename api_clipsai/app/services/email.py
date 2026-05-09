"""Send transactional emails via Resend."""
import logging
from typing import Optional

logger = logging.getLogger(__name__)


def send_clips_ready_email(
    to_email: str,
    user_name: Optional[str],
    job_id: str,
    clips_count: int,
    frontend_url: str,
) -> bool:
    """
    Send a "your clips are ready" notification email via Resend.
    Returns True on success, False on any error (non-fatal).
    """
    try:
        from app.config import settings

        if not settings.resend_api_key or settings.resend_api_key == "re_your_key_here":
            logger.info("Resend API key not configured — skipping email notification.")
            return False

        import resend  # type: ignore[import]

        resend.api_key = settings.resend_api_key

        display_name = user_name or to_email.split("@")[0]
        dashboard_url = f"{frontend_url}/my-clips"

        html_body = f"""
<!DOCTYPE html>
<html>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
             background:#f5f5f5; margin:0; padding:24px;">
  <div style="max-width:560px; margin:0 auto; background:#fff;
              border-radius:16px; overflow:hidden; box-shadow:0 2px 12px rgba(0,0,0,0.06);">

    <!-- Header -->
    <div style="background:#111A20; padding:24px 32px; text-align:center;">
      <span style="font-size:22px; font-weight:800; color:#fff; letter-spacing:-0.5px;">
        Clips<span style="color:#44E1F2;">AI</span>
      </span>
    </div>

    <!-- Body -->
    <div style="padding:32px;">
      <h1 style="font-size:22px; font-weight:800; color:#111A20; margin:0 0 8px;">
        Your clips are ready! 🎬
      </h1>
      <p style="color:#6b7280; font-size:15px; margin:0 0 24px;">
        Hey {display_name}, your video finished processing. ClipsAI detected
        <strong style="color:#111A20;">{clips_count} viral clip{'' if clips_count == 1 else 's'}</strong>
        ready for download.
      </p>

      <!-- CTA button -->
      <a href="{dashboard_url}"
         style="display:inline-block; background:#05F2F2; color:#111A20;
                font-weight:700; font-size:15px; padding:12px 28px;
                border-radius:10px; text-decoration:none;">
        View My Clips →
      </a>

      <hr style="border:none; border-top:1px solid #f0f0f0; margin:28px 0;" />

      <p style="color:#9ca3af; font-size:12px; margin:0;">
        You received this email because your account is registered at ClipsAI.
        Job ID: {job_id}
      </p>
    </div>
  </div>
</body>
</html>
"""
        resend.Emails.send({
            "from": settings.from_email,
            "to": [to_email],
            "subject": f"🎬 Your {clips_count} clip{'s are' if clips_count != 1 else ' is'} ready on ClipsAI",
            "html": html_body,
        })
        logger.info("Clips-ready email sent to %s for job %s", to_email, job_id)
        return True

    except Exception as exc:
        logger.warning("Email notification failed for job %s: %s", job_id, exc)
        return False
