import json
from unittest.mock import AsyncMock, patch
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.core.database import Base, get_db
from app.integrations.ai.providers import GeminiInterviewEvaluationSchema, GeminiProvider, ai_rate_limiter
from app.main import app
from auth_helpers import create_test_user, install_test_auth


@pytest.fixture(autouse=True)
def gemini_primary_provider(monkeypatch):
    monkeypatch.setattr(settings, "AI_PRIMARY_PROVIDER", "gemini")


@pytest.fixture(scope="module")
def gemini_client(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("gemini_db") / "test.db"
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


def _register(client: TestClient, email_prefix: str):
    _, headers = create_test_user(client, f"{email_prefix}_{uuid.uuid4().hex[:6]}@university.edu", "Gemini Tester")
    return headers


def test_gemini_missing_api_key_returns_unconfigured_and_transparent_fallback(gemini_client: TestClient):
    ai_rate_limiter._hits.clear()
    headers = _register(gemini_client, "no_key")
    gemini_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": True}},
        headers=headers,
    )
    prev_key = settings.GEMINI_API_KEY
    settings.GEMINI_API_KEY = ""
    try:
        iv = gemini_client.post(
            "/api/v1/interviews/submit",
            json={
                "target_role": "Software Engineer",
                "difficulty": "Intermediate",
                "category": "Technical",
                "question": "Explain token bucket rate limiting.",
                "answer": "First, a token bucket refills at a constant rate and allows bounded bursts in O(1).",
            },
            headers=headers,
        )
        assert iv.status_code == 201
        body = iv.json()
        assert body["evaluation_mode"] == "deterministic-rubric"
        assert body["ai_provider"] == "none"
    finally:
        settings.GEMINI_API_KEY = prev_key


def test_gemini_interview_success_with_mocked_response_and_skill_isolation(gemini_client: TestClient):
    ai_rate_limiter._hits.clear()
    headers = _register(gemini_client, "gem_ok")
    gemini_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": True}},
        headers=headers,
    )

    # Add Communication skill with 0 evidence to prove high interview score does NOT auto-verify skills
    sk = gemini_client.post(
        "/api/v1/skills",
        json={"name": "Communication", "category": "Communication", "self_reported_level": 50},
        headers=headers,
    ).json()

    mock_gemini_json = {
        "overall_evaluation": "Clear architectural reasoning using Redis token bucket.",
        "evaluation_dimensions": {
            "technical_correctness": 90,
            "conceptual_understanding": 88,
            "clarity_of_explanation": 85,
            "problem_solving_approach": 87,
            "communication_quality": 86,
        },
        "strengths": ["Identified Redis atomic operations", "Mentioned O(1) lookup"],
        "weaknesses": ["Discuss fail-open vs fail-closed behavior during cache outage"],
        "missing_concepts": ["Clock skew", "Failover policy"],
        "improved_sample_answer": "Use a Redis Lua token bucket for atomic O(1) updates and define a fail-open fallback.",
        "learning_recommendations": ["Review distributed rate limiter failure modes"],
    }

    fake_http_response = httpx.Response(
        200,
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"),
        json={
            "candidates": [{"content": {"parts": [{"text": json.dumps(mock_gemini_json)}]}}],
            "usageMetadata": {"promptTokenCount": 140, "candidatesTokenCount": 95},
        },
    )

    prev_key = settings.GEMINI_API_KEY
    settings.GEMINI_API_KEY = "test-secret-key-not-logged"
    try:
        with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=fake_http_response)) as mock_post:
            resp = gemini_client.post(
                "/api/v1/interviews/submit",
                json={
                    "target_role": "Software Engineer",
                    "difficulty": "Intermediate",
                    "category": "Technical",
                    "question": "Design an API rate limiter.",
                    "answer": "First, I would use Redis with a token bucket algorithm for O(1) distributed checks.",
                },
                headers=headers,
            )
            assert resp.status_code == 201, resp.text
            data = resp.json()
            assert data["evaluation_mode"] == "ai-gemini"
            assert data["ai_provider"] == "gemini"
            assert data["overall_score"] == 87.2
            assert data["feedback_payload"]["missing_concepts"] == ["Clock skew", "Failover policy"]
            assert data["feedback_payload"]["token_usage"]["prompt_tokens"] == 140
            # Verify key was passed in header, never query string
            called_kwargs = mock_post.call_args.kwargs
            assert called_kwargs["headers"]["x-goog-api-key"] == "test-secret-key-not-logged"
            assert "key=" not in str(mock_post.call_args.args[0])

        # Verify session persisted in history
        hist = gemini_client.get("/api/v1/interviews", headers=headers).json()["sessions"]
        assert len(hist) == 1
        assert hist[0]["evaluation_mode"] == "ai-gemini"

        # Verify Communication skill remained Unverified (AI feedback != verified practical skill)
        sk_check = gemini_client.get(f"/api/v1/skills/{sk['id']}", headers=headers).json()
        assert sk_check["verified_level"] is None
    finally:
        settings.GEMINI_API_KEY = prev_key


def test_gemini_invalid_response_and_timeout_fallback_transparently(gemini_client: TestClient):
    ai_rate_limiter._hits.clear()
    headers = _register(gemini_client, "gem_err")
    gemini_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": True}},
        headers=headers,
    )
    prev_key = settings.GEMINI_API_KEY
    settings.GEMINI_API_KEY = "test-secret-key"

    try:
        # 1. Invalid JSON from Gemini -> deterministic-fallback
        bad_json_resp = httpx.Response(
            200,
            request=httpx.Request("POST", "https://example.com"),
            json={"candidates": [{"content": {"parts": [{"text": "NOT VALID JSON {["}]}}]},
        )
        with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=bad_json_resp)):
            r_bad = gemini_client.post(
                "/api/v1/interviews/submit",
                json={
                    "target_role": "Software Engineer",
                    "difficulty": "Intermediate",
                    "category": "Technical",
                    "question": "Explain hash maps.",
                    "answer": "Hash maps use a hash function to map keys to buckets in O(1) average time.",
                },
                headers=headers,
            )
            assert r_bad.status_code == 201
            assert r_bad.json()["evaluation_mode"] == "deterministic-fallback"
            assert r_bad.json()["ai_provider"] == "none"

        # 2. Timeout -> deterministic-fallback
        with patch("httpx.AsyncClient.post", new=AsyncMock(side_effect=httpx.ReadTimeout("Timed out"))):
            r_to = gemini_client.post(
                "/api/v1/interviews/submit",
                json={
                    "target_role": "Software Engineer",
                    "difficulty": "Intermediate",
                    "category": "Technical",
                    "question": "Explain processes vs threads.",
                    "answer": "Processes have isolated memory while threads share address space within a process.",
                },
                headers=headers,
            )
            assert r_to.status_code == 201
            assert r_to.json()["evaluation_mode"] == "deterministic-fallback"
            assert "timed out" in r_to.json()["feedback_payload"]["ai_notice"].lower()

        # 3. Direct GeminiProvider rate limit test (HTTP 429)
        rate_resp = httpx.Response(
            429,
            request=httpx.Request("POST", "https://example.com"),
            json={"error": {"message": "Quota exceeded"}},
        )
        provider = GeminiProvider()
        import asyncio
        with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=rate_resp)):
            res = asyncio.run(provider.generate_structured_output("sys", "usr", GeminiInterviewEvaluationSchema))
            assert res.status == "rate_limited"
    finally:
        settings.GEMINI_API_KEY = prev_key


def test_gemini_insights_insufficient_data_grounding_and_privacy_consent(gemini_client: TestClient):
    ai_rate_limiter._hits.clear()
    headers = _register(gemini_client, "ins_test")
    headers_other = _register(gemini_client, "ins_other")

    # Protected route rejects unauthenticated access
    assert gemini_client.get("/api/v1/insights").status_code == 401

    prev_key = settings.GEMINI_API_KEY
    settings.GEMINI_API_KEY = "test-secret-key"

    try:
        # 1. Insufficient data: must NOT call Gemini
        with patch("httpx.AsyncClient.post", new=AsyncMock()) as mock_post:
            empty_ins = gemini_client.get("/api/v1/insights", headers=headers)
            assert empty_ins.status_code == 200
            assert empty_ins.json()["source_mode"] == "insufficient-data"
            mock_post.assert_not_called()

        # 2. Add assessment + private document with sensitive marker text
        gemini_client.post(
            "/api/v1/academics",
            json={
                "title": "DBMS Midterm",
                "subject": "SQL",
                "assessment_type": "Exam",
                "grading_type": "percentage",
                "score": 84,
                "max_score": 100,
                "date_taken": "2026-11-10",
                "topics_weak": ["Query Indexing"],
            },
            headers=headers,
        )
        gemini_client.post(
            "/api/v1/documents",
            files={"file": ("secret_cv.txt", b"PRIVATE_SECRET_CONTENT_DO_NOT_SEND Python SQL", "text/plain")},
            data={"category": "Resume"},
            headers=headers,
        )

        # 3. Privacy opt-out skips external Gemini call cleanly
        gemini_client.put(
            "/api/v1/settings",
            json={"privacy_prefs": {"allow_ai_evidence_analysis": False}},
            headers=headers,
        )
        with patch("httpx.AsyncClient.post", new=AsyncMock()) as mock_post:
            priv_ins = gemini_client.get("/api/v1/insights", headers=headers)
            assert priv_ins.status_code == 200
            assert priv_ins.json()["source_mode"] == "deterministic-engine"
            mock_post.assert_not_called()

        # 4. Re-enable consent -> Gemini returns grounded insights, deterministic readiness preserved, raw doc text NOT sent
        gemini_client.put(
            "/api/v1/settings",
            json={"privacy_prefs": {"allow_ai_evidence_analysis": True}},
            headers=headers,
        )
        mock_insights_json = {
            "recommendations": [
                {
                    "title": "Practice SQL Query Indexing",
                    "type": "Academic Intelligence",
                    "explanation": "DBMS Midterm (84%) flagged Query Indexing as a weak topic.",
                    "supporting_evidence": ["DBMS Midterm (84%)"],
                    "confidence_level": "High",
                    "priority": "High",
                    "expected_outcome": "Improves database performance reasoning.",
                    "suggested_next_action": "Run EXPLAIN ANALYZE on 3 multi-join queries.",
                }
            ]
        }
        ok_resp = httpx.Response(
            200,
            request=httpx.Request("POST", "https://example.com"),
            json={"candidates": [{"content": {"parts": [{"text": json.dumps(mock_insights_json)}]}}]},
        )
        with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=ok_resp)) as mock_post:
            live_ins = gemini_client.post("/api/v1/insights/generate", headers=headers)
            assert live_ins.status_code == 200, live_ins.text
            payload = live_ins.json()
            assert payload["source_mode"] == "ai-gemini"
            assert payload["readiness_score"] == 84.0
            assert payload["insights"][0]["confidence_level"] == "High"
            assert "DBMS Midterm (84%)" in payload["insights"][0]["source_evidence"]
            # Ensure raw private document text was NEVER sent in prompt
            sent_body = json.dumps(mock_post.call_args.kwargs["json"])
            assert "PRIVATE_SECRET_CONTENT_DO_NOT_SEND" not in sent_body

        # Ensure other student cannot see first student's insights/actions
        other_ins = gemini_client.get("/api/v1/insights", headers=headers_other)
        assert other_ins.json()["source_mode"] == "insufficient-data"
    finally:
        settings.GEMINI_API_KEY = prev_key
