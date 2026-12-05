import httpx
import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.services import supabase_auth

ORIGINAL_HTTPX_CLIENT = httpx.Client


IDENTITY = {
    "id": "ef8a1f0a-502c-4c80-a831-8ece0da5a2ea",
    "email": "student@example.test",
    "email_confirmed_at": "2026-01-01T00:00:00Z",
    "user_metadata": {"full_name": "Test Student"},
}


@pytest.fixture(autouse=True)
def supabase_auth_settings(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://project.example.test")
    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", "test-publishable-key")


def patch_auth_transport(monkeypatch, handler):
    def client_factory(*args, **kwargs):
        return ORIGINAL_HTTPX_CLIENT(transport=httpx.MockTransport(handler), *args, **kwargs)

    monkeypatch.setattr(supabase_auth.httpx, "Client", client_factory)


def test_verified_supabase_identity_is_returned_without_exposing_token(monkeypatch):
    def handler(request):
        assert request.url.path == "/auth/v1/user"
        assert request.headers["authorization"] == "Bearer test-access-token"
        return httpx.Response(200, json=IDENTITY)

    patch_auth_transport(monkeypatch, handler)
    assert supabase_auth.verify_supabase_access_token("test-access-token") == IDENTITY


@pytest.mark.parametrize("status_code", [401, 403])
def test_supabase_authentication_denial_is_not_accepted(monkeypatch, status_code):
    patch_auth_transport(monkeypatch, lambda request: httpx.Response(status_code, request=request))
    with pytest.raises(HTTPException) as exc:
        supabase_auth.verify_supabase_access_token("invalid-token")
    assert exc.value.status_code == 401


def test_supabase_unavailability_and_invalid_json_are_distinguished(monkeypatch):
    patch_auth_transport(monkeypatch, lambda request: httpx.Response(503, request=request))
    with pytest.raises(HTTPException) as unavailable:
        supabase_auth.verify_supabase_access_token("test-access-token")
    assert unavailable.value.status_code == 503

    patch_auth_transport(monkeypatch, lambda request: httpx.Response(200, content=b"not-json"))
    with pytest.raises(HTTPException) as malformed:
        supabase_auth.verify_supabase_access_token("test-access-token")
    assert malformed.value.status_code == 503


def test_supabase_timeout_is_reported_as_unavailable(monkeypatch):
    def timeout(request):
        raise httpx.ReadTimeout("timeout", request=request)

    patch_auth_transport(monkeypatch, timeout)
    with pytest.raises(HTTPException) as exc:
        supabase_auth.verify_supabase_access_token("test-access-token")
    assert exc.value.status_code == 503


def test_unverified_supabase_email_is_rejected(monkeypatch):
    identity = {**IDENTITY, "email_confirmed_at": None, "confirmed_at": None}
    patch_auth_transport(monkeypatch, lambda request: httpx.Response(200, json=identity))
    with pytest.raises(HTTPException) as exc:
        supabase_auth.verify_supabase_access_token("test-access-token")
    assert exc.value.status_code == 401
