import json
from typing import Any, Dict, List
import re

from app.integrations.ai.providers import (
    InsightsResponseSchema,
    ai_service,
    sanitize_ai_input,
)
from app.models.models import Assessment, Project, User
from app.services.role_benchmarks import get_role_benchmark
from app.services.scoring import compute_readiness_summary, compute_skill_verified_metrics


INTERVIEW_QUESTION_BANK: Dict[str, Dict[str, List[Dict[str, Any]]]] = {
    "Software Engineer": {
        "Technical": [
            {
                "difficulty": "Intermediate",
                "question": "Explain how you would design an API rate limiter for a multi-tenant web service, including data structures and trade-offs.",
                "keywords": ["token bucket", "sliding window", "redis", "latency", "complexity", "distributed", "atomic"],
            },
            {
                "difficulty": "Beginner",
                "question": "What is the difference between a process and a thread, and how do hash maps handle collisions?",
                "keywords": ["memory", "concurrency", "chaining", "open addressing", "o(1)", "lock"],
            },
            {
                "difficulty": "Advanced",
                "question": "How would you debug and resolve an N+1 query bottleneck in a relational database-backed REST API under high load?",
                "keywords": ["join", "eager loading", "index", "explain", "pagination", "cache", "pool"],
            },
        ],
        "Problem Solving": [
            {
                "difficulty": "Intermediate",
                "question": "Given an unsorted array of integers and a target sum, compare brute-force vs hash-map approaches and state time/space complexity.",
                "keywords": ["o(n)", "o(n^2)", "hash", "space", "complement", "edge case"],
            },
        ],
        "Behavioral": [
            {
                "difficulty": "Intermediate",
                "question": "Tell me about a technical bug or architectural disagreement in a project. How did you diagnose it and align with your team?",
                "keywords": ["situation", "task", "action", "result", "root cause", "metrics", "trade-off"],
            },
        ],
        "HR": [
            {
                "difficulty": "Beginner",
                "question": "Why are you targeting a Software Engineer role, and which recent project best demonstrates how you learn new technologies?",
                "keywords": ["impact", "learned", "ownership", "architecture", "growth"],
            },
        ],
        "Communication": [
            {
                "difficulty": "Intermediate",
                "question": "Explain how HTTPS and REST APIs work to a non-technical stakeholder in under four clear sentences.",
                "keywords": ["encryption", "request", "response", "trust", "security", "plain"],
            },
        ],
    },
    "SOC Analyst": {
        "Technical": [
            {
                "difficulty": "Intermediate",
                "question": "Walk through how you would triage a SIEM alert showing 400 failed SSH login attempts followed by one successful login from an unfamiliar IP.",
                "keywords": ["siem", "ip", "geo", "logs", "contain", "rotate", "mfa", "lateral", "escalation"],
            },
            {
                "difficulty": "Beginner",
                "question": "Explain the difference between symmetric and asymmetric encryption and why both are used in TLS.",
                "keywords": ["key", "handshake", "public", "private", "session", "integrity"],
            },
        ],
        "Problem Solving": [
            {
                "difficulty": "Intermediate",
                "question": "An employee reports clicking a suspicious invoice attachment. Outline your step-by-step containment and forensic verification workflow.",
                "keywords": ["isolate", "hash", "edr", "phishing", "ioc", "email", "preserve", "remediate"],
            },
        ],
        "Behavioral": [
            {
                "difficulty": "Intermediate",
                "question": "Describe a time you had to stay calm under a tight deadline while investigating an unexpected failure.",
                "keywords": ["situation", "action", "result", "prioritize", "communicate"],
            },
        ],
        "HR": [
            {
                "difficulty": "Beginner",
                "question": "What draws you to defensive cybersecurity and SOC operations?",
                "keywords": ["monitoring", "incident", "defense", "continuous", "protect"],
            },
        ],
        "Communication": [
            {
                "difficulty": "Intermediate",
                "question": "How would you brief an engineering manager on a critical SQL injection vulnerability without causing unnecessary panic?",
                "keywords": ["impact", "risk", "remediation", "timeline", "evidence"],
            },
        ],
    },
}


def pick_interview_question(target_role: str, difficulty: str, category: str) -> Dict[str, Any]:
    role_bank = INTERVIEW_QUESTION_BANK.get(target_role, INTERVIEW_QUESTION_BANK["Software Engineer"])
    cat_list = role_bank.get(category) or role_bank.get("Technical") or []
    matched = [q for q in cat_list if q["difficulty"].lower() == difficulty.lower()]
    chosen = (matched or cat_list)[0]
    return {
        "question": chosen["question"],
        "expected_concepts": chosen["keywords"],
        "target_role": target_role,
        "difficulty": difficulty,
        "category": category,
    }


def evaluate_interview_answer(
    target_role: str,
    difficulty: str,
    category: str,
    question: str,
    answer: str,
) -> Dict[str, Any]:
    """
    Deterministic, honest text-rubric evaluation.
    Does NOT fabricate voice confidence or facial/audio telemetry.
    """
    cleaned = answer.strip()
    words = re.findall(r"\b\w+\b", cleaned.lower())
    word_count = len(words)
    sentences = [s.strip() for s in re.split(r"[.!?]+", cleaned) if s.strip()]

    role_bank = INTERVIEW_QUESTION_BANK.get(target_role, INTERVIEW_QUESTION_BANK["Software Engineer"])
    cat_list = role_bank.get(category) or role_bank.get("Technical") or []
    keywords: List[str] = []
    for item in cat_list:
        if item["question"].strip().lower() == question.strip().lower():
            keywords = item["keywords"]
            break
    if not keywords and cat_list:
        keywords = cat_list[0]["keywords"]

    matched_keywords = [kw for kw in keywords if kw in cleaned.lower()]
    kw_ratio = len(matched_keywords) / max(1, len(keywords))

    # Relevance: length + question term overlap
    q_terms = {w for w in re.findall(r"\b\w{4,}\b", question.lower())}
    overlap = len(q_terms & set(words))
    relevance = min(96.0, max(28.0, 42.0 + overlap * 8.0 + min(30.0, word_count * 0.45)))

    # Technical accuracy: keyword coverage & specificity
    technical_accuracy = min(95.0, max(25.0, 35.0 + kw_ratio * 55.0 + (6.0 if word_count >= 50 else 0.0)))

    # Clarity: sentence cadence and conciseness
    avg_words_per_sentence = word_count / max(1, len(sentences))
    clarity_penalty = 12.0 if avg_words_per_sentence > 38 else 0.0
    clarity = min(95.0, max(30.0, 52.0 + min(28.0, len(sentences) * 6.0) - clarity_penalty))

    # Structure: transition cues, STAR or numbered steps
    structure_cues = ["first", "second", "then", "finally", "situation", "action", "result", "trade-off", "because", "example"]
    cue_hits = sum(1 for c in structure_cues if c in cleaned.lower())
    structure = min(96.0, max(30.0, 45.0 + cue_hits * 9.0 + (10.0 if len(sentences) >= 3 else 0.0)))

    if word_count < 15:
        relevance = min(relevance, 38.0)
        technical_accuracy = min(technical_accuracy, 32.0)
        structure = min(structure, 35.0)

    overall = round((relevance * 0.25 + technical_accuracy * 0.35 + clarity * 0.20 + structure * 0.20), 1)

    areas_to_improve: List[str] = []
    missing_kw = [kw for kw in keywords if kw not in matched_keywords]
    if missing_kw:
        areas_to_improve.append(f"Incorporate missing technical concepts: {', '.join(missing_kw[:4])}.")
    if word_count < 45:
        areas_to_improve.append("Expand your answer with concrete implementation details and measurable outcomes (aim for 60–140 words).")
    if cue_hits < 2:
        areas_to_improve.append("Use explicit sequencing ('First...', 'Trade-off...', 'Result...') or STAR framing to strengthen structure.")
    if not areas_to_improve:
        areas_to_improve.append("Strong baseline; add a quantifiable edge-case or latency/security metric to reach top-tier readiness.")

    suggested_approach = (
        f"Open with a 1-sentence core thesis directly answering the {category.lower()} prompt, "
        f"walk through 2–3 concrete mechanisms ({', '.join(keywords[:3]) if keywords else 'key trade-offs'}), "
        f"and close with verification or measurable impact."
    )

    strengths: List[str] = []
    if matched_keywords:
        strengths.append(f"Referenced key concepts: {', '.join(matched_keywords[:4])}.")
    if word_count >= 45:
        strengths.append("Provided sufficient detail to evaluate problem-solving reasoning.")
    if not strengths:
        strengths.append("Submitted an initial response addressing the prompt.")

    evaluation_dimensions = {
        "technical_correctness": round(technical_accuracy, 1),
        "conceptual_understanding": round((technical_accuracy * 0.6 + relevance * 0.4), 1),
        "clarity_of_explanation": round(clarity, 1),
        "problem_solving_approach": round((structure * 0.55 + technical_accuracy * 0.45), 1),
        "communication_quality": round((clarity * 0.5 + structure * 0.5), 1),
    }

    return {
        "relevance_score": round(relevance, 1),
        "technical_accuracy_score": round(technical_accuracy, 1),
        "clarity_score": round(clarity, 1),
        "structure_score": round(structure, 1),
        "overall_score": overall,
        "overall_evaluation": f"Deterministic text rubric scored {overall}% across relevance, accuracy, clarity, and structure.",
        "evaluation_dimensions": evaluation_dimensions,
        "strengths": strengths,
        "weaknesses": areas_to_improve,
        "missing_concepts": missing_kw[:5],
        "improved_sample_answer": suggested_approach,
        "learning_recommendations": [
            f"Review missing concepts ({', '.join(missing_kw[:3])})" if missing_kw else "Practice timed responses with quantified outcomes.",
            f"Run another {difficulty.lower()} {category.lower()} prompt for {target_role}.",
        ],
        "matched_concepts": matched_keywords,
        "areas_to_improve": areas_to_improve,
        "suggested_approach": suggested_approach,
        "evaluation_mode": "deterministic-rubric",
        "note": "Evaluated via structured text rubric (Relevance, Technical Accuracy, Clarity, Structure). Practice feedback does not alter verified skills, and voice confidence is not measured.",
    }


def evaluate_project_evidence(project: Project) -> Dict[str, Any]:
    score = 40.0
    strengths: List[str] = []
    gaps: List[str] = []

    if project.status == "Completed":
        score += 20.0
        strengths.append("Marked as completed deliverable.")
    else:
        gaps.append("Complete core milestones and transition status to Completed.")

    if project.github_url.strip():
        score += 15.0
        strengths.append("Public/source repository URL linked for verification.")
    else:
        gaps.append("Attach a GitHub repository link to substantiate code quality.")

    if project.evidence_summary.strip() or project.evidence_attachments:
        score += 15.0
        strengths.append("Supporting evidence and outcomes documented.")
    else:
        gaps.append("Add measurable outcomes or architecture screenshots/evidence.")

    if len(project.skills_demonstrated or []) >= 2:
        score += 10.0
        strengths.append(f"Demonstrates {len(project.skills_demonstrated)} mapped skills.")
    else:
        gaps.append("Map at least 2 technical skills to link this project to your skill inventory.")

    return {
        "score": round(min(100.0, score), 1),
        "strengths": strengths,
        "gaps": gaps,
        "evaluation_mode": "deterministic-evidence-rubric",
    }


def generate_academic_explanation(assessments: List[Assessment]) -> Dict[str, Any]:
    if not assessments:
        return {
            "summary": "No academic assessments recorded yet. Add your first exam, quiz, or lab score to unlock trend diagnostics.",
            "strengths": [],
            "weaknesses": [],
            "source_mode": "deterministic-engine",
        }

    sorted_a = sorted(assessments, key=lambda x: x.date_taken)
    pcts = [(a, round((a.score / a.max_score) * 100.0, 1)) for a in sorted_a if a.max_score > 0]
    best = max(pcts, key=lambda pair: pair[1])
    lowest = min(pcts, key=lambda pair: pair[1])

    all_strong = []
    all_weak = []
    for a in assessments:
        all_strong.extend(a.topics_strong or [])
        all_weak.extend(a.topics_weak or [])

    trend_text = "steady"
    if len(pcts) >= 2:
        diff = pcts[-1][1] - pcts[0][1]
        if diff >= 5:
            trend_text = f"upward (+{round(diff, 1)}% from earliest to latest)"
        elif diff <= -5:
            trend_text = f"declining ({round(diff, 1)}% from earliest to latest)"

    return {
        "summary": (
            f"Across {len(pcts)} recorded assessments, your performance trend is {trend_text}. "
            f"Peak score is {best[1]}% in {best[0].subject} ({best[0].title}), while {lowest[0].subject} "
            f"({lowest[1]}%) represents your highest-leverage review opportunity."
        ),
        "strengths": list(dict.fromkeys(all_strong))[:5],
        "weaknesses": list(dict.fromkeys(all_weak))[:5],
        "source_mode": "deterministic-engine",
    }


def generate_evidence_grounded_insights(user: User) -> Dict[str, Any]:
    readiness = compute_readiness_summary(user)
    benchmark = get_role_benchmark(user.target_role)
    skills_dim = readiness["dimensions"]["skills"]
    academic_dim = readiness["dimensions"]["academic"]
    project_dim = readiness["dimensions"]["projects"]
    interview_dim = readiness["dimensions"]["interview"]

    insights: List[Dict[str, Any]] = []

    if skills_dim and skills_dim.get("role_gaps"):
        top_gaps = sorted(skills_dim["role_gaps"], key=lambda g: g["gap"], reverse=True)
        for gap in top_gaps[:3]:
            if gap["gap"] > 0:
                verified_txt = f"{gap['verified_level']}%" if gap["verified_level"] is not None else "Unverified (0% evidence)"
                self_txt = f" (self-reported {gap['self_reported_level']}%)" if gap["self_reported_level"] is not None else ""
                insights.append(
                    {
                        "id": f"gap-{gap['skill'].lower().replace(' ', '-')}",
                        "type": "Skill Gap",
                        "title": f"Strengthen verified {gap['skill']} evidence for {user.target_role}",
                        "insight": (
                            f"Target benchmark requires {gap['target_level']}%, while verified evidence currently stands at "
                            f"{verified_txt}{self_txt}."
                        ),
                        "source_evidence": f"Skill Inventory + {user.target_role} Benchmark ({gap['skill']})",
                        "priority": "High" if gap["gap"] >= 18 else "Medium",
                        "expected_outcome": f"Closing this {gap['gap']}pt gap lifts your Skill Evidence dimension.",
                        "recommended_action": f"Complete a practical {gap['skill']} deliverable or assessment and attach evidence.",
                    }
                )

    if academic_dim:
        assessments = sorted(list(user.assessments or []), key=lambda a: a.date_taken)
        weak_topics = []
        for a in assessments:
            weak_topics.extend(a.topics_weak or [])
        insights.append(
            {
                "id": "academic-diagnostic",
                "type": "Academic Intelligence",
                "title": "Targeted Academic Topic Remediation",
                "insight": (
                    f"Current academic average is {academic_dim['score']}% ({'+' if academic_dim['trend_delta'] >= 0 else ''}"
                    f"{academic_dim['trend_delta']}% momentum). "
                    + (f"Recurring weak topics: {', '.join(list(dict.fromkeys(weak_topics))[:3])}." if weak_topics else "Keep logging topic breakdowns to spot micro-gaps.")
                ),
                "source_evidence": f"{academic_dim['count']} recorded assessments",
                "priority": "Medium" if academic_dim["score"] >= 72 else "High",
                "expected_outcome": "Improves academic stability and feeds verified subject mastery.",
                "recommended_action": "Schedule two focused revision blocks on flagged weak topics before your next quiz.",
            }
        )
    else:
        insights.append(
            {
                "id": "academic-missing",
                "type": "Missing Evidence",
                "title": "Add Academic Assessment Baseline",
                "insight": "No assessments are logged yet. Missing dimensions are excluded rather than penalized as zero, reducing score confidence.",
                "source_evidence": "0 assessments recorded",
                "priority": "High",
                "expected_outcome": "Increases Career Readiness coverage by +25%.",
                "recommended_action": "Log at least 2 recent exams or lab assessments in Academic Performance.",
            }
        )

    if not project_dim or project_dim["completed_projects"] < 2:
        insights.append(
            {
                "id": "project-evidence-gap",
                "type": "Project Experience",
                "title": f"Add Role-Aligned Project Proof for {user.target_role}",
                "insight": (
                    f"You have {project_dim['completed_projects'] if project_dim else 0} completed projects. "
                    f"Shipping 2+ evidence-backed projects strongly validates practical readiness."
                ),
                "source_evidence": "Projects & Evidence Portfolio",
                "priority": "High",
                "expected_outcome": "Directly converts self-reported skills into verified evidence.",
                "recommended_action": f"Build & document: {benchmark['milestones'][1]['recommended_project']}.",
            }
        )

    if not interview_dim or interview_dim["score"] < 75:
        insights.append(
            {
                "id": "interview-readiness-gap",
                "type": "Interview Readiness",
                "title": "Elevate Structured Interview Performance",
                "insight": (
                    f"Mock interview average is {interview_dim['score']}%" if interview_dim else "No mock interview sessions completed yet"
                ) + ". Practicing structured technical and behavioral responses builds clarity under pressure.",
                "source_evidence": f"{interview_dim['sessions_count'] if interview_dim else 0} interview sessions",
                "priority": "Medium",
                "expected_outcome": "Targets 78%+ interview rubric consistency.",
                "recommended_action": "Complete 2 timed mock questions in Technical and Behavioral categories.",
            }
        )

    return {
        "target_role": user.target_role,
        "readiness_score": readiness["overall_score"],
        "calculation_status": readiness["calculation_status"],
        "coverage_percent": readiness["coverage_percent"],
        "insights": [
            {
                **ins,
                "confidence_level": "High" if readiness["coverage_percent"] >= 50 else "Medium",
                "supporting_evidence": [ins["source_evidence"]],
            }
            for ins in insights
        ],
        "source_mode": "deterministic-engine",
    }


def _build_grounded_student_context(user: User, readiness: Dict[str, Any]) -> Dict[str, Any]:
    """
    Minimum required student telemetry for AI grounding.
    Never includes raw uploaded document text or sensitive credentials.
    """
    skills_summary = [
        {
            "name": m["name"],
            "category": m["category"],
            "verified_level": m["verified_level"],
            "self_reported_level": m["self_reported_level"],
            "evidence_count": m["evidence_count"],
        }
        for m in (compute_skill_verified_metrics(s) for s in (user.skills or []))
    ]
    assessments_summary = [
        {
            "title": a.title,
            "subject": a.subject,
            "grading_type": a.grading_type or "percentage",
            "score": a.score,
            "max_score": a.max_score,
            "weak_topics": (a.topics_weak or [])[:4],
        }
        for a in (user.assessments or [])[:12]
    ]
    projects_summary = [
        {
            "name": p.name,
            "status": p.status,
            "skills_demonstrated": p.skills_demonstrated or [],
            "evaluation_score": p.evaluation_score,
        }
        for p in (user.projects or [])[:10]
    ]
    interviews_summary = [
        {"category": iv.category, "difficulty": iv.difficulty, "overall_score": iv.overall_score}
        for iv in (user.interviews or [])[:8]
    ]
    goals_summary = [
        {"title": g.title, "completed": g.completed, "target": g.target_value}
        for g in (user.goals or [])[:8]
    ]
    actions_summary = [
        {"title": act.title, "completed": act.completed, "priority": act.priority}
        for act in (user.action_items or [])[:10]
    ]

    return {
        "target_role": user.target_role,
        "degree": user.degree,
        "semester": user.semester,
        "career_goals": sanitize_ai_input(user.career_goals or "", 500),
        "readiness_summary": {
            "overall_score": readiness["overall_score"],
            "calculation_status": readiness["calculation_status"],
            "coverage_percent": readiness["coverage_percent"],
            "missing_dimensions": readiness["missing_dimensions"],
        },
        "assessments": assessments_summary,
        "skills": skills_summary,
        "projects": projects_summary,
        "interviews": interviews_summary,
        "goals": goals_summary,
        "actions": actions_summary,
    }


def _ai_evidence_references(user: User) -> set[str]:
    evidence = set()
    for assessment in (user.assessments or []):
        if assessment.max_score:
            percentage = assessment.score / assessment.max_score * 100
            evidence.add(f"{assessment.title} ({percentage:g}%)")
    for skill in (user.skills or []):
        metrics = compute_skill_verified_metrics(skill)
        if metrics["verified_level"] is not None:
            evidence.add(f"Verified skill: {skill.name} ({metrics['verified_level']:g}%)")
        else:
            evidence.add(f"Self-reported skill: {skill.name} ({metrics['self_reported_level']:g}%, unverified)")
    for project in (user.projects or []):
        evidence.add(f"Project: {project.name} ({project.status})")
    if not user.projects:
        evidence.add("No projects are currently listed.")
    for interview in (user.interviews or []):
        evidence.add(f"Interview practice: {interview.category} ({interview.overall_score:g}%)")
    return evidence


def _ai_evidence_is_relevant(reference: str, recommendation: Dict[str, Any], user: User) -> bool:
    recommendation_text = " ".join(
        str(recommendation.get(field, ""))
        for field in ("title", "explanation", "suggested_next_action")
    ).lower()
    if reference == "No projects are currently listed.":
        return "project" in recommendation_text or "portfolio" in recommendation_text
    if reference.startswith("Interview practice:"):
        return "interview" in recommendation_text or "mock" in recommendation_text
    if reference.startswith(("Verified skill:", "Self-reported skill:", "Project:")):
        entity_name = reference.split(":", 1)[1].split("(", 1)[0].strip().lower()
        return bool(entity_name and entity_name in recommendation_text)

    for assessment in (user.assessments or []):
        if not assessment.max_score:
            continue
        percentage = assessment.score / assessment.max_score * 100
        if reference != f"{assessment.title} ({percentage:g}%)":
            continue
        terms = [assessment.title, assessment.subject, *(assessment.topics_weak or [])]
        return any(term.strip().lower() in recommendation_text for term in terms if term.strip())
    return False


def _ai_recommendation_percentages_are_grounded(
    recommendation: Dict[str, Any],
    supporting_evidence: List[str],
    readiness: Dict[str, Any],
) -> bool:
    recommendation_text = " ".join(
        str(recommendation.get(field, ""))
        for field in ("title", "explanation", "suggested_next_action", "expected_outcome")
    ).lower()
    percentages = re.findall(r"(?<![\w.])(\d+(?:\.\d+)?)\s*%", recommendation_text)
    evidence_percentages = {
        round(float(value), 1)
        for reference in supporting_evidence
        for value in re.findall(r"(?<![\w.])(\d+(?:\.\d+)?)\s*%", reference)
    }
    coverage_percent = round(float(readiness["coverage_percent"]), 1)
    return all(
        round(float(value), 1) in evidence_percentages
        or ("coverage" in recommendation_text and round(float(value), 1) == coverage_percent)
        for value in percentages
    )


async def generate_ai_insights_with_provider(user: User) -> Dict[str, Any]:
    """
    Generate grounded recommendations via the configured provider (when consented),
    falling back transparently to the deterministic Python engine.
    Deterministic scores are never overridden.
    """
    base = generate_evidence_grounded_insights(user)
    has_any_data = bool(user.assessments or user.skills or user.projects or user.interviews)

    if not has_any_data:
        return {
            **base,
            "source_mode": "insufficient-data",
            "ai_provider": "none",
            "ai_model": "",
            "ai_notice": "Insufficient student evidence to personalize AI recommendations. Log an assessment, skill, project, or interview first.",
        }

    allow_ai = bool((user.privacy_prefs or {}).get("allow_ai_evidence_analysis", False))
    if not allow_ai:
        return {
            **base,
            "source_mode": "deterministic-engine",
            "ai_provider": "none",
            "ai_model": "",
            "ai_notice": "External AI analysis is disabled in your privacy settings; showing deterministic evidence insights.",
        }

    readiness = compute_readiness_summary(user)
    context_payload = _build_grounded_student_context(user, readiness)
    context_payload["evidence_references"] = sorted(_ai_evidence_references(user))

    ai_resp = await ai_service.generate_structured(
        system_prompt=(
            "You are StudentPulse AI's academic and career readiness advisor. "
            "Generate 3 to 4 personalized recommendations strictly grounded in the provided JSON student records. "
            "Do NOT invent courses, scores, projects, or skills not present in the input. "
            "Do not introduce benchmark values, achievements, or student records not present in the input. "
            "Do not add new numeric score or percentage targets; only repeat percentages in the supporting evidence or the readiness coverage. "
            "For supporting_evidence, copy one or more exact strings from evidence_references in the JSON input. "
            "Never create, paraphrase, or infer evidence references; each reference must directly support the recommendation. "
            "Do NOT override or recompute readiness scores. "
            "Return JSON matching: {\"recommendations\": [{\"title\": str, \"type\": str, \"explanation\": str, "
            "\"supporting_evidence\": [str], \"confidence_level\": \"High\"|\"Medium\"|\"Low\", "
            "\"priority\": \"High\"|\"Medium\"|\"Low\", \"expected_outcome\": str, \"suggested_next_action\": str}]}."
        ),
        user_prompt=json.dumps(context_payload),
        schema_cls=InsightsResponseSchema,
        user_id=user.id,
    )

    if ai_resp.status == "ok" and ai_resp.data and ai_resp.data.get("recommendations"):
        recs = [
            {
                **rec,
                "supporting_evidence": [
                    item
                    for item in rec["supporting_evidence"]
                    if item in context_payload["evidence_references"]
                    and _ai_evidence_is_relevant(item, rec, user)
                ],
            }
            for rec in ai_resp.data["recommendations"]
        ]
        recs = [
            rec
            for rec in recs
            if rec["supporting_evidence"]
            and _ai_recommendation_percentages_are_grounded(rec, rec["supporting_evidence"], readiness)
        ]
        formatted = [
            {
                "id": f"ai-{idx + 1}",
                "type": rec.get("type", "AI Recommendation"),
                "title": rec["title"],
                "insight": rec["explanation"],
                "source_evidence": "; ".join(rec["supporting_evidence"]),
                "supporting_evidence": rec["supporting_evidence"],
                "confidence_level": rec["confidence_level"],
                "priority": rec["priority"],
                "expected_outcome": rec["expected_outcome"],
                "recommended_action": rec["suggested_next_action"],
            }
            for idx, rec in enumerate(recs)
        ]
        if formatted:
            return {
                "target_role": user.target_role,
                "readiness_score": readiness["overall_score"],
                "calculation_status": readiness["calculation_status"],
                "coverage_percent": readiness["coverage_percent"],
                "insights": formatted,
                "source_mode": f"ai-{ai_resp.provider}",
                "ai_provider": ai_resp.provider,
                "ai_model": ai_resp.model,
                "token_usage": {
                    "prompt_tokens": ai_resp.prompt_tokens,
                    "completion_tokens": ai_resp.completion_tokens,
                },
                "ai_notice": f"Generated by {ai_resp.provider} ({ai_resp.model}) strictly grounded in your stored records.",
            }
        ai_resp.status = "invalid_response"
        ai_resp.error_message = "AI recommendations did not cite any verified student records."

    fallback_mode = "deterministic-engine" if ai_resp.status == "unconfigured" else "deterministic-fallback"
    return {
        **base,
        "source_mode": fallback_mode,
        "ai_provider": "none",
        "ai_model": "",
        "ai_notice": ai_resp.error_message or "Using deterministic evidence-grounded engine.",
    }
