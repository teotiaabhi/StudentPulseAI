from typing import Any, Dict, Optional, Tuple

from sqlalchemy import and_, case, cast, func, or_, String
from sqlalchemy.orm import Query, Session

from app.models.models import (
    Assessment,
    CommunityBlock,
    Project,
    Skill,
    SkillEvidence,
    StudentMilestone,
    User,
)
from app.services.scoring import TRUSTED_EVIDENCE_PROVENANCE, compute_skill_verified_metrics

COMMUNITY_PRIVACY_DEFAULTS = {
    "community_leaderboard": False,
    "community_discoverable": False,
    "community_public_profile": False,
    "community_share_career_goal": False,
    "community_share_skills": False,
    "community_share_projects": False,
    "community_share_education": False,
    "community_share_milestones": False,
}


def community_preferences(user: User) -> Dict[str, bool]:
    stored = user.privacy_prefs or {}
    return {key: bool(stored.get(key, default)) for key, default in COMMUNITY_PRIVACY_DEFAULTS.items()}


def is_community_demo_user(user: User) -> bool:
    return user.email == "abhishek@studentpulse.ai"


def is_blocked(db: Session, first_user_id: int, second_user_id: int) -> bool:
    if first_user_id == second_user_id:
        return False
    return (
        db.query(CommunityBlock.blocker_user_id)
        .filter(
            or_(
                and_(
                    CommunityBlock.blocker_user_id == first_user_id,
                    CommunityBlock.blocked_user_id == second_user_id,
                ),
                and_(
                    CommunityBlock.blocker_user_id == second_user_id,
                    CommunityBlock.blocked_user_id == first_user_id,
                ),
            )
        )
        .first()
        is not None
    )


def _exclude_blocked_users(query: Query, db: Session, viewer_id: int) -> Query:
    blocked_pair = (
        db.query(CommunityBlock.blocker_user_id)
        .filter(
            or_(
                and_(
                    CommunityBlock.blocker_user_id == viewer_id,
                    CommunityBlock.blocked_user_id == User.id,
                ),
                and_(
                    CommunityBlock.blocker_user_id == User.id,
                    CommunityBlock.blocked_user_id == viewer_id,
                ),
            )
        )
        .exists()
    )
    return query.filter(~blocked_pair)


def _public_search_filters(
    query: Query,
    db: Session,
    *,
    q: Optional[str] = None,
    goal: Optional[str] = None,
    skill: Optional[str] = None,
    education: Optional[str] = None,
) -> Query:
    if goal:
        pattern = f"%{goal.strip()}%"
        query = query.filter(
            User.privacy_prefs["community_share_career_goal"].as_boolean().is_(True),
            or_(User.target_role.ilike(pattern), User.career_goals.ilike(pattern)),
        )
    if skill:
        pattern = f"%{skill.strip()}%"
        skill_match = (
            db.query(Skill.id)
            .filter(Skill.user_id == User.id, Skill.name.ilike(pattern))
            .exists()
        )
        query = query.filter(
            User.privacy_prefs["community_share_skills"].as_boolean().is_(True),
            or_(skill_match, cast(User.technical_interests, String).ilike(pattern)),
        )
    if education:
        pattern = f"%{education.strip()}%"
        query = query.filter(
            User.privacy_prefs["community_share_education"].as_boolean().is_(True),
            or_(User.college.ilike(pattern), User.degree.ilike(pattern), User.specialization.ilike(pattern)),
        )
    if q:
        pattern = f"%{q.strip()}%"
        goal_match = and_(
            User.privacy_prefs["community_share_career_goal"].as_boolean().is_(True),
            or_(User.target_role.ilike(pattern), User.career_goals.ilike(pattern)),
        )
        skill_match = and_(
            User.privacy_prefs["community_share_skills"].as_boolean().is_(True),
            or_(
                cast(User.technical_interests, String).ilike(pattern),
                db.query(Skill.id)
                .filter(Skill.user_id == User.id, Skill.name.ilike(pattern))
                .exists(),
            ),
        )
        education_match = and_(
            User.privacy_prefs["community_share_education"].as_boolean().is_(True),
            or_(User.college.ilike(pattern), User.degree.ilike(pattern), User.specialization.ilike(pattern)),
        )
        project_match = and_(
            User.privacy_prefs["community_share_projects"].as_boolean().is_(True),
            db.query(Project.id)
            .filter(
                Project.user_id == User.id,
                or_(Project.name.ilike(pattern), cast(Project.technologies, String).ilike(pattern)),
            )
            .exists(),
        )
        query = query.filter(or_(User.full_name.ilike(pattern), goal_match, skill_match, education_match, project_match))
    return query


def _points_expression(db: Session):
    completed_projects = (
        db.query(func.count(Project.id))
        .filter(
            Project.user_id == User.id,
            func.lower(Project.status) == "completed",
            or_(
                func.coalesce(Project.github_url, "") != "",
                func.coalesce(Project.evidence_summary, "") != "",
                func.coalesce(Project.outcomes, "") != "",
            ),
        )
        .correlate(User)
        .scalar_subquery()
    )
    verified_skills = (
        db.query(func.count(func.distinct(Skill.id)))
        .join(SkillEvidence, SkillEvidence.skill_id == Skill.id)
        .filter(
            Skill.user_id == User.id,
            SkillEvidence.verified.is_(True),
            SkillEvidence.review_required.is_(False),
            SkillEvidence.verification_provenance.in_(TRUSTED_EVIDENCE_PROVENANCE),
            func.lower(SkillEvidence.source_type) != "interview",
        )
        .correlate(User)
        .scalar_subquery()
    )
    completed_milestones = (
        db.query(func.count(StudentMilestone.id))
        .filter(StudentMilestone.user_id == User.id, StudentMilestone.completed.is_(True))
        .correlate(User)
        .scalar_subquery()
    )
    completed_assessments = (
        db.query(func.count(Assessment.id))
        .filter(Assessment.user_id == User.id)
        .correlate(User)
        .scalar_subquery()
    )
    return (
        case((completed_projects >= 3, 30), else_=completed_projects * 10)
        + case((verified_skills >= 3, 30), else_=verified_skills * 10)
        + case((completed_milestones >= 4, 20), else_=completed_milestones * 5)
        + case((completed_assessments >= 10, 20), else_=completed_assessments * 2)
    )


def _leaderboard_query(db: Session, viewer_id: int) -> Tuple[Query, Any]:
    points = _points_expression(db)
    query = db.query(User, points.label("points")).filter(
        User.privacy_prefs["community_leaderboard"].as_boolean().is_(True),
        points > 0,
    )
    return _exclude_blocked_users(query, db, viewer_id), points


def _profile_initials(full_name: str) -> str:
    parts = [part for part in full_name.strip().split() if part]
    return "".join(part[0].upper() for part in parts[:2]) or "S"


def serialize_community_profile(user: User) -> Dict[str, Any]:
    prefs = community_preferences(user)
    profile_is_public = prefs["community_public_profile"]
    result: Dict[str, Any] = {
        "id": user.id,
        "display_name": user.full_name,
        "avatar_initials": _profile_initials(user.full_name),
        "is_public_profile": profile_is_public,
        "can_connect": prefs["community_discoverable"],
        "bio": (user.bio or "")[:280] if profile_is_public else "",
        "career_goal": "",
        "education": None,
        "skills": [],
        "interests": [],
        "projects": [],
        "milestones": [],
    }

    if prefs["community_share_career_goal"]:
        result["career_goal"] = user.target_role or user.career_goals or ""
    if prefs["community_share_education"]:
        result["education"] = {
            "college": user.college or "",
            "degree": user.degree or "",
            "specialization": user.specialization or "",
        }
    if prefs["community_share_skills"]:
        result["skills"] = [
            {
                "name": skill.name,
                "verified": compute_skill_verified_metrics(skill)["verified_level"] is not None,
            }
            for skill in (user.skills or [])
        ]
        result["interests"] = list(user.technical_interests or [])
    if prefs["community_share_projects"]:
        result["projects"] = [
            {
                "name": project.name,
                "summary": (project.description or "")[:280],
                "technologies": list(project.technologies or []),
                "github_url": project.github_url or "",
                "live_url": project.live_url or "",
            }
            for project in (user.projects or [])
            if (project.status or "").lower() == "completed"
        ]
    if prefs["community_share_milestones"]:
        result["milestones"] = [
            {"title": milestone.title, "phase": milestone.phase or ""}
            for milestone in (user.milestones or [])
            if milestone.completed
        ]
    return result


def get_community_leaderboard(
    db: Session,
    viewer: User,
    *,
    page: int,
    page_size: int,
    q: Optional[str] = None,
    goal: Optional[str] = None,
    skill: Optional[str] = None,
    education: Optional[str] = None,
) -> Dict[str, Any]:
    query, points = _leaderboard_query(db, viewer.id)
    query = _public_search_filters(query, db, q=q, goal=goal, skill=skill, education=education)
    total = query.count()
    ordered = query.order_by(points.desc(), User.created_at.asc(), User.id.asc())
    offset = (page - 1) * page_size
    rows = ordered.offset(offset).limit(page_size).all()

    entries = []
    for rank, (user, score) in enumerate(rows, start=offset + 1):
        entries.append({"rank": rank, "points": int(score), **serialize_community_profile(user)})

    my_rank = None
    own = query.filter(User.id == viewer.id).first()
    if own:
        own_points = int(own[1])
        earlier_or_higher = query.filter(
            or_(
                points > own_points,
                and_(points == own_points, User.created_at < viewer.created_at),
                and_(points == own_points, User.created_at == viewer.created_at, User.id < viewer.id),
            )
        ).count()
        my_rank = {"rank": earlier_or_higher + 1, "points": own_points}
    return {"entries": entries, "page": page, "page_size": page_size, "total": total, "my_rank": my_rank}


def get_community_discover(
    db: Session,
    viewer: User,
    *,
    page: int,
    page_size: int,
    q: Optional[str] = None,
    goal: Optional[str] = None,
    skill: Optional[str] = None,
    education: Optional[str] = None,
) -> Dict[str, Any]:
    query = db.query(User).filter(
        User.id != viewer.id,
        User.is_active.is_(True),
        User.privacy_prefs["community_discoverable"].as_boolean().is_(True),
    )
    query = _exclude_blocked_users(query, db, viewer.id)
    query = _public_search_filters(query, db, q=q, goal=goal, skill=skill, education=education)
    total = query.count()
    rows = (
        query.order_by(User.created_at.desc(), User.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "profiles": [serialize_community_profile(user) for user in rows],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


def get_community_rank(db: Session, viewer: User) -> Optional[Dict[str, int]]:
    query, points = _leaderboard_query(db, viewer.id)
    own = query.filter(User.id == viewer.id).first()
    if not own:
        return None
    own_points = int(own[1])
    ahead = query.filter(
        or_(
            points > own_points,
            and_(points == own_points, User.created_at < viewer.created_at),
            and_(points == own_points, User.created_at == viewer.created_at, User.id < viewer.id),
        )
    ).count()
    return {"rank": ahead + 1, "points": own_points}
