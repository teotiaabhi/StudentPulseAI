from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.models import (
    ActionItem,
    ActivityLog,
    Assessment,
    InterviewSession,
    Notification,
    Project,
    Skill,
    SkillEvidence,
    StudentGoal,
    StudentMilestone,
    User,
)

DEMO_USER_EMAIL = "abhishek@studentpulse.ai"


def seed_demo_data(db: Session) -> User:
    existing = db.query(User).filter(User.email == DEMO_USER_EMAIL).first()
    if existing:
        return existing

    user = User(
        email=DEMO_USER_EMAIL,
        hashed_password=hash_password("StudentPulse2026!"),
        full_name="Abhishek Sharma",
        headline="B.Tech CSE Junior • Backend & Security Systems",
        bio="Focusing on distributed Python APIs, SQL optimization, and practical application security.",
        college="National Institute of Technology",
        degree="B.Tech Computer Science & Engineering",
        specialization="Systems & Cybersecurity",
        semester=6,
        graduation_year=2027,
        location="India",
        target_role="Software Engineer",
        career_goals="Secure a Software Engineering internship and transition into backend & security-conscious distributed systems.",
        technical_interests=["Backend Systems", "Data Structures", "Cloud Security", "Python APIs"],
        onboarding_completed=True,
    )
    db.add(user)
    db.flush()

    assessments = [
        Assessment(
            user_id=user.id,
            title="Data Structures Midterm",
            subject="Data Structures",
            assessment_type="Exam",
            grading_type="percentage",
            score=76,
            max_score=100,
            date_taken="2026-08-18",
            semester=6,
            topics_strong=["Arrays & Hashing", "Linked Lists", "Stacks & Queues"],
            topics_weak=["Dynamic Programming", "Graph Shortest Paths"],
            linked_skills=["Data Structures", "Java"],
            notes="Strong on linear structures; lost marks on DP state transitions.",
        ),
        Assessment(
            user_id=user.id,
            title="Database Management Lab Eval",
            subject="SQL & Databases",
            assessment_type="Lab",
            grading_type="percentage",
            score=84,
            max_score=100,
            date_taken="2026-09-05",
            semester=6,
            topics_strong=["Joins & Subqueries", "Normalization (3NF/BCNF)"],
            topics_weak=["Query Indexing & Execution Plans"],
            linked_skills=["SQL"],
            notes="Clean schema design; optimize composite index choices.",
        ),
        Assessment(
            user_id=user.id,
            title="Python Backend Practical",
            subject="Python Programming",
            assessment_type="Lab",
            grading_type="percentage",
            score=88,
            max_score=100,
            date_taken="2026-09-22",
            semester=6,
            topics_strong=["FastAPI Routing", "Async I/O", "Pydantic Validation"],
            topics_weak=["Unit Test Mocking"],
            linked_skills=["Python"],
            notes="Delivered working REST service ahead of time.",
        ),
        Assessment(
            user_id=user.id,
            title="Object-Oriented Design Quiz",
            subject="Java & OOP",
            assessment_type="Quiz",
            grading_type="percentage",
            score=71,
            max_score=100,
            date_taken="2026-10-10",
            semester=6,
            topics_strong=["Inheritance & Interfaces", "Collections"],
            topics_weak=["Concurrency & ExecutorService"],
            linked_skills=["Java"],
            notes="Java fundamentals improving; thread safety needs practice.",
        ),
        Assessment(
            user_id=user.id,
            title="Network & Application Security Test",
            subject="Cybersecurity",
            assessment_type="Exam",
            grading_type="percentage",
            score=79,
            max_score=100,
            date_taken="2026-10-28",
            semester=6,
            topics_strong=["OWASP Top 10", "TLS Handshake"],
            topics_weak=["SIEM Log Correlation"],
            linked_skills=["Cybersecurity"],
            notes="Solid conceptual grasp; needs practical SIEM telemetry lab.",
        ),
        Assessment(
            user_id=user.id,
            title="Algorithms & Complexity Benchmark",
            subject="Data Structures",
            assessment_type="Quiz",
            grading_type="percentage",
            score=81,
            max_score=100,
            date_taken="2026-11-14",
            semester=6,
            topics_strong=["Trees & BST", "Greedy Algorithms"],
            topics_weak=["Memoization Patterns"],
            linked_skills=["Data Structures"],
            notes="Up +5% compared to midterm benchmark.",
        ),
    ]
    db.add_all(assessments)

    skill_specs = [
        ("Python", "Programming", 84, [("assessment", "Python Backend Practical (88%)", 82, "2026-09-22"), ("project", "LogPulse Anomaly API", 80, "2026-10-19")]),
        ("Java", "Programming", 72, [("assessment", "Object-Oriented Design Quiz (71%)", 68, "2026-10-10")]),
        ("Data Structures", "Problem Solving", 78, [("assessment", "Data Structures Midterm (76%)", 74, "2026-08-18"), ("assessment", "Algorithms Benchmark (81%)", 77, "2026-11-14")]),
        ("SQL", "Databases", 80, [("assessment", "Database Management Lab Eval (84%)", 81, "2026-09-05"), ("project", "Campus Analytics Warehouse", 78, "2026-10-02")]),
        ("Cybersecurity", "Cybersecurity", 74, [("assessment", "Network & App Security Test (79%)", 74, "2026-10-28")]),
        ("Communication", "Communication", 68, [("interview", "Behavioral Mock Session #1", 67, "2026-11-02")]),
        ("Cloud Computing", "Cloud Computing", 60, []),
    ]

    for name, cat, self_lvl, ev_list in skill_specs:
        skill = Skill(user_id=user.id, name=name, category=cat, self_reported_level=self_lvl)
        db.add(skill)
        db.flush()
        for src_type, title, contrib, rec_at in ev_list:
            db.add(
                SkillEvidence(
                    skill_id=skill.id,
                    source_type=src_type,
                    title=title,
                    score_contribution=contrib,
                    verified=True,
                    recorded_at=rec_at,
                )
            )

    projects = [
        Project(
            user_id=user.id,
            name="LogPulse Anomaly Detection API",
            description="Built an asynchronous FastAPI service that ingests Nginx and SSH auth logs, extracts brute-force patterns, and flags suspicious IP bursts.",
            technologies=["Python", "FastAPI", "PostgreSQL", "Docker"],
            github_url="https://github.com/abhishek-demo/logpulse-api",
            live_url="https://logpulse-demo.vercel.app",
            status="Completed",
            skills_demonstrated=["Python", "SQL", "Cybersecurity"],
            evidence_summary="Processed 120k synthetic log lines with <45ms p95 query latency and 18 unit tests.",
            evidence_attachments=[
                {"label": "Architecture Diagram", "url": "https://github.com/abhishek-demo/logpulse-api#architecture", "type": "Doc"},
                {"label": "Pytest Coverage Report", "url": "https://github.com/abhishek-demo/logpulse-api/actions", "type": "Test"},
            ],
            outcomes="Reduced false-positive brute-force alerts by 32% using sliding-window thresholds.",
            evaluation_score=86.0,
            evaluation_notes={
                "strengths": ["Clear problem statement", "Repository & tests linked", "Mapped to 3 core skills"],
                "gaps": ["Add live SIEM dashboard screenshot for stakeholder clarity"],
            },
        ),
        Project(
            user_id=user.id,
            name="Campus Placement & Course Analytics DB",
            description="Designed a normalized PostgreSQL schema with window-function reporting views to track semester progression across departments.",
            technologies=["SQL", "PostgreSQL", "Python"],
            github_url="https://github.com/abhishek-demo/campus-analytics-sql",
            live_url="",
            status="Completed",
            skills_demonstrated=["SQL", "Python"],
            evidence_summary="14 analytical SQL queries benchmarked with EXPLAIN ANALYZE.",
            evidence_attachments=[{"label": "ER Schema", "url": "https://github.com/abhishek-demo/campus-analytics-sql", "type": "Schema"}],
            outcomes="Improved multi-join query execution from 410ms to 58ms with composite indexes.",
            evaluation_score=81.0,
            evaluation_notes={
                "strengths": ["Indexed query benchmarks documented", "Clean relational modeling"],
                "gaps": ["Expose REST endpoints or UI charts on top of SQL views"],
            },
        ),
        Project(
            user_id=user.id,
            name="DSA Pattern Tracker & Visualizer",
            description="Interactive algorithm practice tracker focusing on dynamic programming and graph traversal dry-runs.",
            technologies=["Java", "TypeScript", "React"],
            github_url="https://github.com/abhishek-demo/dsa-pattern-tracker",
            live_url="",
            status="In Progress",
            skills_demonstrated=["Java", "Data Structures"],
            evidence_summary="Implemented BFS/DFS & Dijkstra step visualizers; DP module currently in progress.",
            evidence_attachments=[],
            outcomes="Used weekly to review midterm weak topics.",
            evaluation_score=64.0,
            evaluation_notes={
                "strengths": ["Directly targets weak DSA assessment topics"],
                "gaps": ["Complete DP visualizer and mark project Completed"],
            },
        ),
    ]
    db.add_all(projects)

    interviews = [
        InterviewSession(
            user_id=user.id,
            target_role="Software Engineer",
            difficulty="Intermediate",
            category="Technical",
            question="Explain how you would design an API rate limiter for a multi-tenant web service, including data structures and trade-offs.",
            answer="First, I would choose between a token bucket and sliding window counter depending on burst tolerance. Using Redis atomic Lua scripts, each tenant key stores remaining tokens and last refill timestamp so distributed API instances stay consistent with O(1) lookup latency. The main trade-off is memory overhead per active tenant versus exactness under high concurrency.",
            relevance_score=84.0,
            technical_accuracy_score=82.0,
            clarity_score=78.0,
            structure_score=80.0,
            overall_score=81.3,
            areas_to_improve=["Mention fallback behavior if the Redis cache node becomes temporarily unavailable."],
            suggested_approach="Strong technical anchor; close with graceful degradation or fail-open vs fail-closed trade-offs.",
            evaluation_mode="deterministic-rubric",
            ai_provider="none",
        ),
        InterviewSession(
            user_id=user.id,
            target_role="Software Engineer",
            difficulty="Intermediate",
            category="Behavioral",
            question="Tell me about a technical bug or architectural disagreement in a project. How did you diagnose it and align with your team?",
            answer="During our database project, queries slowed down as test rows grew. I ran EXPLAIN ANALYZE, noticed sequential scans on foreign keys, and proposed composite indexes. My teammate worried about write overhead, so we benchmarked both read and write latency and agreed on indexing the two high-frequency lookup columns.",
            relevance_score=74.0,
            technical_accuracy_score=70.0,
            clarity_score=69.0,
            structure_score=68.0,
            overall_score=70.3,
            areas_to_improve=[
                "Explicitly quantify the final result (e.g., latency drop percentage) using STAR structure.",
                "Highlight how you communicated the trade-off to keep alignment.",
            ],
            suggested_approach="Frame clearly with Situation, Task, Action, and quantified Result.",
            evaluation_mode="deterministic-rubric",
            ai_provider="none",
        ),
    ]
    db.add_all(interviews)

    actions = [
        ActionItem(
            user_id=user.id,
            title="Complete 3 Dynamic Programming & Graph DSA exercises",
            category="Skill Gap",
            priority="High",
            estimated_time="3 hours",
            why_it_matters="Data Structures Midterm flagged DP & Graph Shortest Paths as weak topics (76%).",
            expected_benefit="+6 pts estimated lift in Data Structures verified readiness.",
            source_evidence="Assessment: Data Structures Midterm",
            completed=False,
            due_label="Due in 3 days",
        ),
        ActionItem(
            user_id=user.id,
            title="Add a Python + Cloud deployment evidence artifact",
            category="Project Evidence",
            priority="High",
            estimated_time="4 hours",
            why_it_matters="Cloud Computing is currently self-reported (60%) with zero verified evidence.",
            expected_benefit="Converts Cloud Computing from Unverified to Partially Verified.",
            source_evidence="Skill Inventory: Cloud Computing",
            completed=False,
            due_label="This week",
        ),
        ActionItem(
            user_id=user.id,
            title="Practice 1 Behavioral & 1 Problem-Solving mock interview",
            category="Interview Prep",
            priority="Medium",
            estimated_time="45 mins",
            why_it_matters="Behavioral session scored 70.3% vs 78%+ target benchmark.",
            expected_benefit="Improves Communication & STAR answer structure.",
            source_evidence="Interview Session #2",
            completed=False,
            due_label="This weekend",
        ),
        ActionItem(
            user_id=user.id,
            title="Refine STAR storytelling & technical conciseness",
            category="Communication",
            priority="Medium",
            estimated_time="1 hour",
            why_it_matters="Communication evidence is currently 67% vs 76% target role benchmark.",
            expected_benefit="Boosts clarity across Behavioral and HR rounds.",
            source_evidence="Skill Inventory: Communication",
            completed=True,
            due_label="Completed",
        ),
    ]
    db.add_all(actions)

    goals = [
        StudentGoal(
            user_id=user.id,
            title="Reach 78/100 Career Readiness",
            metric_type="readiness",
            current_value=74,
            target_value=78,
            unit="pts",
            due_date="2026-12-31",
        ),
        StudentGoal(
            user_id=user.id,
            title="Verify Cloud Computing Evidence",
            metric_type="custom",
            current_value=0,
            target_value=1,
            unit="artifact",
            due_date="2026-12-20",
        ),
        StudentGoal(
            user_id=user.id,
            title="Complete 3 Mock Interviews",
            metric_type="interviews",
            current_value=2,
            target_value=3,
            unit="sessions",
            due_date="2026-12-25",
        ),
    ]
    db.add_all(goals)

    milestones = [
        StudentMilestone(
            user_id=user.id,
            target_role="Software Engineer",
            phase="Portfolio Polish",
            title="Containerize & Deploy LogPulse API with CI",
            description="Ship live health check endpoint and GitHub Actions pytest workflow.",
            required_skills=["Python", "Cloud Computing"],
            recommended_project="LogPulse Anomaly Detection API",
            certification="Docker / AWS Cloud Practitioner",
            completed=False,
        )
    ]
    db.add_all(milestones)

    notifications = [
        Notification(
            user_id=user.id,
            category="skill_gap",
            title="Unverified Skill Claim: Cloud Computing",
            message="Cloud Computing is self-reported (60%) with 0 linked evidence artifacts.",
            link_path="/app/skills",
            is_read=False,
        ),
        Notification(
            user_id=user.id,
            category="action",
            title="Priority DSA Action Due",
            message="Complete 3 Dynamic Programming & Graph DSA exercises to address midterm gaps.",
            link_path="/app/insights",
            is_read=False,
        ),
    ]
    db.add_all(notifications)

    activities = [
        ActivityLog(
            user_id=user.id,
            event_type="assessment",
            title="Logged Algorithms & Complexity Benchmark (81%)",
            detail="+5% improvement over Data Structures Midterm",
            timestamp_label="2 days ago",
        ),
        ActivityLog(
            user_id=user.id,
            event_type="interview",
            title="Completed Behavioral Mock Interview (70.3%)",
            detail="Feedback generated across 4 rubric dimensions",
            timestamp_label="4 days ago",
        ),
        ActivityLog(
            user_id=user.id,
            event_type="project",
            title="Updated LogPulse Anomaly Detection API",
            detail="Added pytest coverage evidence & 3 skill tags",
            timestamp_label="1 week ago",
        ),
        ActivityLog(
            user_id=user.id,
            event_type="assessment",
            title="Logged Network & App Security Test (79%)",
            detail="Verified Cybersecurity foundational evidence",
            timestamp_label="2 weeks ago",
        ),
    ]
    db.add_all(activities)
    db.commit()
    db.refresh(user)
    return user
