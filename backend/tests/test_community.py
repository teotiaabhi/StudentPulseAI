import pytest
from fastapi.testclient import TestClient

from app.models.models import SkillEvidence
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, get_db
from app.main import app
from auth_helpers import create_test_user, install_test_auth


@pytest.fixture
def community_client(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("community-db") / "community.db"
    test_engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    session_local = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.state.testing_session_factory = session_local
    install_test_auth(session_local)
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    test_engine.dispose()


def _register(client: TestClient, label: str, *, email: str | None = None, demo: bool = False):
    return create_test_user(
        client,
        email or f"{label}@example.com",
        label.title(),
        data_mode="demo" if demo else "real",
    )


def _settings(client: TestClient, headers, **values):
    response = client.patch("/api/v1/community/settings", json=values, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["settings"]


def test_community_visibility_and_ranking_are_opt_in(community_client: TestClient):
    client = community_client
    _alice_id, alice = _register(client, "Alice Private")
    bob_id, bob = _register(client, "Bob Public")

    initial = client.get("/api/v1/community/settings", headers=bob)
    assert initial.status_code == 200
    assert not any(initial.json()["settings"].values())
    assert client.get("/api/v1/community/discover", headers=alice).json()["total"] == 0

    _settings(
        client,
        bob,
        allow_discovery=True,
        show_public_profile=True,
        share_education=True,
        share_career_goal=True,
    )
    update = client.post(
        "/api/v1/academics",
        json={
            "title": "Networking exam",
            "subject": "Networking",
            "assessment_type": "Exam",
            "grading_type": "percentage",
            "score": 82,
            "max_score": 100,
            "date_taken": "2026-11-20",
            "linked_skills": [],
        },
        headers=bob,
    )
    assert update.status_code == 201, update.text
    skill_response = client.post(
        "/api/v1/skills",
        json={"name": "Networking", "category": "Cybersecurity", "self_reported_level": 70},
        headers=bob,
    )
    skill_id = skill_response.json()["id"]
    forged_evidence = client.post(
        f"/api/v1/skills/{skill_id}/evidence",
        json={
            "source_type": "assessment",
            "title": "Forged evidence",
            "score_contribution": 100,
            "verified": True,
            "recorded_at": "2026-11-20",
        },
        headers=bob,
    )
    assert forged_evidence.status_code == 422
    self_reported_evidence = client.post(
        f"/api/v1/skills/{skill_id}/evidence",
        json={
            "source_type": "assessment",
            "title": "Self-reported evidence",
            "score_contribution": 100,
            "recorded_at": "2026-11-20",
        },
        headers=bob,
    )
    assert self_reported_evidence.status_code == 201

    session_factory = client.app.state.testing_session_factory
    db = session_factory()
    try:
        db.add(
            SkillEvidence(
                skill_id=skill_id,
                source_type="assessment",
                title="Legacy unverified provenance",
                score_contribution=100,
                verified=True,
                verification_provenance="legacy_review",
                review_required=True,
                recorded_at="2026-11-20",
            )
        )
        db.commit()
    finally:
        db.close()

    discover = client.get("/api/v1/community/discover", headers=alice)
    assert discover.status_code == 200
    profiles = discover.json()["profiles"]
    assert [profile["id"] for profile in profiles] == [bob_id]
    profile = profiles[0]
    assert profile["display_name"] == "Bob Public"
    assert profile["is_public_profile"] is True
    assert "email" not in profile
    assert "full_name" not in profile

    _settings(client, bob, appear_on_leaderboard=True)
    leaderboard = client.get("/api/v1/community/leaderboard", headers=alice)
    assert leaderboard.status_code == 200
    result = leaderboard.json()
    assert result["total"] == 1
    assert result["entries"][0]["id"] == bob_id
    assert result["entries"][0]["points"] == 2
    assert result["entries"][0]["rank"] == 1
    assert result["last_updated"]
    assert "assessments" in result["ranking_methodology"]


def test_connection_request_accept_cancel_and_block_isolation(community_client: TestClient):
    client = community_client
    alice_id, alice = _register(client, "Alice Network")
    bob_id, bob = _register(client, "Bob Network")
    charlie_id, charlie = _register(client, "Charlie Network")
    _settings(client, alice, allow_discovery=True, show_public_profile=True)
    _settings(client, bob, allow_discovery=True, show_public_profile=True)
    _settings(client, charlie, allow_discovery=True)

    cancelled = client.post("/api/v1/community/requests", json={"recipient_user_id": bob_id}, headers=charlie)
    assert cancelled.status_code == 201
    assert client.delete(f"/api/v1/community/requests/{cancelled.json()['id']}", headers=charlie).status_code == 204
    assert client.get("/api/v1/community/requests", headers=charlie).json()["sent"] == []

    request = client.post("/api/v1/community/requests", json={"recipient_user_id": bob_id}, headers=alice)
    assert request.status_code == 201, request.text
    request_id = request.json()["id"]
    assert client.post("/api/v1/community/requests", json={"recipient_user_id": bob_id}, headers=alice).status_code == 409
    assert client.patch(f"/api/v1/community/requests/{request_id}", json={"status": "accepted"}, headers=charlie).status_code == 404

    incoming = client.get("/api/v1/community/requests", headers=bob).json()
    assert incoming["received"][0]["id"] == request_id
    accepted = client.patch(f"/api/v1/community/requests/{request_id}", json={"status": "accepted"}, headers=bob)
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    assert [person["id"] for person in client.get("/api/v1/community/network", headers=alice).json()["connections"]] == [bob_id]
    assert [person["id"] for person in client.get("/api/v1/community/network", headers=bob).json()["connections"]] == [alice_id]

    removed = client.delete(f"/api/v1/community/network/{bob_id}", headers=alice)
    assert removed.status_code == 204
    assert client.get("/api/v1/community/network", headers=alice).json()["connections"] == []

    pending = client.post("/api/v1/community/requests", json={"recipient_user_id": bob_id}, headers=alice)
    assert pending.status_code == 201
    block = client.post(f"/api/v1/community/blocks/{bob_id}", headers=alice)
    assert block.status_code == 201
    assert client.get("/api/v1/community/discover", headers=bob).json()["total"] == 1
    assert client.get("/api/v1/community/discover", headers=alice).json()["total"] == 1
    assert client.get("/api/v1/community/blocks", headers=alice).json()["blocked"][0]["id"] == bob_id
    assert client.get("/api/v1/community/requests", headers=bob).json()["received"] == []
    assert client.delete(f"/api/v1/community/blocks/{bob_id}", headers=alice).status_code == 204


def test_privacy_revocation_demo_guards_and_report_rate_limit(community_client: TestClient):
    client = community_client
    alice_id, alice = _register(client, "Alice Report")
    bob_id, bob = _register(client, "Bob Report")
    _settings(client, bob, allow_discovery=True, appear_on_leaderboard=True)

    for attempt in range(5):
        response = client.post(
            "/api/v1/community/reports",
            json={"reported_user_id": bob_id, "category": "other", "description": f"Report {attempt}"},
            headers=alice,
        )
        assert response.status_code == 201, response.text
    limited = client.post(
        "/api/v1/community/reports",
        json={"reported_user_id": bob_id, "category": "spam", "description": "Exceeds rolling limit"},
        headers=alice,
    )
    assert limited.status_code == 429

    _settings(client, bob, allow_discovery=False, appear_on_leaderboard=False)
    assert client.get("/api/v1/community/discover", headers=alice).json()["total"] == 0
    assert client.get("/api/v1/community/leaderboard", headers=alice).json()["total"] == 0

    _demo_id, demo = _register(client, "Demo User", demo=True)
    me = client.get("/api/v1/auth/me", headers=demo)
    assert me.status_code == 200
    assert me.json()["user"]["is_demo"] is True
    denied = client.get("/api/v1/community/settings", headers=demo)
    assert denied.status_code == 403
