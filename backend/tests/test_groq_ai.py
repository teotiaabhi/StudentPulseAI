import asyncio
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
from app.integrations.ai.providers import (
    AIService,
    GroqProvider,
    InterviewEvaluationSchema,
    ai_rate_limiter,
    ai_service,
)
from app.main import app
from auth_helpers import create_test_user, install_test_auth


@pytest.fixture(scope="module")
def groq_client(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("groq_db") / "test.db"
    test_engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    testing_session_local = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = testing_session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.state.testing_session_factory = testing_session_local
    install_test_auth(testing_session_local)
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    test_engine.dispose()


@pytest.fixture(autouse=True)
def groq_settings(monkeypatch):
    monkeypatch.setattr(settings, "AI_PRIMARY_PROVIDER", "groq")
    monkeypatch.setattr(settings, "GROQ_API_KEY", "")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", settings.GEMINI_API_KEY)
    monkeypatch.setattr(settings, "HUGGINGFACE_API_KEY", settings.HUGGINGFACE_API_KEY)
    monkeypatch.setattr(settings, "AI_MAX_RETRIES", 0)
    monkeypatch.setattr(ai_service, "_live_generation_provider", None)
    monkeypatch.setattr(ai_service, "_last_generation_status", None)
    monkeypatch.setattr(ai_service, "_last_generation_provider", None)
    ai_rate_limiter._hits.clear()


def _register(client: TestClient, email_prefix: str):
    _, headers = create_test_user(client, f"{email_prefix}_{uuid.uuid4().hex[:6]}@university.edu", "Groq Tester")
    return headers


def _groq_response(content: str, status_code: int = 200, headers=None, raw_content=None):
    request = httpx.Request("POST", GroqProvider.base_url)
    if raw_content is not None:
        return httpx.Response(status_code, request=request, headers=headers, content=raw_content)
    body = {
        "choices": [{"message": {"content": content}}],
        "usage": {"prompt_tokens": 23, "completion_tokens": 17},
    }
    return httpx.Response(status_code, request=request, headers=headers, json=body)


def _interview_json():
    return {
        "overall_evaluation": "Explained the design and trade-offs clearly.",
        "evaluation_dimensions": {
            "technical_correctness": 91,
            "conceptual_understanding": 88,
            "clarity_of_explanation": 86,
            "problem_solving_approach": 89,
            "communication_quality": 90,
        },
        "strengths": ["Explained atomic updates", "Compared algorithm trade-offs"],
        "weaknesses": ["Discuss how the system behaves during Redis failure"],
        "missing_concepts": ["Failure handling"],
        "improved_sample_answer": "Use atomic token-bucket updates and explain the failure policy.",
        "learning_recommendations": ["Review distributed rate-limiter failure modes"],
    }


def test_groq_structured_completion_uses_openai_compatible_request():
    settings.GROQ_API_KEY = "test-groq-secret"
    response = _groq_response(json.dumps(_interview_json()))
    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=response)) as post:
        result = asyncio.run(
            GroqProvider().generate_structured_output("Evaluate an answer.", "A generic test answer.", InterviewEvaluationSchema)
        )

    assert result.status == "ok"
    assert result.provider == "groq"
    assert result.model == "openai/gpt-oss-120b"
    assert result.data["evaluation_dimensions"]["technical_correctness"] == 91
    assert result.prompt_tokens == 23
    assert result.http_status == 200
    assert post.call_args.args[0] == "https://api.groq.com/openai/v1/chat/completions"
    assert post.call_args.kwargs["headers"]["Authorization"] == "Bearer test-groq-secret"
    body = post.call_args.kwargs["json"]
    assert body["model"] == "openai/gpt-oss-120b"
    assert [message["role"] for message in body["messages"]] == ["system", "user"]
    assert body["temperature"] == 0.2
    assert set(body) == {"model", "messages", "temperature"}


@pytest.mark.parametrize(
    ("status_code", "expected_status"),
    [(401, "authentication_error"), (403, "permission_error"), (429, "rate_limited"), (503, "unavailable")],
)
def test_groq_http_failures_are_distinguished(status_code, expected_status):
    settings.GROQ_API_KEY = "test-groq-secret"
    response = _groq_response("", status_code, headers={"retry-after": "0"})
    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=response)):
        result = asyncio.run(GroqProvider().generate_text("system", "non-personal request"))
    assert result.status == expected_status
    assert result.http_status == status_code


def test_groq_retries_temporary_failures_and_respects_retry_after():
    settings.GROQ_API_KEY = "test-groq-secret"
    settings.AI_MAX_RETRIES = 1
    responses = [
        _groq_response("", 429, headers={"retry-after": "0"}),
        _groq_response("ready"),
    ]
    with patch("httpx.AsyncClient.post", new=AsyncMock(side_effect=responses)) as post:
        with patch("app.integrations.ai.providers.asyncio.sleep", new=AsyncMock()) as sleep:
            result = asyncio.run(GroqProvider().generate_text("system", "non-personal request"))
    assert result.status == "ok"
    assert post.await_count == 2
    sleep.assert_awaited_once_with(0.0)


def test_groq_timeout_and_malformed_json_are_reported():
    settings.GROQ_API_KEY = "test-groq-secret"
    with patch("httpx.AsyncClient.post", new=AsyncMock(side_effect=httpx.ReadTimeout("timeout"))):
        timeout_result = asyncio.run(GroqProvider().generate_text("system", "non-personal request"))
    assert timeout_result.status == "timeout"

    malformed = _groq_response("", raw_content=b"{not-json")
    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=malformed)):
        invalid_result = asyncio.run(
            GroqProvider().generate_structured_output("system", "non-personal request", InterviewEvaluationSchema)
        )
    assert invalid_result.status == "invalid_response"
    assert "test-groq-secret" not in (invalid_result.error_message or "")

    invalid_content = _groq_response("not JSON")
    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=invalid_content)):
        invalid_content_result = asyncio.run(
            GroqProvider().generate_structured_output("system", "non-personal request", InterviewEvaluationSchema)
        )
    assert invalid_content_result.status == "invalid_response"


def test_missing_groq_key_is_unconfigured_without_using_other_providers():
    settings.GEMINI_API_KEY = "gemini-key-is-not-selected"
    with patch("httpx.AsyncClient.post", new=AsyncMock()) as post:
        result = asyncio.run(GroqProvider().generate_text("system", "non-personal request"))
        active = ai_service.get_active_provider()
    assert result.status == "unconfigured"
    assert active is None
    post.assert_not_called()


def test_interview_uses_deterministic_fallback_when_groq_is_unavailable(groq_client: TestClient):
    settings.GROQ_API_KEY = ""
    settings.GEMINI_API_KEY = "gemini-key-is-not-selected"
    headers = _register(groq_client, "groq_unavailable")
    groq_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": True}},
        headers=headers,
    )
    with patch("httpx.AsyncClient.post", new=AsyncMock()) as post:
        response = groq_client.post(
            "/api/v1/interviews/submit",
            json={
                "target_role": "Software Engineer",
                "difficulty": "Intermediate",
                "category": "Technical",
                "question": "Explain a token bucket rate limiter.",
                "answer": "A token bucket refills over time and allows a bounded number of requests.",
            },
            headers=headers,
        )
    assert response.status_code == 201
    assert response.json()["evaluation_mode"] == "deterministic-rubric"
    assert response.json()["ai_provider"] == "none"
    post.assert_not_called()


def test_interview_requires_explicit_ai_consent(groq_client: TestClient):
    settings.GROQ_API_KEY = "test-groq-secret"
    headers = _register(groq_client, "groq_no_consent")
    with patch("httpx.AsyncClient.post", new=AsyncMock()) as post:
        response = groq_client.post(
            "/api/v1/interviews/submit",
            json={
                "target_role": "Software Engineer",
                "difficulty": "Intermediate",
                "category": "Technical",
                "question": "Explain a token bucket rate limiter.",
                "answer": "It refills tokens over time and permits bounded bursts.",
            },
            headers=headers,
        )
    assert response.status_code == 201
    assert response.json()["evaluation_mode"] == "deterministic-rubric"
    assert response.json()["ai_provider"] == "none"
    post.assert_not_called()


def test_health_reports_provider_unavailable_without_exposing_credentials(groq_client: TestClient):
    settings.GROQ_API_KEY = ""
    settings.GEMINI_API_KEY = "gemini-key-is-not-selected"
    response = groq_client.get("/api/v1/health")
    assert response.status_code == 200
    status = response.json()["ai"]
    assert status["active_provider"] == "groq"
    assert status["active_model"] == "openai/gpt-oss-120b"
    assert status["configured"] is False
    assert status["live_generation_succeeded"] is False
    assert status["operating_mode"] == "provider-unavailable"
    assert "gemini-key-is-not-selected" not in response.text


def test_interview_feedback_persists_without_creating_verified_skill_evidence(groq_client: TestClient):
    settings.GROQ_API_KEY = "test-groq-secret"
    headers = _register(groq_client, "groq_interview")
    groq_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": True}},
        headers=headers,
    )
    skill = groq_client.post(
        "/api/v1/skills",
        json={"name": "Communication", "category": "Communication", "self_reported_level": 50},
        headers=headers,
    ).json()
    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=_groq_response(json.dumps(_interview_json())))):
        response = groq_client.post(
            "/api/v1/interviews/submit",
            json={
                "target_role": "Software Engineer",
                "difficulty": "Intermediate",
                "category": "Technical",
                "question": "Explain a token bucket rate limiter.",
                "answer": "I would use an atomic token bucket and compare it with a sliding window.",
            },
            headers=headers,
        )

    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload["evaluation_mode"] == "ai-groq"
    assert payload["ai_provider"] == "groq"
    assert payload["ai_model"] == "openai/gpt-oss-120b"
    history = groq_client.get("/api/v1/interviews", headers=headers).json()["sessions"]
    assert len(history) == 1
    assert history[0]["feedback_payload"]["missing_concepts"] == ["Failure handling"]
    skill_data = groq_client.get(f"/api/v1/skills/{skill['id']}", headers=headers).json()
    assert skill_data["verified_level"] is None
    health = groq_client.get("/api/v1/health").json()["ai"]
    assert health["live_generation_succeeded"] is True
    assert health["operating_mode"] == "live-groq"


def test_insights_consent_and_document_privacy(groq_client: TestClient, tmp_path, monkeypatch):
    settings.GROQ_API_KEY = "test-groq-secret"
    monkeypatch.setattr(settings, "PRIVATE_UPLOAD_DIR", str(tmp_path / "private_docs"))
    headers = _register(groq_client, "groq_insights")
    assessment = groq_client.post(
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
    assert assessment.status_code == 201
    upload = groq_client.post(
        "/api/v1/documents",
        files={"file": ("secret_cv.txt", b"PRIVATE_SECRET_CONTENT_DO_NOT_SEND", "text/plain")},
        data={"category": "Resume"},
        headers=headers,
    )
    assert upload.status_code == 201

    auth_me = groq_client.get("/api/v1/auth/me", headers=headers)
    assert auth_me.status_code == 200
    assert auth_me.json()["user"]["privacy_prefs"]["allow_ai_evidence_analysis"] is False
    with patch("httpx.AsyncClient.post", new=AsyncMock()) as post:
        default_private_result = groq_client.post("/api/v1/insights/generate", headers=headers)
    assert default_private_result.status_code == 200
    assert default_private_result.json()["source_mode"] == "deterministic-engine"
    post.assert_not_called()

    groq_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": False}},
        headers=headers,
    )
    with patch("httpx.AsyncClient.post", new=AsyncMock()) as post:
        private_result = groq_client.get("/api/v1/insights", headers=headers)
    assert private_result.status_code == 200
    assert private_result.json()["source_mode"] == "deterministic-engine"
    post.assert_not_called()

    groq_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": True}},
        headers=headers,
    )
    insight_response = {
        "recommendations": [
            {
                "title": "Practice SQL query indexing",
                "type": "Academic Intelligence",
                "explanation": "The assessment record identifies Query Indexing as a weak topic.",
                "supporting_evidence": ["DBMS Midterm (84%)", "Unverified invented award"],
                "confidence_level": "High",
                "priority": "High",
                "expected_outcome": "Build stronger query planning skills.",
                "suggested_next_action": "Practice indexing with sample queries.",
            },
            {
                "title": "Create a project portfolio",
                "type": "Career Readiness",
                "explanation": "A project portfolio can help demonstrate practical experience.",
                "supporting_evidence": ["DBMS Midterm (84%)"],
                "confidence_level": "Medium",
                "priority": "Medium",
                "expected_outcome": "Present practical work to employers.",
                "suggested_next_action": "Build a portfolio project.",
            },
            {
                "title": "Raise examination scores",
                "type": "Academic Intelligence",
                "explanation": "The assessment score is 84%, so a target of 90% is recommended.",
                "supporting_evidence": ["DBMS Midterm (84%)"],
                "confidence_level": "Medium",
                "priority": "Medium",
                "expected_outcome": "Reach a 90% score.",
                "suggested_next_action": "Practice additional queries.",
            },
        ]
    }
    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=_groq_response(json.dumps(insight_response)))) as post:
        live_result = groq_client.post("/api/v1/insights/generate", headers=headers)

    assert live_result.status_code == 200, live_result.text
    result = live_result.json()
    assert result["source_mode"] == "ai-groq"
    assert result["readiness_score"] == 84.0
    assert len(result["insights"]) == 1
    assert result["insights"][0]["supporting_evidence"] == ["DBMS Midterm (84%)"]
    sent_request = json.dumps(post.call_args.kwargs["json"])
    assert "PRIVATE_SECRET_CONTENT_DO_NOT_SEND" not in sent_request
    assert "secret_cv.txt" not in sent_request
    assert "Unverified invented award" not in result["insights"][0]["source_evidence"]

    groq_client.put(
        "/api/v1/settings",
        json={"privacy_prefs": {"allow_ai_evidence_analysis": False}},
        headers=headers,
    )
    with patch("httpx.AsyncClient.post", new=AsyncMock()) as post:
        withdrawn_result = groq_client.post("/api/v1/insights/generate", headers=headers)
    assert withdrawn_result.status_code == 200
    assert withdrawn_result.json()["source_mode"] == "deterministic-engine"
    post.assert_not_called()
