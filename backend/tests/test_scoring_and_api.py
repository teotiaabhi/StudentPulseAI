import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from starlette.requests import Request
from unittest.mock import patch

from app.core.config import settings
from app.core.database import Base, get_db
from app.main import app, get_current_user
from app.models.models import Assessment, Skill, SkillEvidence, User
from app.services.insights import evaluate_interview_answer
from app.services.scoring import compute_academic_dimension, compute_readiness_summary, compute_skill_verified_metrics
from auth_helpers import create_test_user, install_test_auth


@pytest.fixture(scope="module")
def test_client(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("db") / "test.db"
    test_engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.state.testing_session_factory = TestingSessionLocal
    install_test_auth(TestingSessionLocal)
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


def _register_and_headers(client: TestClient, email: str, name: str = "Student Test"):
    user_id, headers = create_test_user(client, email, name)
    return user_id, None, headers


def test_missing_dimensions_do_not_count_as_zero_and_empty_is_insufficient():
    empty_user = User(email="empty@example.com", hashed_password="x", full_name="Empty", target_role="Software Engineer")
    empty_user.assessments = []
    empty_user.skills = []
    empty_user.projects = []
    empty_user.interviews = []
    empty_summary = compute_readiness_summary(empty_user)
    assert empty_summary["overall_score"] is None
    assert empty_summary["calculation_status"] == "insufficient_data"

    partial_user = User(email="test@example.com", hashed_password="x", full_name="Test", target_role="Software Engineer")
    partial_user.assessments = [
        Assessment(title="Midterm", subject="DSA", grading_type="percentage", score=80, max_score=100, date_taken="2026-10-01")
    ]
    partial_user.skills = []
    partial_user.projects = []
    partial_user.interviews = []

    summary = compute_readiness_summary(partial_user)
    assert summary["overall_score"] == 80.0
    assert summary["coverage_percent"] == 25
    assert set(summary["missing_dimensions"]) == {"skills", "projects", "interview"}


def test_sgpa_cgpa_preserved_separately():
    items = [
        Assessment(title="Sem 5 SGPA", subject="Overall", grading_type="sgpa", score=8.6, max_score=10, date_taken="2026-05-01"),
        Assessment(title="DSA Midterm", subject="DSA", grading_type="percentage", score=82, max_score=100, date_taken="2026-10-01"),
    ]
    res = compute_academic_dimension(items)
    assert res is not None
    assert res["score"] == 82.0
    assert res["sgpa_latest"] == 8.6


def test_self_reported_skills_are_not_verified():
    skill = Skill(name="Cloud Computing", category="Cloud Computing", self_reported_level=85.0)
    skill.evidences = []
    metrics = compute_skill_verified_metrics(skill)
    assert metrics["verified_level"] is None
    assert metrics["verification_status"] == "Unverified (Self-Reported Only)"


def test_legacy_evidence_is_preserved_but_requires_review():
    skill = Skill(name="Cloud Computing", category="Cloud Computing", self_reported_level=85.0)
    skill.evidences = [
        SkillEvidence(
            source_type="activity",
            title="Legacy evidence",
            score_contribution=95.0,
            verified=True,
            verification_provenance="legacy_review",
            review_required=True,
            recorded_at="2026-01-01",
        )
    ]
    metrics = compute_skill_verified_metrics(skill)
    assert metrics["verified_level"] is None
    assert metrics["evidence_count"] == 0
    assert metrics["review_required_count"] == 1
    assert metrics["verification_status"] == "Needs Review (Evidence Provenance)"
    assert metrics["evidences"][0]["verified"] is False
    assert metrics["evidences"][0]["review_required"] is True


def test_skill_evidence_is_server_managed_and_preserved_with_source_history(test_client: TestClient):
    client = test_client
    _, _, headers = _register_and_headers(client, "evidence_provenance@example.com")
    skill_response = client.post(
        "/api/v1/skills",
        json={"name": "Python", "category": "Programming", "self_reported_level": 60},
        headers=headers,
    )
    assert skill_response.status_code == 201
    skill_id = skill_response.json()["id"]

    forged = client.post(
        f"/api/v1/skills/{skill_id}/evidence",
        json={
            "source_type": "assessment",
            "title": "Client claim",
            "score_contribution": 100,
            "verified": True,
            "recorded_at": "2026-11-20",
        },
        headers=headers,
    )
    assert forged.status_code == 422

    manual = client.post(
        f"/api/v1/skills/{skill_id}/evidence",
        json={
            "source_type": "certification",
            "title": "Self-reported certificate",
            "score_contribution": 100,
            "recorded_at": "2026-11-20",
        },
        headers=headers,
    )
    assert manual.status_code == 201
    manual_evidence_id = manual.json()["evidences"][0]["id"]
    assert manual.json()["verified_level"] is None
    assert manual.json()["evidences"][0]["verified"] is False
    assert manual.json()["evidences"][0]["verification_provenance"] == "self_reported"
    assert client.put(
        f"/api/v1/skills/{skill_id}/evidence/{manual_evidence_id}",
        json={"verified": True},
        headers=headers,
    ).status_code == 422

    assessment = client.post(
        "/api/v1/academics",
        json={
            "title": "Python Midterm",
            "subject": "Programming",
            "assessment_type": "Exam",
            "grading_type": "percentage",
            "score": 85,
            "max_score": 100,
            "date_taken": "2026-11-21",
            "linked_skills": ["Python"],
        },
        headers=headers,
    )
    assert assessment.status_code == 201
    metrics = client.get(f"/api/v1/skills/{skill_id}", headers=headers).json()
    assert metrics["evidence_count"] == 1
    assessment_evidence = next(item for item in metrics["evidences"] if item["source_type"] == "assessment")
    assert assessment_evidence["verified"] is True
    assert assessment_evidence["verification_provenance"] == "assessment_record"
    assert client.put(
        f"/api/v1/skills/{skill_id}/evidence/{assessment_evidence['id']}",
        json={"score_contribution": 100},
        headers=headers,
    ).status_code == 409

    assessment_id = assessment.json()["id"]
    unlinked = client.put(
        f"/api/v1/academics/{assessment_id}",
        json={"linked_skills": []},
        headers=headers,
    )
    assert unlinked.status_code == 200
    after_unlink = client.get(f"/api/v1/skills/{skill_id}", headers=headers).json()
    assert any(item["id"] == assessment_evidence["id"] for item in after_unlink["evidences"])
    assert after_unlink["verified_level"] is None
    assert after_unlink["review_required_count"] == 1

    assert client.delete(f"/api/v1/academics/{assessment_id}", headers=headers).status_code == 204
    after_delete = client.get(f"/api/v1/skills/{skill_id}", headers=headers).json()
    historical_evidence = next(
        item for item in after_delete["evidences"] if item["id"] == assessment_evidence["id"]
    )
    assert historical_evidence["review_required"] is True
    assert historical_evidence["verification_provenance"] == "source_missing"


def test_oversized_upload_is_rejected_before_storage(test_client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_BYTES", 8)
    _, _, headers = _register_and_headers(test_client, "oversized_upload@example.com")
    with patch("app.main.save_private_file") as save_file:
        response = test_client.post(
            "/api/v1/documents",
            files={"file": ("large.txt", b"0123456789", "text/plain")},
            headers=headers,
        )
    assert response.status_code == 413
    save_file.assert_not_called()


def test_source_sync_does_not_promote_legacy_evidence(test_client: TestClient):
    client = test_client
    _, _, headers = _register_and_headers(client, "legacy_sync@example.com")
    skill = client.post(
        "/api/v1/skills",
        json={"name": "Python", "category": "Programming", "self_reported_level": 60},
        headers=headers,
    ).json()
    assessment = client.post(
        "/api/v1/academics",
        json={
            "title": "Python Quiz",
            "subject": "Programming",
            "assessment_type": "Quiz",
            "grading_type": "percentage",
            "score": 75,
            "max_score": 100,
            "date_taken": "2026-11-22",
            "linked_skills": ["Python"],
        },
        headers=headers,
    ).json()

    session_factory = client.app.state.testing_session_factory
    db = session_factory()
    try:
        legacy = db.query(SkillEvidence).filter(SkillEvidence.skill_id == skill["id"]).one()
        legacy.verified = False
        legacy.verification_provenance = "legacy_review"
        legacy.review_required = True
        db.commit()
        legacy_id = legacy.id
    finally:
        db.close()

    update = client.put(
        f"/api/v1/academics/{assessment['id']}",
        json={"score": 80},
        headers=headers,
    )
    assert update.status_code == 200
    metrics = client.get(f"/api/v1/skills/{skill['id']}", headers=headers).json()
    assert metrics["evidence_count"] == 1
    assert metrics["review_required_count"] == 1
    legacy_evidence = next(item for item in metrics["evidences"] if item["id"] == legacy_id)
    assert legacy_evidence["verified"] is False
    assert legacy_evidence["review_required"] is True
    assert any(item["verified"] for item in metrics["evidences"] if item["id"] != legacy_id)


def test_interview_rubric_has_honest_metrics():
    result = evaluate_interview_answer(
        target_role="Software Engineer",
        difficulty="Intermediate",
        category="Technical",
        question="Explain how you would design an API rate limiter for a multi-tenant web service, including data structures and trade-offs.",
        answer="First, I would implement a token bucket or sliding window rate limiter backed by Redis atomic operations. This keeps latency low with O(1) lookups per tenant.",
    )
    assert 0 <= result["overall_score"] <= 100
    assert "not measured" in result["note"].lower()


def test_auth_protection_rejects_unauthenticated_requests_and_legacy_auth(test_client: TestClient):
    client = test_client

    # Unauthenticated access to protected route must return 401
    unauth = client.get("/api/v1/dashboard/overview")
    assert unauth.status_code == 401

    _, _, headers = _register_and_headers(client, "authflow_user1@example.com", "Auth Flow")

    # Empty state for newly registered student
    dash = client.get("/api/v1/dashboard/overview", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["readiness"]["overall_score"] is None
    assert dash.json()["readiness"]["calculation_status"] == "insufficient_data"

    assert client.post("/api/v1/auth/login", json={"email": "x", "password": "x"}, headers=headers).status_code == 404
    assert client.post(
        "/api/v1/auth/register",
        json={"email": "x", "password": "x", "full_name": "X"},
        headers=headers,
    ).status_code == 404


def test_real_data_mode_requires_completed_profile_setup(test_client: TestClient):
    user_id, headers = create_test_user(
        test_client,
        "incomplete_setup@example.com",
        "Incomplete Setup",
        data_mode="demo",
        onboarding_completed=False,
    )
    switch = test_client.patch("/api/v1/auth/data-mode", json={"mode": "real"}, headers=headers)
    assert switch.status_code == 409
    assert "profile setup" in switch.json()["detail"].lower()

    demo_mode = test_client.patch("/api/v1/auth/data-mode", json={"mode": "demo"}, headers=headers)
    assert demo_mode.status_code == 200
    assert demo_mode.json()["user"]["data_mode"] == "demo"


def test_google_identity_provisions_demo_user_and_links_legacy_user(test_client: TestClient, monkeypatch):
    session_factory = test_client.app.state.testing_session_factory
    identity = {
        "id": "ef8a1f0a-502c-4c80-a831-8ece0da5a2ea",
        "email": "new.google@example.com",
        "email_confirmed_at": "2026-01-01T00:00:00Z",
        "user_metadata": {"full_name": "Google Student", "avatar_url": "https://images.example.test/avatar.png"},
    }
    monkeypatch.setattr("app.main.verify_supabase_access_token", lambda _token: identity)
    db = session_factory()
    request = Request({"type": "http", "method": "GET", "path": "/", "headers": []})
    try:
        created = get_current_user(request, "Bearer unit-test-token", db)
        assert created.supabase_auth_id == identity["id"]
        assert created.full_name == "Google Student"
        assert created.data_mode == "demo"
        assert created.onboarding_completed is False
        assert created.skills == []

        legacy = User(
            email="legacy.google@example.com",
            full_name="Old Profile Name",
            hashed_password="legacy-password-hash",
            data_mode="real",
            onboarding_completed=True,
        )
        db.add(legacy)
        db.commit()
        legacy_id = legacy.id
        identity["email"] = legacy.email
        identity["id"] = "33e1ff51-f29f-4e16-9c2c-b623f05c29f0"
        linked = get_current_user(request, "Bearer unit-test-token", db)
        assert linked.id == legacy_id
        assert linked.supabase_auth_id == identity["id"]
        assert linked.full_name == "Google Student"
        assert linked.data_mode == "real"
    finally:
        db.close()


def test_student_data_isolation_and_full_crud(test_client: TestClient):
    client = test_client
    _, _, headers_a = _register_and_headers(client, "student_a@example.com", "Student A")
    _, _, headers_b = _register_and_headers(client, "student_b@example.com", "Student B")

    # Student A creates a skill, assessment, project, goal, action, milestone
    sk_resp = client.post(
        "/api/v1/skills",
        json={"name": "Python", "category": "Programming", "self_reported_level": 60},
        headers=headers_a,
    )
    assert sk_resp.status_code == 201
    skill_id = sk_resp.json()["id"]

    as_resp = client.post(
        "/api/v1/academics",
        json={
            "title": "Python Lab 1",
            "subject": "Python",
            "assessment_type": "Lab",
            "grading_type": "percentage",
            "score": 90,
            "max_score": 100,
            "date_taken": "2026-11-01",
            "linked_skills": ["Python"],
        },
        headers=headers_a,
    )
    assert as_resp.status_code == 201
    assessment_id = as_resp.json()["id"]

    # Verify Student A's Python skill is now verified via assessment evidence
    sk_get = client.get(f"/api/v1/skills/{skill_id}", headers=headers_a)
    assert sk_get.status_code == 200
    assert sk_get.json()["verified_level"] == 90.0

    # Student B CANNOT read, update, or delete Student A's skill or assessment
    assert client.get(f"/api/v1/skills/{skill_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/skills/{skill_id}", headers=headers_b).status_code == 404
    assert client.get(f"/api/v1/academics/{assessment_id}", headers=headers_b).status_code == 404
    assert client.put(f"/api/v1/academics/{assessment_id}", json={"score": 10}, headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/academics/{assessment_id}", headers=headers_b).status_code == 404

    # Assessment evidence remains auditable and is marked for review when its source is deleted
    upd_as = client.put(f"/api/v1/academics/{assessment_id}", json={"score": 95}, headers=headers_a)
    assert upd_as.status_code == 200
    assert upd_as.json()["percentage"] == 95.0

    del_as = client.delete(f"/api/v1/academics/{assessment_id}", headers=headers_a)
    assert del_as.status_code == 204
    sk_after = client.get(f"/api/v1/skills/{skill_id}", headers=headers_a)
    assert sk_after.json()["verified_level"] is None
    assert len(sk_after.json()["evidences"]) == 1
    assert sk_after.json()["evidences"][0]["review_required"] is True
    assert sk_after.json()["evidences"][0]["verification_provenance"] == "source_missing"

    # Project CRUD + URL validation
    bad_proj = client.post(
        "/api/v1/projects",
        json={"name": "Bad", "description": "Test", "github_url": "javascript:alert(1)"},
        headers=headers_a,
    )
    assert bad_proj.status_code == 422

    pr_resp = client.post(
        "/api/v1/projects",
        json={
            "name": "API Gateway",
            "description": "FastAPI service",
            "technologies": ["Python"],
            "github_url": "https://github.com/student/api",
            "status": "Completed",
            "skills_demonstrated": ["Python"],
        },
        headers=headers_a,
    )
    assert pr_resp.status_code == 201
    proj_id = pr_resp.json()["id"]
    project_evidence = client.get(f"/api/v1/skills/{skill_id}", headers=headers_a).json()
    linked_project_evidence = next(item for item in project_evidence["evidences"] if item["source_type"] == "project")
    assert linked_project_evidence["verified"] is True
    assert linked_project_evidence["verification_provenance"] == "project_record"
    assert client.get(f"/api/v1/projects/{proj_id}", headers=headers_b).status_code == 404
    assert client.put(f"/api/v1/projects/{proj_id}", json={"status": "In Progress"}, headers=headers_a).status_code == 200
    assert client.delete(f"/api/v1/projects/{proj_id}", headers=headers_a).status_code == 204
    project_after_delete = client.get(f"/api/v1/skills/{skill_id}", headers=headers_a).json()
    historical_project_evidence = next(
        item for item in project_after_delete["evidences"] if item["id"] == linked_project_evidence["id"]
    )
    assert historical_project_evidence["review_required"] is True
    assert historical_project_evidence["verification_provenance"] == "source_missing"

    # Goal & Action & Milestone & Notification CRUD
    goal_id = client.post("/api/v1/goals", json={"title": "Ship 2 projects", "target_value": 2}, headers=headers_a).json()["id"]
    assert client.put(f"/api/v1/goals/{goal_id}", json={"completed": True}, headers=headers_a).status_code == 200
    assert client.delete(f"/api/v1/goals/{goal_id}", headers=headers_a).status_code == 204

    act_id = client.post("/api/v1/actions", json={"title": "Practice DP"}, headers=headers_a).json()["id"]
    assert client.put(f"/api/v1/actions/{act_id}", json={"title": "Practice DP + Graphs"}, headers=headers_a).status_code == 200
    assert client.delete(f"/api/v1/actions/{act_id}", headers=headers_a).status_code == 204

    ms_id = client.post("/api/v1/roadmap/milestones", json={"target_role": "Software Engineer", "title": "Deploy App"}, headers=headers_a).json()["id"]
    assert client.put(f"/api/v1/roadmap/milestones/{ms_id}", json={"completed": True}, headers=headers_a).status_code == 200
    assert client.delete(f"/api/v1/roadmap/milestones/{ms_id}", headers=headers_a).status_code == 204

    # Interview submit + delete
    iv = client.post(
        "/api/v1/interviews/submit",
        json={
            "target_role": "Software Engineer",
            "difficulty": "Intermediate",
            "category": "Technical",
            "question": "Explain how you would design an API rate limiter.",
            "answer": "First, I would use a token bucket backed by Redis atomic operations with O(1) lookup latency.",
        },
        headers=headers_a,
    )
    assert iv.status_code == 201
    sid = iv.json()["session_id"]
    assert client.get(f"/api/v1/interviews/{sid}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/interviews/{sid}", headers=headers_a).status_code == 204


def test_document_upload_security_pdf_and_isolation(test_client: TestClient, tmp_path):
    from app.core.config import settings

    settings.PRIVATE_UPLOAD_DIR = str(tmp_path / "private_docs")
    client = test_client
    _, _, headers_a = _register_and_headers(client, "doc_a@example.com", "Doc A")
    _, _, headers_b = _register_and_headers(client, "doc_b@example.com", "Doc B")

    # Reject executable / unsupported extension
    bad_ext = client.post(
        "/api/v1/documents",
        files={"file": ("payload.exe", b"MZ\x90\x00", "application/octet-stream")},
        data={"category": "Other"},
        headers=headers_a,
    )
    assert bad_ext.status_code == 422

    # Reject spoofed PDF signature
    bad_pdf = client.post(
        "/api/v1/documents",
        files={"file": ("fake.pdf", b"not-a-pdf", "application/pdf")},
        data={"category": "Resume"},
        headers=headers_a,
    )
    assert bad_pdf.status_code == 422

    # Valid minimal PDF (contains selectable text "Python SQL" or valid PDF structure)
    minimal_pdf = (
        b"%PDF-1.4\n"
        b"1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n"
        b"2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n"
        b"3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n"
        b"4 0 obj<< /Length 44 >>stream\nBT /F1 12 Tf 72 720 Td (Python SQL Resume) Tj ET\nendstream\nendobj\n"
        b"5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n"
        b"xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000335 00000 n \n"
        b"trailer<< /Size 6 /Root 1 0 R >>\nstartxref\n405\n%%EOF"
    )
    up = client.post(
        "/api/v1/documents",
        files={"file": ("resume.pdf", minimal_pdf, "application/pdf")},
        data={"category": "Resume"},
        headers=headers_a,
    )
    assert up.status_code == 201, up.text
    doc_data = up.json()
    doc_id = doc_data["id"]
    assert doc_data["processing_status"] in ("Completed", "Needs Review", "Needs OCR")

    # Duplicate upload must be rejected (409)
    dup = client.post(
        "/api/v1/documents",
        files={"file": ("resume_copy.pdf", minimal_pdf, "application/pdf")},
        data={"category": "Resume"},
        headers=headers_a,
    )
    assert dup.status_code == 409

    # Cross-student isolation: Student B cannot view, download, or delete Student A's document
    assert client.get(f"/api/v1/documents/{doc_id}", headers=headers_b).status_code == 404
    assert client.get(f"/api/v1/documents/{doc_id}/download", headers=headers_b).status_code == 404
    assert client.delete(f"/api/v1/documents/{doc_id}", headers=headers_b).status_code == 404

    # Authenticated owner download succeeds
    dl = client.get(f"/api/v1/documents/{doc_id}/download", headers=headers_a)
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-")

    # Confirm extracted field if present (must remain unverified in skills)
    if doc_data["extracted_fields"]:
        fid = doc_data["extracted_fields"][0]["id"]
        rev = client.patch(f"/api/v1/documents/{doc_id}/fields/{fid}", json={"action": "confirm"}, headers=headers_a)
        assert rev.status_code == 200

    # Delete removes DB row and private file
    assert client.delete(f"/api/v1/documents/{doc_id}", headers=headers_a).status_code == 204
    assert client.get(f"/api/v1/documents/{doc_id}", headers=headers_a).status_code == 404


def test_profile_notifications_search_and_dashboard_sync(test_client: TestClient):
    client = test_client
    _, _, headers_a = _register_and_headers(client, "sync_a@example.com", "Sync User A")
    _, _, headers_b = _register_and_headers(client, "sync_b@example.com", "Sync User B")

    # Onboarding & profile update persistence
    ob = client.post(
        "/api/v1/onboarding",
        json={
            "college": "IIT Demo",
            "degree": "B.Tech CSE",
            "semester": 7,
            "technical_interests": ["Cloud Infrastructure"],
            "current_skills": [{"name": "Python", "category": "Programming", "self_reported_level": 75}],
            "target_role": "Cloud Engineer",
            "career_goals": "Build reliable cloud services.",
        },
        headers=headers_a,
    )
    assert ob.status_code == 200
    assert ob.json()["user"]["target_role"] == "Cloud Engineer"
    assert ob.json()["user"]["full_name"] == "Sync User A"

    prof = client.put(
        "/api/v1/profile",
        json={"headline": "Cloud Systems Student", "github_url": "https://github.com/sync-user"},
        headers=headers_a,
    )
    assert prof.status_code == 200
    assert prof.json()["user"]["headline"] == "Cloud Systems Student"

    # Notifications exist from registration & enforce cross-user isolation
    notifs = client.get("/api/v1/notifications", headers=headers_a)
    assert notifs.status_code == 200
    assert len(notifs.json()["notifications"]) >= 1
    nid = notifs.json()["notifications"][0]["id"]
    assert client.patch(f"/api/v1/notifications/{nid}/read", headers=headers_b).status_code == 404
    assert client.patch(f"/api/v1/notifications/{nid}/read", headers=headers_a).status_code == 200
    assert client.delete(f"/api/v1/notifications/{nid}", headers=headers_a).status_code == 204

    # Duplicate skill rename returns 409
    sk2 = client.post(
        "/api/v1/skills",
        json={"name": "Docker", "category": "Cloud Computing", "self_reported_level": 65},
        headers=headers_a,
    )
    assert sk2.status_code == 201
    dup_rename = client.put(f"/api/v1/skills/{sk2.json()['id']}", json={"name": "Python"}, headers=headers_a)
    assert dup_rename.status_code == 409

    # Add assessment -> Dashboard recalculates dynamically
    client.post(
        "/api/v1/academics",
        json={
            "title": "Cloud Networking Exam",
            "subject": "Cloud Computing",
            "assessment_type": "Exam",
            "grading_type": "percentage",
            "score": 92,
            "max_score": 100,
            "date_taken": "2026-11-20",
            "linked_skills": ["Python"],
        },
        headers=headers_a,
    )
    dash = client.get("/api/v1/dashboard/overview", headers=headers_a)
    assert dash.status_code == 200
    assert dash.json()["readiness"]["dimensions"]["academic"]["score"] == 92.0
    assert dash.json()["readiness"]["overall_score"] is not None

    # Search finds Student A's records and never leaks to Student B
    srch_a = client.get("/api/v1/search?q=Cloud", headers=headers_a)
    assert srch_a.status_code == 200
    assert len(srch_a.json()["results"]) >= 1
    srch_b = client.get("/api/v1/search?q=Cloud", headers=headers_b)
    assert srch_b.status_code == 200
    assert len(srch_b.json()["results"]) == 0
