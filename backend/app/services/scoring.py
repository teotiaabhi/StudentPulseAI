from typing import Any, Dict, List, Optional

from app.models.models import Assessment, InterviewSession, Project, Skill, User
from app.services.role_benchmarks import get_role_benchmark


DIMENSION_WEIGHTS = {
    "academic": 0.25,
    "skills": 0.30,
    "projects": 0.25,
    "interview": 0.20,
}

TRUSTED_EVIDENCE_PROVENANCE = {"assessment_record", "project_record"}


def compute_profile_completeness(user: User) -> Dict[str, Any]:
    checks = [
        ("full_name", bool(user.full_name and user.full_name.strip())),
        ("college", bool(user.college and user.college.strip())),
        ("degree", bool(user.degree and user.degree.strip())),
        ("target_role", bool(user.target_role and user.target_role.strip())),
        ("career_goals", bool(user.career_goals and user.career_goals.strip())),
        ("technical_interests", bool(user.technical_interests and len(user.technical_interests) > 0)),
        ("headline_or_bio", bool((user.headline and user.headline.strip()) or (user.bio and user.bio.strip()))),
        ("external_links", bool((user.github_url and user.github_url.strip()) or (user.linkedin_url and user.linkedin_url.strip()))),
    ]
    completed = sum(1 for _, ok in checks if ok)
    missing = [name for name, ok in checks if not ok]
    percent = round((completed / len(checks)) * 100)
    return {
        "percent": percent,
        "completed_fields": completed,
        "total_fields": len(checks),
        "missing_fields": missing,
    }


def compute_skill_verified_metrics(skill: Skill) -> Dict[str, Any]:
    """
    Calculate verified skill proficiency strictly from recorded evidence.
    Self-reported levels are never treated as verified proficiency.
    """
    evidences = list(skill.evidences or [])
    verified_evidences = [
        e
        for e in evidences
        if e.verified
        and not e.review_required
        and e.verification_provenance in TRUSTED_EVIDENCE_PROVENANCE
    ]
    review_required_count = sum(
        1
        for e in evidences
        if e.review_required or e.verification_provenance not in TRUSTED_EVIDENCE_PROVENANCE | {"self_reported"}
    )

    def serialize_evidence(evidence: Any) -> Dict[str, Any]:
        needs_review = (
            evidence.review_required
            or evidence.verification_provenance not in TRUSTED_EVIDENCE_PROVENANCE | {"self_reported"}
        )
        return {
            "id": evidence.id,
            "source_type": evidence.source_type,
            "source_id": evidence.source_id,
            "title": evidence.title,
            "score_contribution": round(evidence.score_contribution, 1),
            "verified": evidence in verified_evidences,
            "verification_provenance": evidence.verification_provenance,
            "review_required": needs_review,
            "recorded_at": evidence.recorded_at,
        }

    if not verified_evidences:
        status = (
            "Needs Review (Evidence Provenance)"
            if review_required_count
            else "Unverified Evidence Added"
            if evidences
            else "Unverified (Self-Reported Only)"
        )
        return {
            "id": skill.id,
            "name": skill.name,
            "category": skill.category,
            "self_reported_level": round(skill.self_reported_level, 1),
            "verified_level": None,
            "effective_score": 0.0,
            "verification_status": status,
            "evidence_count": 0,
            "review_required_count": review_required_count,
            "evidences": [serialize_evidence(e) for e in evidences],
        }

    type_bonus = min(8.0, (len({e.source_type for e in verified_evidences}) - 1) * 4.0)
    avg_evidence = sum(e.score_contribution for e in verified_evidences) / len(verified_evidences)
    verified_level = round(min(100.0, avg_evidence + type_bonus), 1)
    status = "Verified" if len(verified_evidences) >= 2 else "Partially Verified"

    return {
        "id": skill.id,
        "name": skill.name,
        "category": skill.category,
        "self_reported_level": round(skill.self_reported_level, 1),
        "verified_level": verified_level,
        "effective_score": verified_level,
        "verification_status": status,
        "evidence_count": len(verified_evidences),
        "review_required_count": review_required_count,
        "evidences": [serialize_evidence(e) for e in evidences],
    }


def compute_academic_dimension(assessments: List[Assessment]) -> Optional[Dict[str, Any]]:
    """
    Aggregate percentage-based assessments cleanly.
    SGPA and CGPA entries are preserved separately and never silently converted.
    """
    if not assessments:
        return None

    sorted_items = sorted(assessments, key=lambda a: a.date_taken)
    pct_items = [a for a in sorted_items if (a.grading_type or "percentage") == "percentage" and a.max_score > 0]
    sgpa_items = [a for a in sorted_items if a.grading_type == "sgpa"]
    cgpa_items = [a for a in sorted_items if a.grading_type == "cgpa"]

    if not pct_items:
        return {
            "score": None,
            "count": len(sorted_items),
            "trend_delta": 0.0,
            "latest_score": None,
            "sgpa_latest": sgpa_items[-1].score if sgpa_items else None,
            "cgpa_latest": cgpa_items[-1].score if cgpa_items else None,
        }

    normalized = [round((a.score / a.max_score) * 100.0, 1) for a in pct_items]

    weighted_pairs = [
        ((a.score / a.max_score) * 100.0, a.weightage)
        for a in pct_items
        if a.weightage is not None and a.weightage > 0
    ]
    if weighted_pairs and len(weighted_pairs) == len(pct_items):
        total_w = sum(w for _, w in weighted_pairs)
        avg_score = round(sum(s * w for s, w in weighted_pairs) / total_w, 1)
        calc_method = "weighted_average"
    else:
        avg_score = round(sum(normalized) / len(normalized), 1)
        calc_method = "simple_average"

    trend_delta = 0.0
    if len(normalized) >= 2:
        recent_avg = sum(normalized[-2:]) / min(2, len(normalized[-2:]))
        earlier_avg = sum(normalized[:-2]) / max(1, len(normalized[:-2])) if len(normalized) > 2 else normalized[0]
        trend_delta = round(recent_avg - earlier_avg, 1)

    return {
        "score": avg_score,
        "calculation_method": calc_method,
        "count": len(sorted_items),
        "percentage_count": len(pct_items),
        "trend_delta": trend_delta,
        "latest_score": normalized[-1],
        "sgpa_latest": sgpa_items[-1].score if sgpa_items else None,
        "cgpa_latest": cgpa_items[-1].score if cgpa_items else None,
    }


def compute_project_dimension(projects: List[Project], target_role: str) -> Optional[Dict[str, Any]]:
    if not projects:
        return None

    benchmark = get_role_benchmark(target_role)
    target_skills = {s["skill"].lower() for s in benchmark["skills"]}

    project_scores: List[float] = []
    for p in projects:
        base = 45.0 if p.status == "In Progress" else (70.0 if p.status == "Completed" else 25.0)
        has_repo = 10.0 if (p.github_url or "").strip() else 0.0
        has_evidence = 10.0 if ((p.evidence_summary or "").strip() or p.evidence_attachments) else 0.0
        matched = len({s.lower() for s in (p.skills_demonstrated or [])} & target_skills)
        relevance_bonus = min(10.0, matched * 3.5)
        eval_blend = (
            p.evaluation_score
            if p.evaluation_score is not None
            else min(100.0, base + has_repo + has_evidence + relevance_bonus)
        )
        project_scores.append(round(min(100.0, eval_blend), 1))

    avg_project = round(sum(project_scores) / len(project_scores), 1)
    completed_count = sum(1 for p in projects if p.status == "Completed")
    return {
        "score": avg_project,
        "total_projects": len(projects),
        "completed_projects": completed_count,
    }


def compute_interview_dimension(interviews: List[InterviewSession]) -> Optional[Dict[str, Any]]:
    if not interviews:
        return None
    scores = [round(i.overall_score, 1) for i in interviews]
    avg_score = round(sum(scores) / len(scores), 1)
    return {
        "score": avg_score,
        "sessions_count": len(scores),
        "latest_score": scores[-1],
    }


def compute_skill_dimension(skills: List[Skill], target_role: str) -> Optional[Dict[str, Any]]:
    if not skills:
        return None

    skill_metrics = [compute_skill_verified_metrics(s) for s in skills]
    verified_map = {m["name"].lower(): m for m in skill_metrics}

    benchmark = get_role_benchmark(target_role)
    weighted_sum = 0.0
    covered_weight = 0.0
    gaps: List[Dict[str, Any]] = []

    for req in benchmark["skills"]:
        key = req["skill"].lower()
        metric = verified_map.get(key)
        verified_score = metric["verified_level"] if (metric and metric["verified_level"] is not None) else None

        if verified_score is not None:
            ratio = min(1.0, verified_score / req["target_level"])
            weighted_sum += ratio * 100.0 * req["weight"]
        covered_weight += req["weight"]

        current_verified = verified_score if verified_score is not None else 0.0
        gap_value = round(max(0.0, req["target_level"] - current_verified), 1)
        gaps.append(
            {
                "skill": req["skill"],
                "category": req["category"],
                "target_level": req["target_level"],
                "verified_level": verified_score,
                "self_reported_level": metric["self_reported_level"] if metric else None,
                "gap": gap_value,
                "status": "On Track" if gap_value <= 5 else ("Developing" if gap_value <= 18 else "Priority Gap"),
            }
        )

    verified_count = sum(1 for m in skill_metrics if m["verified_level"] is not None)
    if verified_count == 0:
        return {
            "score": None,
            "verified_skills_count": 0,
            "total_skills_count": len(skill_metrics),
            "skill_metrics": skill_metrics,
            "role_gaps": gaps,
        }

    score = round(weighted_sum / covered_weight, 1) if covered_weight > 0 else None
    return {
        "score": score,
        "verified_skills_count": verified_count,
        "total_skills_count": len(skill_metrics),
        "skill_metrics": skill_metrics,
        "role_gaps": gaps,
    }


def compute_readiness_summary(user: User) -> Dict[str, Any]:
    """
    Transparent weighted readiness calculation.
    Missing dimensions are NOT silently counted as zero; weights are re-normalized
    across available evidence dimensions and insufficient-data is returned when empty.
    """
    academic = compute_academic_dimension(list(user.assessments or []))
    skills_dim = compute_skill_dimension(list(user.skills or []), user.target_role)
    projects = compute_project_dimension(list(user.projects or []), user.target_role)
    interview = compute_interview_dimension(list(user.interviews or []))

    available: Dict[str, Optional[Dict[str, Any]]] = {
        "academic": academic,
        "skills": skills_dim,
        "projects": projects,
        "interview": interview,
    }

    contributing = [k for k, val in available.items() if val is not None and val.get("score") is not None]
    active_weight_sum = sum(DIMENSION_WEIGHTS[k] for k in contributing)

    if active_weight_sum == 0:
        overall_score = None
        calculation_status = "insufficient_data"
        explanation = "No verified academic, skill, project, or interview evidence recorded yet."
    else:
        weighted_total = sum(available[k]["score"] * DIMENSION_WEIGHTS[k] for k in contributing)  # type: ignore[index]
        overall_score = round(weighted_total / active_weight_sum, 1)
        calculation_status = "complete" if len(contributing) == len(DIMENSION_WEIGHTS) else "partial_evidence"
        explanation = (
            f"Computed across {len(contributing)} of {len(DIMENSION_WEIGHTS)} evidence dimensions "
            f"({', '.join(contributing)}). Missing dimensions are excluded rather than counted as zero."
        )

    missing_dimensions = [k for k in DIMENSION_WEIGHTS if k not in contributing]
    coverage_pct = round((len(contributing) / len(DIMENSION_WEIGHTS)) * 100)

    return {
        "overall_score": overall_score,
        "calculation_status": calculation_status,
        "explanation": explanation,
        "contributing_dimensions": contributing,
        "target_role": user.target_role,
        "target_benchmark": get_role_benchmark(user.target_role)["avg_entry_readiness"],
        "coverage_percent": coverage_pct,
        "missing_dimensions": missing_dimensions,
        "weights": DIMENSION_WEIGHTS,
        "score_label": (
            "Weighted Readiness Index (Deterministic Evidence Model)"
            if overall_score is not None
            else "Insufficient Data — Add Evidence to Compute"
        ),
        "dimensions": {
            "academic": academic,
            "skills": skills_dim,
            "projects": projects,
            "interview": interview,
        },
    }
