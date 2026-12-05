import httpx
import pytest

from app.core.config import settings
from app.services import documents

ORIGINAL_HTTPX_CLIENT = httpx.Client


def test_production_documents_use_private_supabase_storage(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://project.example.test")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
    monkeypatch.setattr(settings, "SUPABASE_STORAGE_BUCKET", "private-documents")
    requests = []

    def handler(request):
        requests.append(request)
        if request.method == "GET":
            return httpx.Response(200, content=b"%PDF-test")
        return httpx.Response(200)

    def client_factory(*args, **kwargs):
        return ORIGINAL_HTTPX_CLIENT(transport=httpx.MockTransport(handler), *args, **kwargs)

    monkeypatch.setattr(documents.httpx, "Client", client_factory)

    stored_path = documents.save_private_file(b"%PDF-test", ".pdf", 42)
    assert stored_path.startswith("users/42/")
    assert documents.read_private_file(stored_path, 42) == b"%PDF-test"
    documents.delete_private_file(stored_path, 42)

    assert [request.method for request in requests] == ["POST", "GET", "DELETE"]
    assert all("/storage/v1/object/" in request.url.path for request in requests)
    assert all(request.headers["authorization"] == "Bearer test-service-role-key" for request in requests)


def test_production_storage_never_falls_back_to_local_disk(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://project.example.test")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")
    with pytest.raises(RuntimeError, match="not configured"):
        documents.save_private_file(b"%PDF-test", ".pdf", 42)


def test_document_profile_fields_are_only_extracted_as_reviewable_claims():
    result = documents.extract_document_content(
        b"University: Example University\nDegree: BSc Computer Science\nSemester: 5\nTarget Role: SOC Analyst",
        ".txt",
    )
    fields = {field["field_type"]: field["field_value"] for field in result["fields"]}
    assert fields["college"] == "Example University"
    assert fields["degree"] == "BSc Computer Science"
    assert fields["semester"] == "5"
    assert fields["target_role"] == "SOC Analyst"
    assert result["status"] == "Needs Review"
