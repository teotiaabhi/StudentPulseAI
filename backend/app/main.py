from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import logging
import secrets
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.core.security import hash_password
from app.integrations.ai.providers import (
    InterviewEvaluationSchema,
    ai_service,
    sanitize_ai_input,
)
from app.models.models import (
    ActionItem,
    ActivityLog,
    Assessment,
    CommunityBlock,
    CommunityConnection,
    CommunityConnectionRequest,
    CommunityReport,
    ExtractedProfileField,
    InterviewSession,
    Notification,
    Project,
    Skill,
    SkillEvidence,
    StudentGoal,
    StudentMilestone,
    UploadedDocument,
    User,
)
from app.schemas.schemas import (
    ActionItemCreate,
    ActionItemToggle,
    ActionItemUpdate,
    AssessmentCreate,
    AssessmentUpdate,
    CommunityReportCreate,
    CommunityRequestCreate,
    CommunityRequestUpdate,
    CommunitySettingsUpdate,
    DocumentCategoryUpdate,
    ExtractedFieldReviewRequest,
    DataModeUpdate,
    GoalCreate,
    GoalUpdate,
    InterviewQuestionRequest,
    InterviewSubmitRequest,
    MilestoneCreate,
    MilestoneUpdate,
    OnboardingRequest,
    ProjectCreate,
    ProjectUpdate,
    SkillCreate,
    SkillEvidenceCreate,
    SkillEvidenceUpdate,
    SkillUpdate,
    UserProfileUpdate,
)
from app.services.documents import (
    UploadTooLargeError,
    delete_private_file,
    extract_document_content,
    read_private_file,
    read_upload_limited,
    save_private_file,
    validate_and_hash_upload,
)
from app.services.community import (
    COMMUNITY_PRIVACY_DEFAULTS as COMMUNITY_PROFILE_DEFAULTS,
    community_preferences,
    get_community_discover,
    get_community_leaderboard,
    get_community_rank,
    is_blocked,
    is_community_demo_user,
    serialize_community_profile,
)
from app.services.insights import (
    evaluate_interview_answer,
    evaluate_project_evidence,
    generate_academic_explanation,
    generate_ai_insights_with_provider,
    generate_evidence_grounded_insights,
    pick_interview_question,
)
from app.services.role_benchmarks import ROLE_BENCHMARKS, get_role_benchmark
from app.services.scoring import (
    TRUSTED_EVIDENCE_PROVENANCE,
    compute_profile_completeness,
    compute_readiness_summary,
    compute_skill_verified_metrics,
)
from app.services.seed import DEMO_USER_EMAIL
from app.services.supabase_auth import verify_supabase_access_token

logger = logging.getLogger("studentpulse")
logging.basicConfig(level=logging.INFO)

COMMUNITY_SETTING_KEYS = {
    "appear_on_leaderboard": "community_leaderboard",
    "allow_discovery": "community_discoverable",
    "show_public_profile": "community_public_profile",
    "share_career_goal": "community_share_career_goal",
    "share_skills_interests": "community_share_skills",
    "share_project_summaries": "community_share_projects",
    "share_education": "community_share_education",
    "share_learning_milestones": "community_share_milestones",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield


app = FastAPI(title=settings.APP_NAME, version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled server error")
    return JSONResponse(status_code=500, content={"detail": "An internal server error occurred."})



@app.middleware("http")
async def protect_demo_mode(request: Request, call_next):
    # Allow CORS preflight requests without authentication.
    if request.method == "OPTIONS":
        return await call_next(request)

    path = request.url.path
    if not path.startswith("/api/v1/") or path == "/api/v1/health":
        return await call_next(request)
    if get_current_user in app.dependency_overrides:
        return await call_next(request)
    if path in {"/api/v1/auth/me", "/api/v1/auth/data-mode"}:
        return await call_next(request)

    db = SessionLocal()
    try:
        try:
            authorization = request.headers.get("authorization")
            if not authorization or not authorization.startswith("Bearer "):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Authentication required."
                )
            identity = verify_supabase_access_token(
                authorization.split(" ", 1)[1].strip()
            )
        except HTTPException as exc:
            return JSONResponse(
                status_code=exc.status_code,
                content={"detail": exc.detail}
            )

        request.state.supabase_identity = identity
        auth_id = str(identity["id"])
        email = str(identity["email"]).strip().lower()

        user = db.query(User).filter(
            User.supabase_auth_id == auth_id,
            User.is_active.is_(True)
        ).first()

        if user is None:
            user = db.query(User).filter(
                User.email == email,
                User.is_active.is_(True)
            ).first()

        if user is None:
            return JSONResponse(
                status_code=status.HTTP_401_UNAUTHORIZED,
                content={"detail": "Account profile is not available."}
            )

        is_setup_request = (
            request.query_params.get("setup") == "1"
            and not user.onboarding_completed
            and (
                path == "/api/v1/onboarding"
                or path.startswith("/api/v1/documents")
            )
        )

        if user.data_mode == "demo" and not is_setup_request:
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={
                    "detail": "Demo mode uses sample data. Switch to My Data to access your records."
                },
            )
    finally:
        db.close()

    return await call_next(request)


def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    identity = getattr(request.state, "supabase_identity", None)
    if identity is None:
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
        token = authorization.split(" ", 1)[1].strip()
        identity = verify_supabase_access_token(token)
    auth_id = str(identity["id"])
    email = str(identity["email"]).strip().lower()
    if email == DEMO_USER_EMAIL:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="The retired demo account cannot be used to sign in.")

    user = db.query(User).filter(User.supabase_auth_id == auth_id, User.is_active.is_(True)).first()
    if user is None:
        user = db.query(User).filter(User.email == email, User.is_active.is_(True)).first()
        if user and user.supabase_auth_id and user.supabase_auth_id != auth_id:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This account is linked to a different identity.")
        metadata = identity.get("user_metadata")
        metadata = metadata if isinstance(metadata, dict) else {}
        if user is None:
            name = metadata.get("full_name") or metadata.get("name") or email.split("@", 1)[0]
            avatar = metadata.get("avatar_url") or metadata.get("picture") or ""
            user = User(
                email=email,
                full_name=str(name).strip()[:255] or email.split("@", 1)[0],
                hashed_password=hash_password(secrets.token_urlsafe(48)),
                data_mode="demo",
                onboarding_completed=False,
                supabase_auth_id=auth_id,
                avatar_url=str(avatar)[:1000],
            )
            db.add(user)
            db.flush()
            create_notification(
                db,
                user.id,
                "system",
                "Welcome to StudentPulse AI",
                "Explore Demo / Sample Data or complete profile setup to use My Data.",
                "/app",
            )
        else:
            user.supabase_auth_id = auth_id
            name = metadata.get("full_name") or metadata.get("name")
            if name:
                user.full_name = str(name).strip()[:255] or user.full_name
            avatar = metadata.get("avatar_url") or metadata.get("picture")
            if avatar:
                user.avatar_url = str(avatar)[:1000]
        try:
            db.commit()
            db.refresh(user)
        except IntegrityError:
            db.rollback()
            user = db.query(User).filter(User.supabase_auth_id == auth_id, User.is_active.is_(True)).first()
            if not user:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Account could not be linked.")
    else:
        metadata = identity.get("user_metadata")
        metadata = metadata if isinstance(metadata, dict) else {}
        changed = False
        if user.email != email:
            user.email = email
            changed = True
        avatar = metadata.get("avatar_url") or metadata.get("picture")
        if avatar and user.avatar_url != str(avatar)[:1000]:
            user.avatar_url = str(avatar)[:1000]
            changed = True
        if changed:
            try:
                db.commit()
                db.refresh(user)
            except IntegrityError:
                db.rollback()
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This email is already linked to another account.")
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account is unavailable.")
    return user


def serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "avatar_url": user.avatar_url or "",
        "data_mode": user.data_mode,
        "role": user.role,
        "headline": user.headline or "",
        "bio": user.bio or "",
        "college": user.college or "",
        "degree": user.degree or "",
        "specialization": user.specialization or "",
        "semester": user.semester,
        "graduation_year": user.graduation_year,
        "location": user.location or "",
        "linkedin_url": user.linkedin_url or "",
        "github_url": user.github_url or "",
        "portfolio_url": user.portfolio_url or "",
        "target_role": user.target_role,
        "career_goals": user.career_goals or "",
        "technical_interests": user.technical_interests or [],
        "onboarding_completed": user.onboarding_completed,
        "notification_prefs": user.notification_prefs or {},
        "privacy_prefs": {
            "allow_ai_evidence_analysis": False,
            **COMMUNITY_PROFILE_DEFAULTS,
            **(user.privacy_prefs or {}),
        },
        "is_demo": user.data_mode == "demo",
        "profile_completeness": compute_profile_completeness(user),
    }


def log_activity(db: Session, user_id: int, event_type: str, title: str, detail: str = "") -> None:
    db.add(
        ActivityLog(
            user_id=user_id,
            event_type=event_type,
            title=title,
            detail=detail,
            timestamp_label="Just now",
        )
    )


def create_notification(
    db: Session,
    user_id: int,
    category: str,
    title: str,
    message: str,
    link_path: str = "/app",
) -> None:
    db.add(
        Notification(
            user_id=user_id,
            category=category,
            title=title,
            message=message,
            link_path=link_path,
        )
    )


# ---------------- HEALTH & AI STATUS ----------------

@app.get("/api/v1/health")
async def health_check(db: Session = Depends(get_db)) -> Dict[str, Any]:
    db_ok = True
    try:
        db.execute(User.__table__.select().limit(1))
    except Exception:
        db_ok = False
    ai_stat = await ai_service.status()
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "error",
        "llm_configured": ai_stat["configured"],
        "ai": ai_stat,
    }


@app.get("/api/v1/ai/status")
async def get_ai_status(_user: User = Depends(get_current_user)) -> Dict[str, Any]:
    return await ai_service.status()


# ---------------- AUTHENTICATION & ACCOUNT ----------------

@app.get("/api/v1/auth/me")
def get_me(user: User = Depends(get_current_user)) -> Dict[str, Any]:
    return {"user": serialize_user(user)}


@app.patch("/api/v1/auth/data-mode")
def update_data_mode(
    payload: DataModeUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if payload.mode == "real" and not user.onboarding_completed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complete profile setup from Documents before switching to My Data.",
        )
    user.data_mode = payload.mode
    db.commit()
    db.refresh(user)
    return {"user": serialize_user(user)}


@app.post("/api/v1/onboarding")
def complete_onboarding(
    payload: OnboardingRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if not payload.college.strip() or not payload.degree.strip() or not payload.target_role.strip():
        raise HTTPException(status_code=422, detail="College, degree, and target role are required.")
    user.college = payload.college.strip()
    user.degree = payload.degree.strip()
    user.semester = payload.semester
    user.technical_interests = payload.technical_interests
    user.target_role = payload.target_role.strip()
    user.career_goals = payload.career_goals.strip()
    user.onboarding_completed = True

    existing_skill_names = {s.name.lower() for s in user.skills}
    for s_item in payload.current_skills:
        name = str(s_item.get("name", "")).strip()
        if not name or name.lower() in existing_skill_names:
            continue
        db.add(
            Skill(
                user_id=user.id,
                name=name,
                category=str(s_item.get("category", "Programming")),
                self_reported_level=float(s_item.get("self_reported_level", 50.0)),
            )
        )
    log_activity(db, user.id, "profile", "Completed Student Onboarding", f"Target role set to {payload.target_role}")
    db.commit()
    db.refresh(user)
    return {"user": serialize_user(user)}


# ---------------- DASHBOARD, GOALS & SEARCH ----------------

@app.get("/api/v1/dashboard/overview")
@app.get("/api/v1/dashboard")
def get_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    readiness = compute_readiness_summary(user)
    insights_bundle = generate_evidence_grounded_insights(user)
    actions = (
        db.query(ActionItem)
        .filter(ActionItem.user_id == user.id)
        .order_by(ActionItem.completed.asc(), ActionItem.id.asc())
        .all()
    )
    activities = (
        db.query(ActivityLog)
        .filter(ActivityLog.user_id == user.id)
        .order_by(ActivityLog.id.desc())
        .limit(8)
        .all()
    )
    goals = (
        db.query(StudentGoal)
        .filter(StudentGoal.user_id == user.id)
        .order_by(StudentGoal.completed.asc(), StudentGoal.id.asc())
        .all()
    )
    unread_notif_count = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read.is_(False))
        .count()
    )

    assessments = sorted(
        [a for a in (user.assessments or []) if (a.grading_type or "percentage") == "percentage" and a.max_score > 0],
        key=lambda a: a.date_taken,
    )
    trend_series = [
        {
            "id": a.id,
            "date": a.date_taken,
            "label": a.title[:18] + ("..." if len(a.title) > 18 else ""),
            "subject": a.subject,
            "score": round((a.score / a.max_score) * 100.0, 1),
        }
        for a in assessments
    ]
    skill_metrics = [compute_skill_verified_metrics(s) for s in user.skills]

    # Dynamically sync tracked goals with live metrics when metric_type matches
    goals_payload = []
    for g in goals:
        live_current = g.current_value
        if g.metric_type == "readiness":
            live_current = readiness["overall_score"] or 0.0
        elif g.metric_type == "interviews":
            live_current = float(len(user.interviews or []))
        elif g.metric_type == "projects":
            live_current = float(sum(1 for p in (user.projects or []) if p.status == "Completed"))
        elif g.metric_type == "verified_skills":
            live_current = float(sum(1 for m in skill_metrics if m["verified_level"] is not None))

        goals_payload.append(
            {
                "id": g.id,
                "title": g.title,
                "metric_type": g.metric_type,
                "current": round(live_current, 1),
                "target": g.target_value,
                "unit": g.unit,
                "due_date": g.due_date,
                "completed": g.completed or live_current >= g.target_value,
            }
        )

    return {
        "user": serialize_user(user),
        "readiness": readiness,
        "skills_overview": skill_metrics,
        "academic_trend": trend_series,
        "recommendations": insights_bundle["insights"][:4],
        "action_plan": [
            {
                "id": a.id,
                "title": a.title,
                "category": a.category,
                "priority": a.priority,
                "estimated_time": a.estimated_time,
                "why_it_matters": a.why_it_matters,
                "expected_benefit": a.expected_benefit,
                "source_evidence": a.source_evidence,
                "completed": a.completed,
                "due_label": a.due_label,
            }
            for a in actions
        ],
        "recent_activity": [
            {
                "id": act.id,
                "event_type": act.event_type,
                "title": act.title,
                "detail": act.detail,
                "timestamp_label": act.timestamp_label,
            }
            for act in activities
        ],
        "upcoming_goals": goals_payload,
        "unread_notifications_count": unread_notif_count,
        "document_stats": {
            "total": len(user.documents or []),
            "completed": sum(1 for d in (user.documents or []) if d.processing_status in ("Completed", "Needs Review")),
            "needs_review": sum(1 for d in (user.documents or []) if d.processing_status == "Needs Review"),
        },
    }


@app.get("/api/v1/goals")
def list_goals(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    goals = db.query(StudentGoal).filter(StudentGoal.user_id == user.id).order_by(StudentGoal.id.asc()).all()
    return {
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "metric_type": g.metric_type,
                "current_value": g.current_value,
                "target_value": g.target_value,
                "unit": g.unit,
                "due_date": g.due_date,
                "completed": g.completed,
            }
            for g in goals
        ]
    }


@app.post("/api/v1/goals", status_code=201)
def create_goal(payload: GoalCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    g = StudentGoal(user_id=user.id, **payload.model_dump())
    db.add(g)
    log_activity(db, user.id, "goal", f"Created goal: {g.title}", f"Target: {g.target_value} {g.unit}".strip())
    db.commit()
    db.refresh(g)
    return {"id": g.id, "title": g.title}


@app.put("/api/v1/goals/{goal_id}")
def update_goal(
    goal_id: int,
    payload: GoalUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    g = db.query(StudentGoal).filter(StudentGoal.id == goal_id, StudentGoal.user_id == user.id).first()
    if not g:
        raise HTTPException(status_code=404, detail="Goal not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(g, field, val)
    db.commit()
    db.refresh(g)
    return {"id": g.id, "title": g.title, "completed": g.completed}


@app.delete("/api/v1/goals/{goal_id}", status_code=204)
def delete_goal(goal_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    g = db.query(StudentGoal).filter(StudentGoal.id == goal_id, StudentGoal.user_id == user.id).first()
    if not g:
        raise HTTPException(status_code=404, detail="Goal not found.")
    db.delete(g)
    db.commit()


@app.get("/api/v1/search")
def global_search(
    q: str = Query(default="", min_length=1),
    user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    term = q.strip().lower()
    results: List[Dict[str, Any]] = []

    for a in user.assessments or []:
        if term in a.title.lower() or term in a.subject.lower():
            pct = round((a.score / a.max_score) * 100, 1) if a.grading_type == "percentage" else a.score
            suffix = "%" if (a.grading_type or "percentage") == "percentage" else f" {a.grading_type.upper()}"
            results.append({"type": "Assessment", "id": a.id, "title": a.title, "subtitle": f"{a.subject} • {pct}{suffix}", "path": f"/app/academics?selected={a.id}"})
    for s in user.skills or []:
        if term in s.name.lower() or term in s.category.lower():
            results.append({"type": "Skill", "id": s.id, "title": s.name, "subtitle": s.category, "path": "/app/skills"})
    for p in user.projects or []:
        if term in p.name.lower() or term in p.description.lower():
            results.append({"type": "Project", "id": p.id, "title": p.name, "subtitle": p.status, "path": f"/app/projects?selected={p.id}"})
    for act in user.action_items or []:
        if term in act.title.lower():
            results.append({"type": "Action", "id": act.id, "title": act.title, "subtitle": act.priority, "path": "/app/insights"})
    for doc in user.documents or []:
        if term in doc.original_filename.lower() or term in doc.category.lower():
            results.append({"type": "Document", "id": doc.id, "title": doc.original_filename, "subtitle": f"{doc.category} • {doc.processing_status}", "path": "/app/documents"})

    return {"query": q, "results": results[:12]}


# ---------------- ACADEMICS (FULL CRUD) ----------------

def _serialize_assessment(a: Assessment) -> Dict[str, Any]:
    pct = round((a.score / a.max_score) * 100.0, 1) if (a.grading_type or "percentage") == "percentage" and a.max_score > 0 else a.score
    return {
        "id": a.id,
        "title": a.title,
        "subject": a.subject,
        "assessment_type": a.assessment_type,
        "grading_type": a.grading_type or "percentage",
        "score": a.score,
        "max_score": a.max_score,
        "weightage": a.weightage,
        "percentage": pct,
        "date_taken": a.date_taken,
        "semester": a.semester,
        "topics_strong": a.topics_strong or [],
        "topics_weak": a.topics_weak or [],
        "linked_skills": a.linked_skills or [],
        "notes": a.notes,
    }


def _mark_skill_evidence_for_review(evidences: List[SkillEvidence], provenance: str) -> None:
    for evidence in evidences:
        evidence.verified = False
        evidence.review_required = True
        evidence.verification_provenance = provenance


def _sync_assessment_skill_evidence(db: Session, user: User, item: Assessment) -> None:
    skill_ids = [s.id for s in db.query(Skill).filter(Skill.user_id == user.id).all()]
    existing: List[SkillEvidence] = []
    if skill_ids:
        existing = db.query(SkillEvidence).filter(
            SkillEvidence.skill_id.in_(skill_ids),
            SkillEvidence.source_type == "assessment",
            SkillEvidence.source_id == item.id,
        ).all()
    can_verify = (item.grading_type or "percentage") == "percentage" and item.max_score > 0
    percentage = round((item.score / item.max_score) * 100.0, 1) if can_verify else 0.0
    linked_skills: Dict[int, Skill] = {}
    if can_verify:
        for skill_name in item.linked_skills or []:
            skill = db.query(Skill).filter(Skill.user_id == user.id, Skill.name == skill_name).first()
            if skill:
                linked_skills[skill.id] = skill

    pending_skill_ids = set(linked_skills)
    for evidence in existing:
        if (
            evidence.verification_provenance not in TRUSTED_EVIDENCE_PROVENANCE
            or evidence.review_required
            or not evidence.verified
        ):
            _mark_skill_evidence_for_review(
                [evidence],
                evidence.verification_provenance
                if evidence.verification_provenance not in TRUSTED_EVIDENCE_PROVENANCE
                else "source_changed",
            )
            continue
        if evidence.skill_id not in pending_skill_ids:
            _mark_skill_evidence_for_review([evidence], "source_changed")
            continue
        evidence.title = f"{item.title} ({percentage}%)"
        evidence.score_contribution = percentage
        evidence.recorded_at = item.date_taken
        evidence.verified = True
        evidence.verification_provenance = "assessment_record"
        evidence.review_required = False
        pending_skill_ids.remove(evidence.skill_id)

    for skill_id in pending_skill_ids:
        db.add(
            SkillEvidence(
                skill_id=skill_id,
                source_type="assessment",
                source_id=item.id,
                title=f"{item.title} ({percentage}%)",
                score_contribution=percentage,
                verified=True,
                verification_provenance="assessment_record",
                review_required=False,
                recorded_at=item.date_taken,
            )
        )


@app.get("/api/v1/academics")
def list_assessments(
    subject: Optional[str] = Query(default=None),
    assessment_type: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    q = db.query(Assessment).filter(Assessment.user_id == user.id)
    if subject and subject != "All":
        q = q.filter(Assessment.subject == subject)
    if assessment_type and assessment_type != "All":
        q = q.filter(Assessment.assessment_type == assessment_type)

    all_matching = q.order_by(Assessment.date_taken.desc(), Assessment.id.desc()).all()
    paginated = all_matching[offset : offset + limit]

    subject_totals: Dict[str, List[float]] = {}
    for a in all_matching:
        if (a.grading_type or "percentage") == "percentage" and a.max_score > 0:
            pct = round((a.score / a.max_score) * 100.0, 1)
            subject_totals.setdefault(a.subject, []).append(pct)

    subject_breakdown = [
        {"subject": subj, "average": round(sum(vals) / len(vals), 1), "count": len(vals)}
        for subj, vals in subject_totals.items()
    ]

    return {
        "total": len(all_matching),
        "assessments": [_serialize_assessment(a) for a in paginated],
        "subject_breakdown": subject_breakdown,
        "explanation": generate_academic_explanation(all_matching),
    }


@app.get("/api/v1/academics/{assessment_id}")
def get_assessment(assessment_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    item = db.query(Assessment).filter(Assessment.id == assessment_id, Assessment.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Assessment not found.")
    return _serialize_assessment(item)


@app.post("/api/v1/academics", status_code=201)
def create_assessment(
    payload: AssessmentCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    if payload.score > payload.max_score and payload.grading_type == "percentage":
        raise HTTPException(status_code=422, detail="Score cannot exceed max_score.")
    item = Assessment(user_id=user.id, **payload.model_dump())
    db.add(item)
    db.flush()
    _sync_assessment_skill_evidence(db, user, item)
    ser = _serialize_assessment(item)
    log_activity(db, user.id, "assessment", f"Logged {item.title} ({ser['percentage']}%)", f"{item.subject} • {item.assessment_type}")
    db.commit()
    db.refresh(item)
    return {**ser, "message": "Assessment logged and linked to skill evidence."}


@app.put("/api/v1/academics/{assessment_id}")
def update_assessment(
    assessment_id: int,
    payload: AssessmentUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    item = db.query(Assessment).filter(Assessment.id == assessment_id, Assessment.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Assessment not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, val)
    if item.score > item.max_score and (item.grading_type or "percentage") == "percentage":
        raise HTTPException(status_code=422, detail="Score cannot exceed max_score.")
    _sync_assessment_skill_evidence(db, user, item)
    log_activity(db, user.id, "assessment", f"Updated {item.title}", f"{item.subject}")
    db.commit()
    db.refresh(item)
    return _serialize_assessment(item)


@app.delete("/api/v1/academics/{assessment_id}", status_code=204)
def delete_assessment(
    assessment_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    item = db.query(Assessment).filter(Assessment.id == assessment_id, Assessment.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Assessment not found.")
    skill_ids = [s.id for s in db.query(Skill).filter(Skill.user_id == user.id).all()]
    if skill_ids:
        linked_evidence = db.query(SkillEvidence).filter(
            SkillEvidence.skill_id.in_(skill_ids),
            SkillEvidence.source_type == "assessment",
            SkillEvidence.source_id == item.id,
        ).all()
        _mark_skill_evidence_for_review(linked_evidence, "source_missing")
    db.delete(item)
    db.commit()


# ---------------- SKILLS & EVIDENCE (FULL CRUD) ----------------

@app.get("/api/v1/skills")
def list_skills(user: User = Depends(get_current_user)) -> Dict[str, Any]:
    metrics = [compute_skill_verified_metrics(s) for s in user.skills]
    benchmark = get_role_benchmark(user.target_role)
    metric_map = {m["name"].lower(): m for m in metrics}

    radar_data = []
    for req in benchmark["skills"]:
        m = metric_map.get(req["skill"].lower())
        radar_data.append(
            {
                "skill": req["skill"],
                "verified": m["verified_level"] if (m and m["verified_level"] is not None) else 0,
                "self_reported": m["self_reported_level"] if m else 0,
                "target": req["target_level"],
            }
        )

    categories: Dict[str, List[float]] = {}
    for m in metrics:
        categories.setdefault(m["category"], []).append(m["verified_level"] or 0.0)
    category_distribution = [
        {"category": cat, "verified_avg": round(sum(vals) / len(vals), 1), "count": len(vals)}
        for cat, vals in categories.items()
    ]

    return {
        "target_role": user.target_role,
        "skills": metrics,
        "radar_data": radar_data,
        "category_distribution": category_distribution,
    }


@app.get("/api/v1/skills/{skill_id}")
def get_skill(skill_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    skill = db.query(Skill).filter(Skill.id == skill_id, Skill.user_id == user.id).first()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found.")
    return compute_skill_verified_metrics(skill)


@app.post("/api/v1/skills", status_code=201)
def create_skill(
    payload: SkillCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    existing = db.query(Skill).filter(Skill.user_id == user.id, Skill.name.ilike(payload.name.strip())).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Skill '{payload.name.strip()}' already exists.")

    skill = Skill(
        user_id=user.id,
        name=payload.name.strip(),
        category=payload.category,
        self_reported_level=payload.self_reported_level,
    )
    db.add(skill)
    log_activity(db, user.id, "skill", f"Added skill claim: {skill.name}", "Unverified until evidence is attached")
    db.commit()
    db.refresh(skill)
    return compute_skill_verified_metrics(skill)


@app.put("/api/v1/skills/{skill_id}")
def update_skill(
    skill_id: int,
    payload: SkillUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    skill = db.query(Skill).filter(Skill.id == skill_id, Skill.user_id == user.id).first()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found.")
    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates and updates["name"]:
        new_name = updates["name"].strip()
        dup = (
            db.query(Skill)
            .filter(Skill.user_id == user.id, Skill.id != skill_id, Skill.name.ilike(new_name))
            .first()
        )
        if dup:
            raise HTTPException(status_code=409, detail=f"Skill '{new_name}' already exists.")
    for field, val in updates.items():
        setattr(skill, field, val.strip() if isinstance(val, str) else val)
    db.commit()
    db.refresh(skill)
    return compute_skill_verified_metrics(skill)


@app.delete("/api/v1/skills/{skill_id}", status_code=204)
def delete_skill(skill_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    skill = db.query(Skill).filter(Skill.id == skill_id, Skill.user_id == user.id).first()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found.")
    db.delete(skill)
    db.commit()


@app.post("/api/v1/skills/{skill_id}/evidence", status_code=201)
def add_skill_evidence(
    skill_id: int,
    payload: SkillEvidenceCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    skill = db.query(Skill).filter(Skill.id == skill_id, Skill.user_id == user.id).first()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found.")
    ev = SkillEvidence(skill_id=skill.id, **payload.model_dump())
    ev.verified = False
    ev.verification_provenance = "self_reported"
    ev.review_required = False
    db.add(ev)
    log_activity(db, user.id, "skill", f"Added evidence for {skill.name}", payload.title)
    db.commit()
    db.refresh(skill)
    return compute_skill_verified_metrics(skill)


@app.put("/api/v1/skills/{skill_id}/evidence/{evidence_id}")
def update_skill_evidence(
    skill_id: int,
    evidence_id: int,
    payload: SkillEvidenceUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    skill = db.query(Skill).filter(Skill.id == skill_id, Skill.user_id == user.id).first()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found.")
    ev = db.query(SkillEvidence).filter(SkillEvidence.id == evidence_id, SkillEvidence.skill_id == skill.id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Skill evidence not found.")
    if (
        ev.verified
        and not ev.review_required
        and ev.verification_provenance in TRUSTED_EVIDENCE_PROVENANCE
    ):
        raise HTTPException(
            status_code=409,
            detail="This evidence is managed by its linked assessment or project. Update that source record instead.",
        )
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(ev, field, val)
    db.commit()
    db.refresh(skill)
    return compute_skill_verified_metrics(skill)


@app.delete("/api/v1/skills/{skill_id}/evidence/{evidence_id}", status_code=204)
def delete_skill_evidence(
    skill_id: int,
    evidence_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    skill = db.query(Skill).filter(Skill.id == skill_id, Skill.user_id == user.id).first()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found.")
    ev = db.query(SkillEvidence).filter(SkillEvidence.id == evidence_id, SkillEvidence.skill_id == skill.id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Skill evidence not found.")
    db.delete(ev)
    db.commit()


# ---------------- PROJECTS & EVIDENCE (FULL CRUD) ----------------

def _serialize_project(p: Project) -> Dict[str, Any]:
    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "technologies": p.technologies or [],
        "github_url": p.github_url,
        "live_url": p.live_url,
        "status": p.status,
        "skills_demonstrated": p.skills_demonstrated or [],
        "evidence_summary": p.evidence_summary,
        "evidence_attachments": p.evidence_attachments or [],
        "outcomes": p.outcomes,
        "evaluation_score": p.evaluation_score,
        "evaluation_notes": p.evaluation_notes or {},
    }


def _sync_project_skill_evidence(db: Session, user: User, project: Project, score: float) -> None:
    skill_ids = [s.id for s in db.query(Skill).filter(Skill.user_id == user.id).all()]
    existing = (
        db.query(SkillEvidence)
        .filter(
            SkillEvidence.skill_id.in_(skill_ids),
            SkillEvidence.source_type == "project",
            SkillEvidence.source_id == project.id,
        )
        .all()
        if skill_ids
        else []
    )

    linked_skills: Dict[int, Skill] = {}
    if project.status == "Completed":
        for skill_name in project.skills_demonstrated or []:
            skill = db.query(Skill).filter(Skill.user_id == user.id, Skill.name == skill_name).first()
            if skill:
                linked_skills[skill.id] = skill

    recorded_at = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    pending_skill_ids = set(linked_skills)
    for evidence in existing:
        if (
            evidence.verification_provenance not in TRUSTED_EVIDENCE_PROVENANCE
            or evidence.review_required
            or not evidence.verified
        ):
            _mark_skill_evidence_for_review(
                [evidence],
                evidence.verification_provenance
                if evidence.verification_provenance not in TRUSTED_EVIDENCE_PROVENANCE
                else "source_changed",
            )
            continue
        if evidence.skill_id not in pending_skill_ids:
            _mark_skill_evidence_for_review([evidence], "source_changed")
            continue
        evidence.title = project.name
        evidence.score_contribution = score
        evidence.recorded_at = recorded_at
        evidence.verified = True
        evidence.verification_provenance = "project_record"
        evidence.review_required = False
        pending_skill_ids.remove(evidence.skill_id)

    for skill_id in pending_skill_ids:
        db.add(
            SkillEvidence(
                skill_id=skill_id,
                source_type="project",
                source_id=project.id,
                title=project.name,
                score_contribution=score,
                verified=True,
                verification_provenance="project_record",
                review_required=False,
                recorded_at=recorded_at,
            )
        )


@app.get("/api/v1/projects")
def list_projects(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    q = db.query(Project).filter(Project.user_id == user.id)
    if status_filter and status_filter != "All":
        q = q.filter(Project.status == status_filter)
    projects = q.order_by(Project.id.desc()).all()
    return {"projects": [_serialize_project(p) for p in projects]}


@app.get("/api/v1/projects/{project_id}")
def get_project(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    project = db.query(Project).filter(Project.id == project_id, Project.user_id == user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    return _serialize_project(project)


@app.post("/api/v1/projects", status_code=201)
def create_project(
    payload: ProjectCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    project = Project(user_id=user.id, **payload.model_dump())
    eval_result = evaluate_project_evidence(project)
    project.evaluation_score = eval_result["score"]
    project.evaluation_notes = eval_result
    db.add(project)
    db.flush()
    _sync_project_skill_evidence(db, user, project, eval_result["score"])
    log_activity(db, user.id, "project", f"Added project: {project.name}", f"Status: {project.status}")
    db.commit()
    db.refresh(project)
    return {**_serialize_project(project), "evaluation": eval_result}


@app.put("/api/v1/projects/{project_id}")
def update_project(
    project_id: int,
    payload: ProjectUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    project = db.query(Project).filter(Project.id == project_id, Project.user_id == user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(project, field, val)
    eval_result = evaluate_project_evidence(project)
    project.evaluation_score = eval_result["score"]
    project.evaluation_notes = eval_result
    _sync_project_skill_evidence(db, user, project, eval_result["score"])
    log_activity(db, user.id, "project", f"Updated project: {project.name}", f"Status: {project.status}")
    db.commit()
    db.refresh(project)
    return {**_serialize_project(project), "evaluation": eval_result}


@app.delete("/api/v1/projects/{project_id}", status_code=204)
def delete_project(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    project = db.query(Project).filter(Project.id == project_id, Project.user_id == user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    skill_ids = [s.id for s in db.query(Skill).filter(Skill.user_id == user.id).all()]
    if skill_ids:
        linked_evidence = db.query(SkillEvidence).filter(
            SkillEvidence.skill_id.in_(skill_ids),
            SkillEvidence.source_type == "project",
            SkillEvidence.source_id == project.id,
        ).all()
        _mark_skill_evidence_for_review(linked_evidence, "source_missing")
    db.delete(project)
    db.commit()


# ---------------- AI INTERVIEW COACH (FULL CRUD + AI PROVIDERS) ----------------

def _serialize_interview(s: InterviewSession) -> Dict[str, Any]:
    return {
        "id": s.id,
        "target_role": s.target_role,
        "difficulty": s.difficulty,
        "category": s.category,
        "question": s.question,
        "answer": s.answer,
        "relevance_score": s.relevance_score,
        "technical_accuracy_score": s.technical_accuracy_score,
        "clarity_score": s.clarity_score,
        "structure_score": s.structure_score,
        "overall_score": s.overall_score,
        "areas_to_improve": s.areas_to_improve or [],
        "suggested_approach": s.suggested_approach,
        "evaluation_mode": s.evaluation_mode,
        "ai_provider": s.ai_provider or "none",
        "ai_model": s.ai_model or "",
        "feedback_payload": s.feedback_payload or {},
        "created_at": s.created_at.strftime("%Y-%m-%d") if s.created_at else "",
    }


@app.get("/api/v1/interviews")
def list_interviews(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    sessions = (
        db.query(InterviewSession)
        .filter(InterviewSession.user_id == user.id)
        .order_by(InterviewSession.id.desc())
        .all()
    )
    return {"sessions": [_serialize_interview(s) for s in sessions]}


@app.get("/api/v1/interviews/{session_id}")
def get_interview(session_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    s = db.query(InterviewSession).filter(InterviewSession.id == session_id, InterviewSession.user_id == user.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    return _serialize_interview(s)


@app.delete("/api/v1/interviews/{session_id}", status_code=204)
def delete_interview(session_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    s = db.query(InterviewSession).filter(InterviewSession.id == session_id, InterviewSession.user_id == user.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    db.delete(s)
    db.commit()


@app.post("/api/v1/interviews/question")
def generate_interview_question(
    payload: InterviewQuestionRequest,
    _user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    return pick_interview_question(payload.target_role, payload.difficulty, payload.category)


@app.post("/api/v1/interviews/submit", status_code=201)
async def submit_interview_answer(
    payload: InterviewSubmitRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    clean_question = sanitize_ai_input(payload.question, 1000)
    clean_answer = sanitize_ai_input(payload.answer, 4000)

    rubric = evaluate_interview_answer(
        target_role=payload.target_role,
        difficulty=payload.difficulty,
        category=payload.category,
        question=clean_question,
        answer=clean_answer,
    )

    allow_ai = bool((user.privacy_prefs or {}).get("allow_ai_evidence_analysis", False))
    ai_notice = ""
    if not allow_ai:
        eval_mode = "deterministic-rubric"
        ai_provider_name = "none"
        ai_model_name = ""
        ai_notice = "External AI disabled in privacy preferences; evaluated via deterministic rubric."
        feedback_payload = {
            "overall_evaluation": rubric["overall_evaluation"],
            "evaluation_dimensions": rubric["evaluation_dimensions"],
            "strengths": rubric["strengths"],
            "weaknesses": rubric["weaknesses"],
            "missing_concepts": rubric["missing_concepts"],
            "improved_sample_answer": rubric["improved_sample_answer"],
            "learning_recommendations": rubric["learning_recommendations"],
            "ai_notice": ai_notice,
        }
        areas = rubric["weaknesses"]
        approach = rubric["improved_sample_answer"]
    else:
        ai_resp = await ai_service.generate_structured(
            system_prompt=(
                "You are an objective technical interview coach. Evaluate the student's written response honestly. "
                "Do NOT invent voice/audio metrics or alter verified skills. "
                "Return strict JSON with keys: "
                "overall_evaluation (str), "
                "evaluation_dimensions ({technical_correctness, conceptual_understanding, clarity_of_explanation, problem_solving_approach, communication_quality} each 0-100), "
                "strengths ([str]), weaknesses ([str]), missing_concepts ([str]), "
                "improved_sample_answer (str), learning_recommendations ([str])."
            ),
            user_prompt=(
                f"Target Role: {payload.target_role}\nDifficulty: {payload.difficulty}\n"
                f"Category: {payload.category}\nQuestion: {clean_question}\nStudent Answer: {clean_answer}"
            ),
            schema_cls=InterviewEvaluationSchema,
            user_id=user.id,
        )

        if ai_resp.status == "ok" and ai_resp.data:
            eval_mode = f"ai-{ai_resp.provider}"
            ai_provider_name = ai_resp.provider
            ai_model_name = ai_resp.model
            dims = ai_resp.data["evaluation_dimensions"]
            ai_notice = f"Evaluated by {ai_resp.provider} ({ai_resp.model}). Practice feedback does not modify verified skill scores."
            feedback_payload = {
                "overall_evaluation": ai_resp.data["overall_evaluation"],
                "evaluation_dimensions": dims,
                "strengths": ai_resp.data["strengths"],
                "weaknesses": ai_resp.data["weaknesses"],
                "missing_concepts": ai_resp.data["missing_concepts"],
                "improved_sample_answer": ai_resp.data["improved_sample_answer"],
                "learning_recommendations": ai_resp.data["learning_recommendations"],
                "token_usage": {
                    "prompt_tokens": ai_resp.prompt_tokens,
                    "completion_tokens": ai_resp.completion_tokens,
                },
                "ai_notice": ai_notice,
            }
            # Update display scores from structured AI dimensions for this practice session only
            rubric["relevance_score"] = round(dims["conceptual_understanding"], 1)
            rubric["technical_accuracy_score"] = round(dims["technical_correctness"], 1)
            rubric["clarity_score"] = round(dims["clarity_of_explanation"], 1)
            rubric["structure_score"] = round(dims["problem_solving_approach"], 1)
            rubric["overall_score"] = round(sum(dims.values()) / 5.0, 1)
            areas = ai_resp.data["weaknesses"]
            approach = ai_resp.data["improved_sample_answer"]
        else:
            eval_mode = "deterministic-rubric" if ai_resp.status == "unconfigured" else "deterministic-fallback"
            ai_provider_name = "none"
            ai_model_name = ""
            ai_notice = ai_resp.error_message or "Using deterministic text rubric."
            feedback_payload = {
                "overall_evaluation": rubric["overall_evaluation"],
                "evaluation_dimensions": rubric["evaluation_dimensions"],
                "strengths": rubric["strengths"],
                "weaknesses": rubric["weaknesses"],
                "missing_concepts": rubric["missing_concepts"],
                "improved_sample_answer": rubric["improved_sample_answer"],
                "learning_recommendations": rubric["learning_recommendations"],
                "ai_notice": ai_notice,
            }
            areas = rubric["weaknesses"]
            approach = rubric["improved_sample_answer"]

    # Practice interview sessions are persisted strictly in interview_sessions
    # and NEVER automatically inflate verified practical skills.
    session = InterviewSession(
        user_id=user.id,
        target_role=payload.target_role,
        difficulty=payload.difficulty,
        category=payload.category,
        question=clean_question,
        answer=clean_answer,
        relevance_score=rubric["relevance_score"],
        technical_accuracy_score=rubric["technical_accuracy_score"],
        clarity_score=rubric["clarity_score"],
        structure_score=rubric["structure_score"],
        overall_score=rubric["overall_score"],
        areas_to_improve=areas,
        suggested_approach=approach,
        evaluation_mode=eval_mode,
        ai_provider=ai_provider_name,
        ai_model=ai_model_name,
        feedback_payload=feedback_payload,
    )
    db.add(session)

    log_activity(db, user.id, "interview", f"Completed {payload.category} Mock Interview ({rubric['overall_score']}%)", payload.target_role)
    db.commit()
    db.refresh(session)

    return {
        "session_id": session.id,
        **rubric,
        "areas_to_improve": session.areas_to_improve,
        "suggested_approach": session.suggested_approach,
        "evaluation_mode": session.evaluation_mode,
        "ai_provider": session.ai_provider,
        "ai_model": session.ai_model,
        "feedback_payload": session.feedback_payload,
    }


# ---------------- AI INSIGHTS & ACTION PLAN (FULL CRUD) ----------------

@app.get("/api/v1/insights")
@app.post("/api/v1/insights/generate")
async def get_insights(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    bundle = await generate_ai_insights_with_provider(user)
    ai_stat = await ai_service.status()
    actions = db.query(ActionItem).filter(ActionItem.user_id == user.id).order_by(ActionItem.id.asc()).all()
    return {
        **bundle,
        "ai_status": ai_stat,
        "action_items": [
            {
                "id": a.id,
                "title": a.title,
                "category": a.category,
                "priority": a.priority,
                "estimated_time": a.estimated_time,
                "why_it_matters": a.why_it_matters,
                "expected_benefit": a.expected_benefit,
                "source_evidence": a.source_evidence,
                "completed": a.completed,
                "due_label": a.due_label,
            }
            for a in actions
        ],
    }


@app.post("/api/v1/actions", status_code=201)
def create_action_item(
    payload: ActionItemCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    item = ActionItem(user_id=user.id, **payload.model_dump())
    db.add(item)
    log_activity(db, user.id, "action", f"Added action item: {item.title}", item.priority)
    db.commit()
    db.refresh(item)
    return {"id": item.id, "title": item.title}


@app.put("/api/v1/actions/{action_id}")
def update_action_item(
    action_id: int,
    payload: ActionItemUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    item = db.query(ActionItem).filter(ActionItem.id == action_id, ActionItem.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, val)
    db.commit()
    db.refresh(item)
    return {"id": item.id, "title": item.title, "completed": item.completed}


@app.patch("/api/v1/actions/{action_id}")
def toggle_action_item(
    action_id: int,
    payload: ActionItemToggle,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    item = db.query(ActionItem).filter(ActionItem.id == action_id, ActionItem.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found.")
    item.completed = payload.completed
    item.due_label = "Completed" if payload.completed else "Active"
    if payload.completed:
        log_activity(db, user.id, "action", f"Completed Action: {item.title}", item.category)
    db.commit()
    return {"id": item.id, "completed": item.completed}


@app.delete("/api/v1/actions/{action_id}", status_code=204)
def delete_action_item(action_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    item = db.query(ActionItem).filter(ActionItem.id == action_id, ActionItem.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found.")
    db.delete(item)
    db.commit()


# ---------------- CAREER ROADMAP & CUSTOM MILESTONES ----------------

@app.get("/api/v1/roadmap")
def get_roadmap(
    role: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    selected_role = role or user.target_role
    benchmark = get_role_benchmark(selected_role)
    skill_metrics = {m["name"].lower(): m for m in (compute_skill_verified_metrics(s) for s in user.skills)}

    comparison = []
    for req in benchmark["skills"]:
        m = skill_metrics.get(req["skill"].lower())
        verified = m["verified_level"] if (m and m["verified_level"] is not None) else 0.0
        comparison.append(
            {
                "skill": req["skill"],
                "category": req["category"],
                "current_verified": verified,
                "target": req["target_level"],
                "met": verified >= req["target_level"],
            }
        )

    milestones_enriched = []
    for idx, ms in enumerate(benchmark["milestones"], start=1):
        req_met = sum(
            1
            for r in ms["required_skills"]
            if (skill_metrics.get(r.lower(), {}).get("verified_level") or 0) >= 72
        )
        progress = round((req_met / max(1, len(ms["required_skills"]))) * 100)
        milestones_enriched.append(
            {
                "step": idx,
                **ms,
                "progress_percent": progress,
                "status": "Completed" if progress == 100 else ("In Progress" if progress > 0 else "Upcoming"),
            }
        )

    custom_milestones = (
        db.query(StudentMilestone)
        .filter(StudentMilestone.user_id == user.id, StudentMilestone.target_role == selected_role)
        .order_by(StudentMilestone.id.asc())
        .all()
    )

    return {
        "available_roles": list(ROLE_BENCHMARKS.keys()),
        "selected_role": benchmark["role"],
        "summary": benchmark["summary"],
        "skill_comparison": comparison,
        "milestones": milestones_enriched,
        "custom_milestones": [
            {
                "id": cm.id,
                "target_role": cm.target_role,
                "phase": cm.phase,
                "title": cm.title,
                "description": cm.description,
                "required_skills": cm.required_skills or [],
                "recommended_project": cm.recommended_project,
                "certification": cm.certification,
                "completed": cm.completed,
            }
            for cm in custom_milestones
        ],
    }


@app.post("/api/v1/roadmap/milestones", status_code=201)
def create_milestone(
    payload: MilestoneCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    ms = StudentMilestone(user_id=user.id, **payload.model_dump())
    db.add(ms)
    log_activity(db, user.id, "roadmap", f"Added milestone: {ms.title}", ms.target_role)
    db.commit()
    db.refresh(ms)
    return {"id": ms.id, "title": ms.title}


@app.put("/api/v1/roadmap/milestones/{milestone_id}")
def update_milestone(
    milestone_id: int,
    payload: MilestoneUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    ms = db.query(StudentMilestone).filter(StudentMilestone.id == milestone_id, StudentMilestone.user_id == user.id).first()
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(ms, field, val)
    db.commit()
    db.refresh(ms)
    return {"id": ms.id, "completed": ms.completed}


@app.delete("/api/v1/roadmap/milestones/{milestone_id}", status_code=204)
def delete_milestone(milestone_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    ms = db.query(StudentMilestone).filter(StudentMilestone.id == milestone_id, StudentMilestone.user_id == user.id).first()
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found.")
    db.delete(ms)
    db.commit()


# ---------------- NOTIFICATIONS & PROFILE/SETTINGS ----------------

@app.get("/api/v1/notifications")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    items = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.is_read.asc(), Notification.id.desc())
        .all()
    )
    return {
        "unread_count": sum(1 for n in items if not n.is_read),
        "notifications": [
            {
                "id": n.id,
                "category": n.category,
                "title": n.title,
                "message": n.message,
                "link_path": n.link_path,
                "is_read": n.is_read,
                "created_at": n.created_at.strftime("%Y-%m-%d") if n.created_at else "",
            }
            for n in items
        ],
    }


@app.patch("/api/v1/notifications/read-all")
def mark_all_notifications_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    db.query(Notification).filter(Notification.user_id == user.id).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read."}


@app.patch("/api/v1/notifications/{notif_id}/read")
def mark_notification_read(notif_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"id": n.id, "is_read": True}


@app.delete("/api/v1/notifications/{notif_id}", status_code=204)
def delete_notification(notif_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    db.delete(n)
    db.commit()


@app.get("/api/v1/profile")
@app.get("/api/v1/settings")
def get_settings(user: User = Depends(get_current_user)) -> Dict[str, Any]:
    return {"user": serialize_user(user)}


@app.put("/api/v1/profile")
@app.put("/api/v1/settings")
def update_settings(
    payload: UserProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    for field, val in payload.model_dump(exclude_unset=True).items():
        if field == "privacy_prefs":
            merged_preferences = dict(user.privacy_prefs or {})
            merged_preferences.update(val or {})
            val = merged_preferences
        setattr(user, field, val)
    log_activity(db, user.id, "settings", "Updated profile & career preferences", f"Role: {user.target_role}")
    db.commit()
    db.refresh(user)
    return {"user": serialize_user(user)}


# ---------------- COMMUNITY ----------------

def _require_real_community_user(user: User) -> None:
    if user.data_mode != "real" or is_community_demo_user(user):
        raise HTTPException(
            status_code=403,
            detail="Community actions are simulated in Demo mode; switch to My Data to use the community.",
        )


def _community_settings_payload(user: User) -> Dict[str, bool]:
    prefs = community_preferences(user)
    return {public_key: prefs[stored_key] for public_key, stored_key in COMMUNITY_SETTING_KEYS.items()}


def _community_pair(first_user_id: int, second_user_id: int) -> tuple[int, int]:
    return min(first_user_id, second_user_id), max(first_user_id, second_user_id)


def _community_request_payload(
    request: CommunityConnectionRequest,
    viewer_id: int,
    db: Session,
) -> Dict[str, Any]:
    other_user_id = request.recipient_user_id if request.sender_user_id == viewer_id else request.sender_user_id
    other_user = db.query(User).filter(User.id == other_user_id, User.is_active.is_(True)).first()
    if other_user and not is_blocked(db, viewer_id, other_user.id):
        profile = serialize_community_profile(other_user)
    else:
        profile = {"id": other_user_id, "display_name": "Profile unavailable", "avatar_initials": "?"}
    return {
        "id": request.id,
        "status": request.status,
        "created_at": request.created_at.isoformat() if request.created_at else "",
        "profile": profile,
        "is_incoming": request.recipient_user_id == viewer_id,
    }


@app.get("/api/v1/community/settings")
def get_community_settings(user: User = Depends(get_current_user)) -> Dict[str, Any]:
    _require_real_community_user(user)
    return {"settings": _community_settings_payload(user)}


@app.patch("/api/v1/community/settings")
def update_community_settings(
    payload: CommunitySettingsUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    prefs = dict(user.privacy_prefs or {})
    updates = payload.model_dump(exclude_unset=True)
    for public_key, value in updates.items():
        prefs[COMMUNITY_SETTING_KEYS[public_key]] = value
    user.privacy_prefs = prefs
    if updates.get("allow_discovery") is False:
        pending = (
            db.query(CommunityConnectionRequest)
            .filter(
                CommunityConnectionRequest.status == "pending",
                or_(
                    CommunityConnectionRequest.sender_user_id == user.id,
                    CommunityConnectionRequest.recipient_user_id == user.id,
                ),
            )
            .all()
        )
        for request in pending:
            request.status = "cancelled"
            request.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(user)
    return {"settings": _community_settings_payload(user)}


@app.get("/api/v1/community/leaderboard")
def community_leaderboard(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    q: Optional[str] = Query(default=None, max_length=100),
    goal: Optional[str] = Query(default=None, max_length=100),
    skill: Optional[str] = Query(default=None, max_length=100),
    education: Optional[str] = Query(default=None, max_length=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    result = get_community_leaderboard(
        db,
        user,
        page=page,
        page_size=page_size,
        q=q,
        goal=goal,
        skill=skill,
        education=education,
    )
    result["ranking_methodology"] = {
        "projects": "10 points per completed project with a repository or evidence summary, maximum 30",
        "verified_skills": "10 points per skill with verified non-interview evidence, maximum 30",
        "milestones": "5 points per completed learning milestone, maximum 20",
        "assessments": "2 points per recorded assessment, maximum 20",
        "ties": "Higher points, then earlier account creation, then lower user ID",
        "unranked": "No qualifying activity points",
    }
    result["last_updated"] = datetime.utcnow().isoformat()
    return result


@app.get("/api/v1/community/discover")
def discover_community_students(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    q: Optional[str] = Query(default=None, max_length=100),
    goal: Optional[str] = Query(default=None, max_length=100),
    skill: Optional[str] = Query(default=None, max_length=100),
    education: Optional[str] = Query(default=None, max_length=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    return get_community_discover(
        db,
        user,
        page=page,
        page_size=page_size,
        q=q,
        goal=goal,
        skill=skill,
        education=education,
    )


@app.get("/api/v1/community/profiles/{profile_user_id}")
def get_community_profile(
    profile_user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    profile = db.query(User).filter(User.id == profile_user_id, User.is_active.is_(True)).first()
    if (
        not profile
        or not community_preferences(profile)["community_public_profile"]
        or is_blocked(db, user.id, profile.id)
    ):
        raise HTTPException(status_code=404, detail="Public profile not found.")
    result = serialize_community_profile(profile)
    result["leaderboard"] = get_community_rank(db, profile)
    result["is_public_view"] = True
    return result


@app.get("/api/v1/community/network")
def get_community_network(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    connections = (
        db.query(CommunityConnection)
        .filter(or_(CommunityConnection.user_low_id == user.id, CommunityConnection.user_high_id == user.id))
        .order_by(CommunityConnection.created_at.desc())
        .all()
    )
    serialized = []
    for connection in connections:
        other_id = connection.user_high_id if connection.user_low_id == user.id else connection.user_low_id
        other = db.query(User).filter(User.id == other_id, User.is_active.is_(True)).first()
        if not other or is_blocked(db, user.id, other.id):
            continue
        serialized.append(
            {
                **serialize_community_profile(other),
                "connected_at": connection.created_at.isoformat() if connection.created_at else "",
            }
        )
    return {"connections": serialized}


@app.get("/api/v1/community/requests")
def get_community_requests(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    requests = (
        db.query(CommunityConnectionRequest)
        .filter(
            CommunityConnectionRequest.status == "pending",
            or_(
                CommunityConnectionRequest.sender_user_id == user.id,
                CommunityConnectionRequest.recipient_user_id == user.id,
            ),
        )
        .order_by(CommunityConnectionRequest.created_at.desc(), CommunityConnectionRequest.id.desc())
        .all()
    )
    serialized = [_community_request_payload(request, user.id, db) for request in requests]
    return {
        "sent": [item for item in serialized if not item["is_incoming"]],
        "received": [item for item in serialized if item["is_incoming"]],
    }


@app.post("/api/v1/community/requests", status_code=201)
def send_community_request(
    payload: CommunityRequestCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    if payload.recipient_user_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot connect with yourself.")
    recipient = (
        db.query(User)
        .filter(User.id == payload.recipient_user_id, User.is_active.is_(True))
        .first()
    )
    if not recipient or not community_preferences(recipient)["community_discoverable"]:
        raise HTTPException(status_code=404, detail="Discoverable student not found.")
    if is_blocked(db, user.id, recipient.id):
        raise HTTPException(status_code=404, detail="Discoverable student not found.")

    requests_last_hour = (
        db.query(CommunityConnectionRequest.id)
        .filter(
            CommunityConnectionRequest.sender_user_id == user.id,
            CommunityConnectionRequest.created_at >= datetime.utcnow() - timedelta(hours=1),
        )
        .count()
    )
    if requests_last_hour >= 20:
        raise HTTPException(status_code=429, detail="Connection request limit reached. Try again later.")

    low_id, high_id = _community_pair(user.id, recipient.id)
    if (
        db.query(CommunityConnection)
        .filter(CommunityConnection.user_low_id == low_id, CommunityConnection.user_high_id == high_id)
        .first()
    ):
        raise HTTPException(status_code=409, detail="You are already connected.")
    if (
        db.query(CommunityConnectionRequest)
        .filter(
            CommunityConnectionRequest.pair_low_user_id == low_id,
            CommunityConnectionRequest.pair_high_user_id == high_id,
            CommunityConnectionRequest.status == "pending",
        )
        .first()
    ):
        raise HTTPException(status_code=409, detail="A pending request already exists.")

    request = CommunityConnectionRequest(
        pair_low_user_id=low_id,
        pair_high_user_id=high_id,
        sender_user_id=user.id,
        recipient_user_id=recipient.id,
        status="pending",
    )
    db.add(request)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="A pending request already exists.")
    create_notification(
        db,
        recipient.id,
        "community",
        "New connection request",
        "A student sent you a community connection request.",
        "/app/community",
    )
    db.commit()
    db.refresh(request)
    return {"id": request.id, "status": request.status}


@app.patch("/api/v1/community/requests/{request_id}")
def update_community_request(
    request_id: int,
    payload: CommunityRequestUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    request = (
        db.query(CommunityConnectionRequest)
        .filter(CommunityConnectionRequest.id == request_id, CommunityConnectionRequest.recipient_user_id == user.id)
        .first()
    )
    if not request:
        raise HTTPException(status_code=404, detail="Connection request not found.")
    if request.status != "pending":
        raise HTTPException(status_code=409, detail="Connection request is no longer pending.")
    if is_blocked(db, request.sender_user_id, request.recipient_user_id):
        request.status = "cancelled"
        request.updated_at = datetime.utcnow()
        db.commit()
        raise HTTPException(status_code=409, detail="This request is unavailable.")

    request.status = payload.status
    request.updated_at = datetime.utcnow()
    if payload.status == "accepted":
        db.add(
            CommunityConnection(
                user_low_id=request.pair_low_user_id,
                user_high_id=request.pair_high_user_id,
            )
        )
    create_notification(
        db,
        request.sender_user_id,
        "community",
        "Connection request updated",
        "Your community connection request was accepted." if payload.status == "accepted" else "Your community connection request was declined.",
        "/app/community",
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Connection state changed; refresh and try again.")
    return {"id": request.id, "status": request.status}


@app.delete("/api/v1/community/requests/{request_id}", status_code=204)
def cancel_community_request(
    request_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    _require_real_community_user(user)
    request = (
        db.query(CommunityConnectionRequest)
        .filter(CommunityConnectionRequest.id == request_id, CommunityConnectionRequest.sender_user_id == user.id)
        .first()
    )
    if not request:
        raise HTTPException(status_code=404, detail="Connection request not found.")
    if request.status != "pending":
        raise HTTPException(status_code=409, detail="Only pending requests can be cancelled.")
    request.status = "cancelled"
    request.updated_at = datetime.utcnow()
    db.commit()


@app.delete("/api/v1/community/network/{other_user_id}", status_code=204)
def remove_community_connection(
    other_user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    _require_real_community_user(user)
    if other_user_id == user.id:
        raise HTTPException(status_code=400, detail="Invalid connection.")
    low_id, high_id = _community_pair(user.id, other_user_id)
    connection = (
        db.query(CommunityConnection)
        .filter(CommunityConnection.user_low_id == low_id, CommunityConnection.user_high_id == high_id)
        .first()
    )
    if not connection:
        raise HTTPException(status_code=404, detail="Connection not found.")
    db.delete(connection)
    db.commit()


@app.get("/api/v1/community/blocks")
def get_community_blocks(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_real_community_user(user)
    blocks = (
        db.query(CommunityBlock)
        .filter(CommunityBlock.blocker_user_id == user.id)
        .order_by(CommunityBlock.created_at.desc())
        .all()
    )
    return {
        "blocked": [
            {
                "id": block.blocked_user_id,
                "display_name": (
                    db.query(User.full_name).filter(User.id == block.blocked_user_id).scalar()
                    or "Unavailable profile"
                ),
            }
            for block in blocks
        ]
    }


@app.post("/api/v1/community/blocks/{other_user_id}", status_code=201)
def block_community_user(
    other_user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    _require_real_community_user(user)
    if other_user_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot block yourself.")
    other = db.query(User.id).filter(User.id == other_user_id, User.is_active.is_(True)).first()
    if not other:
        raise HTTPException(status_code=404, detail="Student not found.")
    existing = (
        db.query(CommunityBlock)
        .filter(CommunityBlock.blocker_user_id == user.id, CommunityBlock.blocked_user_id == other_user_id)
        .first()
    )
    if existing:
        return {"status": "blocked"}
    db.add(CommunityBlock(blocker_user_id=user.id, blocked_user_id=other_user_id))
    low_id, high_id = _community_pair(user.id, other_user_id)
    connection = (
        db.query(CommunityConnection)
        .filter(CommunityConnection.user_low_id == low_id, CommunityConnection.user_high_id == high_id)
        .first()
    )
    if connection:
        db.delete(connection)
    pending = (
        db.query(CommunityConnectionRequest)
        .filter(
            CommunityConnectionRequest.pair_low_user_id == low_id,
            CommunityConnectionRequest.pair_high_user_id == high_id,
            CommunityConnectionRequest.status == "pending",
        )
        .all()
    )
    for request in pending:
        request.status = "cancelled"
        request.updated_at = datetime.utcnow()
    db.commit()
    return {"status": "blocked"}


@app.delete("/api/v1/community/blocks/{other_user_id}", status_code=204)
def unblock_community_user(
    other_user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    _require_real_community_user(user)
    block = (
        db.query(CommunityBlock)
        .filter(CommunityBlock.blocker_user_id == user.id, CommunityBlock.blocked_user_id == other_user_id)
        .first()
    )
    if not block:
        raise HTTPException(status_code=404, detail="Block not found.")
    db.delete(block)
    db.commit()


@app.post("/api/v1/community/reports", status_code=201)
def report_community_user(
    payload: CommunityReportCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, int]:
    _require_real_community_user(user)
    if payload.reported_user_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot report yourself.")
    reported = db.query(User.id).filter(User.id == payload.reported_user_id, User.is_active.is_(True)).first()
    if not reported:
        raise HTTPException(status_code=404, detail="Student not found.")
    reports_today = (
        db.query(CommunityReport.id)
        .filter(
            CommunityReport.reporter_user_id == user.id,
            CommunityReport.created_at >= datetime.utcnow() - timedelta(days=1),
        )
        .count()
    )
    if reports_today >= 5:
        raise HTTPException(status_code=429, detail="Report limit reached. Try again later.")
    report = CommunityReport(
        reporter_user_id=user.id,
        reported_user_id=payload.reported_user_id,
        category=payload.category,
        description=payload.description.strip(),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {"id": report.id}


# ---------------- DOCUMENT INTELLIGENCE (SECURE UPLOAD + FULL CRUD) ----------------

def _serialize_document(doc: UploadedDocument) -> Dict[str, Any]:
    return {
        "id": doc.id,
        "original_filename": doc.original_filename,
        "category": doc.category,
        "mime_type": doc.mime_type,
        "extension": doc.extension,
        "file_size": doc.file_size,
        "processing_status": doc.processing_status,
        "page_count": doc.page_count,
        "extracted_text": doc.extracted_text or "",
        "error_reason": doc.error_reason or "",
        "created_at": doc.created_at.strftime("%Y-%m-%d %H:%M") if doc.created_at else "",
        "extracted_fields": [
            {
                "id": f.id,
                "field_type": f.field_type,
                "field_value": f.field_value,
                "confidence_note": f.confidence_note,
                "review_status": f.review_status,
            }
            for f in (doc.extracted_fields or [])
        ],
    }


@app.get("/api/v1/documents")
def list_documents(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    docs = (
        db.query(UploadedDocument)
        .filter(UploadedDocument.user_id == user.id)
        .order_by(UploadedDocument.id.desc())
        .all()
    )
    return {"documents": [_serialize_document(d) for d in docs]}


@app.post("/api/v1/documents", status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    category: str = Form(default="Resume"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    try:
        raw_bytes = await read_upload_limited(file, settings.MAX_UPLOAD_SIZE_BYTES)
    except UploadTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    try:
        safe_name, ext, sha256_hash = validate_and_hash_upload(
            file.filename or "document",
            file.content_type or "",
            raw_bytes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    duplicate = (
        db.query(UploadedDocument)
        .filter(UploadedDocument.user_id == user.id, UploadedDocument.sha256_hash == sha256_hash)
        .first()
    )
    if duplicate:
        raise HTTPException(status_code=409, detail=f"Duplicate upload: '{duplicate.original_filename}' already exists.")

    try:
        stored_filename = save_private_file(raw_bytes, ext, user.id)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    extraction = extract_document_content(raw_bytes, ext)

    doc = UploadedDocument(
        user_id=user.id,
        original_filename=safe_name,
        stored_filename=stored_filename,
        category=category.strip() or "Resume",
        mime_type=file.content_type or "application/octet-stream",
        extension=ext,
        file_size=len(raw_bytes),
        sha256_hash=sha256_hash,
        processing_status=str(extraction["status"]),
        page_count=int(extraction["page_count"]),  # type: ignore[arg-type]
        extracted_text=str(extraction["extracted_text"]),
        error_reason=str(extraction["error_reason"]),
    )
    db.add(doc)
    db.flush()

    for f in extraction["fields"]:  # type: ignore[attr-defined]
        db.add(
            ExtractedProfileField(
                document_id=doc.id,
                user_id=user.id,
                field_type=f["field_type"],
                field_value=f["field_value"],
                confidence_note=f["confidence_note"],
                review_status="pending",
            )
        )

    log_activity(db, user.id, "document", f"Uploaded {safe_name}", f"Status: {doc.processing_status}")
    db.commit()
    db.refresh(doc)
    return _serialize_document(doc)


@app.get("/api/v1/documents/{doc_id}")
def get_document(doc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Dict[str, Any]:
    doc = db.query(UploadedDocument).filter(UploadedDocument.id == doc_id, UploadedDocument.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    return _serialize_document(doc)


@app.patch("/api/v1/documents/{doc_id}")
def update_document_category(
    doc_id: int,
    payload: DocumentCategoryUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    doc = db.query(UploadedDocument).filter(UploadedDocument.id == doc_id, UploadedDocument.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    doc.category = payload.category.strip()
    db.commit()
    db.refresh(doc)
    return _serialize_document(doc)


@app.patch("/api/v1/documents/{doc_id}/fields/{field_id}")
def review_extracted_field(
    doc_id: int,
    field_id: int,
    payload: ExtractedFieldReviewRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    doc = db.query(UploadedDocument).filter(UploadedDocument.id == doc_id, UploadedDocument.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    field = (
        db.query(ExtractedProfileField)
        .filter(ExtractedProfileField.id == field_id, ExtractedProfileField.document_id == doc.id)
        .first()
    )
    if not field:
        raise HTTPException(status_code=404, detail="Extracted field not found.")
    if payload.action not in ("confirm", "reject"):
        raise HTTPException(status_code=422, detail="Action must be 'confirm' or 'reject'.")
    if payload.field_value is not None:
        field_value = payload.field_value.strip()
        if payload.action == "confirm" and not field_value:
            raise HTTPException(status_code=422, detail="A confirmed field cannot be empty.")
        field.field_value = field_value

    field.review_status = "confirmed" if payload.action == "confirm" else "rejected"

    # Confirming an extracted skill adds it as unverified (never auto-verified!)
    if payload.action == "confirm" and field.field_type == "skill":
        existing = db.query(Skill).filter(Skill.user_id == user.id, Skill.name.ilike(field.field_value)).first()
        if not existing:
            db.add(
                Skill(
                    user_id=user.id,
                    name=field.field_value,
                    category="Programming",
                    self_reported_level=50.0,
                )
            )
    elif payload.action == "confirm" and field.field_type == "github_url":
        user.github_url = field.field_value
    elif payload.action == "confirm" and field.field_type == "linkedin_url":
        user.linkedin_url = field.field_value
    elif payload.action == "confirm" and field.field_type in {"college", "degree", "target_role"}:
        setattr(user, field.field_type, field.field_value)
    elif payload.action == "confirm" and field.field_type == "semester":
        try:
            semester_value = int(field.field_value)
        except ValueError:
            raise HTTPException(status_code=422, detail="Semester must be a whole number from 1 to 12.")
        if semester_value < 1 or semester_value > 12:
            raise HTTPException(status_code=422, detail="Semester must be a whole number from 1 to 12.")
        user.semester = semester_value

    # If all fields reviewed, mark document Completed
    pending_left = (
        db.query(ExtractedProfileField)
        .filter(
            ExtractedProfileField.document_id == doc.id,
            ExtractedProfileField.id != field.id,
            ExtractedProfileField.review_status == "pending",
        )
        .count()
    )
    if pending_left == 0 and doc.processing_status == "Needs Review":
        doc.processing_status = "Completed"

    db.commit()
    db.refresh(doc)
    return _serialize_document(doc)


@app.get("/api/v1/documents/{doc_id}/download")
def download_document(doc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.query(UploadedDocument).filter(UploadedDocument.id == doc_id, UploadedDocument.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    try:
        content = read_private_file(doc.stored_filename, user.id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Stored file unavailable.")
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    filename = doc.original_filename.replace('"', "").replace("\r", "").replace("\n", "")
    return Response(
        content=content,
        media_type=doc.mime_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.delete("/api/v1/documents/{doc_id}", status_code=204)
def delete_document(doc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    doc = db.query(UploadedDocument).filter(UploadedDocument.id == doc_id, UploadedDocument.user_id == user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    try:
        delete_private_file(doc.stored_filename, user.id)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    db.delete(doc)
    db.commit()
