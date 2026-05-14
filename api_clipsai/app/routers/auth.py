"""Authentication router — register, login, Google OAuth, me, projects."""
import logging
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models.db_models import Clip, Job, Project, User
from app.models.schemas import (
    ClipDetail,
    JobStatusResponse,
    ProjectCreate,
    ProjectResponse,
    TokenResponse,
    UserLogin,
    UserRegister,
    UserResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

_GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
_GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"


# ── Email / password ──────────────────────────────────────────────────────────


@router.post("/register", response_model=TokenResponse, status_code=201)
def register(body: UserRegister, db: Session = Depends(get_db)) -> TokenResponse:
    """Create a new account with name, email and password."""
    existing = db.query(User).filter(User.email == body.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=body.email,
        name=body.name,
        hashed_password=hash_password(body.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(body: UserLogin, db: Session = Depends(get_db)) -> TokenResponse:
    """Sign in with email + password. Returns a JWT access token."""
    user = db.query(User).filter(User.email == body.email).first()
    if not user or not user.hashed_password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not verify_password(body.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated.",
        )

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


# ── Google OAuth ──────────────────────────────────────────────────────────────


@router.get("/google")
def google_login() -> RedirectResponse:
    """Redirect the browser to Google's OAuth consent screen."""
    if not settings.google_client_id:
        raise HTTPException(
            status_code=501,
            detail="Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env",
        )
    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "offline",
            "prompt": "select_account",
        }
    )
    return RedirectResponse(url=f"{_GOOGLE_AUTH_URL}?{params}")


@router.get("/google/callback")
async def google_callback(code: str, db: Session = Depends(get_db)) -> RedirectResponse:
    """Exchange authorization code for user info, create/find user, redirect to frontend."""
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            # Exchange code → tokens
            token_resp = await client.post(
                _GOOGLE_TOKEN_URL,
                data={
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret,
                    "code": code,
                    "grant_type": "authorization_code",
                    "redirect_uri": settings.google_redirect_uri,
                },
            )
            token_resp.raise_for_status()
            tokens = token_resp.json()

            # Fetch user profile
            userinfo_resp = await client.get(
                _GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {tokens['access_token']}"},
            )
            userinfo_resp.raise_for_status()
            guser = userinfo_resp.json()

    except Exception as exc:
        logger.error("Google OAuth error: %s", exc)
        return RedirectResponse(
            url=f"{settings.frontend_url}/?auth_error=google_failed"
        )

    # Find existing user by google_id, fallback to email
    user = db.query(User).filter(User.google_id == guser["id"]).first()
    if not user:
        user = db.query(User).filter(User.email == guser["email"]).first()
        if user:
            # Link Google account to existing email user
            user.google_id = guser["id"]
            user.avatar_url = guser.get("picture")
        else:
            user = User(
                email=guser["email"],
                name=guser.get("name", ""),
                google_id=guser["id"],
                avatar_url=guser.get("picture"),
            )
            db.add(user)

    db.commit()
    db.refresh(user)

    access_token = create_access_token(user.id)
    # Redirect to Next.js callback page with token in query param
    return RedirectResponse(
        url=f"{settings.frontend_url}/auth/callback?token={access_token}"
    )


# ── Current user ──────────────────────────────────────────────────────────────


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.get("/me/jobs")
def get_my_jobs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Return all jobs (with clips) owned by the current user."""
    jobs = (
        db.query(Job)
        .filter(Job.user_id == current_user.id)
        .order_by(Job.created_at.desc())
        .all()
    )

    result = []
    for job in jobs:
        clips = db.query(Clip).filter(Clip.job_id == job.id).order_by(Clip.index).all()
        result.append(
            {
                "job_id": job.id,
                "status": job.status,
                "progress": job.progress,
                "current_step": job.current_step,
                "filename": job.filename,
                "aspect_ratio": job.aspect_ratio,
                "video_duration": job.video_duration,
                "clips_count": job.clips_count or len(clips),
                "project_id": job.project_id,
                "source_type": job.source_type,
                "youtube_url": job.youtube_url,
                "youtube_title": job.youtube_title,
                "created_at": job.created_at.isoformat() if job.created_at else None,
                "completed_at": job.completed_at.isoformat() if job.completed_at else None,
                "error": job.error,
                "clips": [ClipDetail.model_validate(c).model_dump() for c in clips],
            }
        )
    return result


# ── Projects ──────────────────────────────────────────────────────────────────


@router.post("/projects", response_model=ProjectResponse, status_code=201)
def create_project(
    body: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    project = Project(user_id=current_user.id, name=body.name, description=body.description)
    db.add(project)
    db.commit()
    db.refresh(project)
    return ProjectResponse.model_validate(project)


@router.get("/projects", response_model=list[ProjectResponse])
def list_projects(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ProjectResponse]:
    projects = (
        db.query(Project)
        .filter(Project.user_id == current_user.id)
        .order_by(Project.created_at.desc())
        .all()
    )
    return [ProjectResponse.model_validate(p) for p in projects]
