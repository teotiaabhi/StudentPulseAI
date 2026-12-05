import hashlib
import io
from pathlib import Path
import re
from typing import Any, Dict, List, Tuple
from urllib.parse import quote
import uuid

import httpx
from fastapi import UploadFile
from docx import Document as DocxDocument
from pypdf import PdfReader

from app.core.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
ALLOWED_MIME_TYPES = {
    ".pdf": {"application/pdf", "application/x-pdf"},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/octet-stream",
        "application/zip",
    },
    ".txt": {"text/plain", "application/octet-stream"},
}

KNOWN_SKILL_KEYWORDS = [
    ("Python", "Programming"),
    ("Java", "Programming"),
    ("TypeScript", "Programming"),
    ("JavaScript", "Programming"),
    ("Data Structures", "Problem Solving"),
    ("SQL", "Databases"),
    ("PostgreSQL", "Databases"),
    ("Cybersecurity", "Cybersecurity"),
    ("Cloud Computing", "Cloud Computing"),
    ("Docker", "Cloud Computing"),
    ("Kubernetes", "Cloud Computing"),
    ("FastAPI", "Programming"),
    ("React", "Programming"),
    ("Communication", "Communication"),
]


class UploadTooLargeError(ValueError):
    pass


async def read_upload_limited(file: UploadFile, max_bytes: int) -> bytes:
    if max_bytes < 0:
        raise ValueError("Maximum upload size cannot be negative.")
    content = bytearray()
    while True:
        remaining = max_bytes + 1 - len(content)
        chunk = await file.read(min(64 * 1024, remaining))
        if not chunk:
            return bytes(content)
        content.extend(chunk)
        if len(content) > max_bytes:
            raise UploadTooLargeError("File exceeds the maximum allowed upload size.")


def get_private_upload_dir() -> Path:
    base = Path(settings.PRIVATE_UPLOAD_DIR).resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def validate_and_hash_upload(filename: str, content_type: str, raw_bytes: bytes) -> Tuple[str, str, str]:
    safe_name = Path(filename or "upload").name.strip()
    if not safe_name:
        raise ValueError("Filename is required.")
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError("Unsupported file type. Only PDF, DOCX, and TXT files are permitted.")
    if len(raw_bytes) == 0:
        raise ValueError("Uploaded file is empty.")
    if len(raw_bytes) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise ValueError("File exceeds maximum allowed size of 10 MB.")

    mime = (content_type or "").lower().split(";")[0].strip()
    if mime and mime not in ALLOWED_MIME_TYPES[ext]:
        raise ValueError(f"MIME type '{mime}' does not match {ext} extension.")

    # File signature (magic bytes) validation
    if ext == ".pdf" and not raw_bytes.startswith(b"%PDF-"):
        raise ValueError("Invalid PDF file signature.")
    if ext == ".docx" and not raw_bytes.startswith(b"PK\x03\x04"):
        raise ValueError("Invalid DOCX archive signature.")
    if ext == ".txt":
        if b"\x00" in raw_bytes[:1024]:
            raise ValueError("Binary content detected in TXT upload.")
        try:
            raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValueError("TXT file must be valid UTF-8 text.") from exc

    sha256_hash = hashlib.sha256(raw_bytes).hexdigest()
    return safe_name, ext, sha256_hash


def _supabase_storage_configured() -> bool:
    if settings.ENVIRONMENT.lower() in {"production", "prod"}:
        if not (settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY):
            raise RuntimeError("Private Supabase Storage is not configured.")
        if not settings.SUPABASE_URL.startswith("https://"):
            raise RuntimeError("Private Supabase Storage requires HTTPS in production.")
    return bool(settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY)


def _storage_request(method: str, url: str, **kwargs: Any) -> httpx.Response:
    try:
        with httpx.Client(timeout=15.0) as client:
            response = client.request(method, url, **kwargs)
    except httpx.RequestError as exc:
        raise RuntimeError("Private storage is temporarily unavailable.") from exc
    if not response.is_success:
        raise RuntimeError("Private storage operation failed.")
    return response


def _storage_headers(content_type: str = "application/octet-stream") -> Dict[str, str]:
    key = settings.SUPABASE_SERVICE_ROLE_KEY
    return {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": content_type,
    }


def save_private_file(raw_bytes: bytes, ext: str, user_id: int) -> str:
    stored_filename = f"{uuid.uuid4().hex}{ext}"
    if _supabase_storage_configured():
        object_path = f"users/{user_id}/{stored_filename}"
        bucket = quote(settings.SUPABASE_STORAGE_BUCKET, safe="")
        path = quote(object_path, safe="/")
        _storage_request(
            "POST",
            f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{bucket}/{path}",
            headers={**_storage_headers(), "x-upsert": "false"},
            content=raw_bytes,
        )
        return object_path

    upload_dir = get_private_upload_dir()
    scoped_filename = f"{user_id}-{stored_filename}"
    dest = (upload_dir / scoped_filename).resolve()
    if dest.parent != upload_dir:
        raise ValueError("Invalid upload path.")
    dest.write_bytes(raw_bytes)
    return scoped_filename


def read_private_file(stored_filename: str, user_id: int) -> bytes:
    if _supabase_storage_configured():
        expected_prefix = f"users/{user_id}/"
        if not stored_filename.startswith(expected_prefix):
            raise ValueError("Invalid private storage path.")
        bucket = quote(settings.SUPABASE_STORAGE_BUCKET, safe="")
        path = quote(stored_filename, safe="/")
        response = _storage_request(
            "GET",
            f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/authenticated/{bucket}/{path}",
            headers=_storage_headers(),
        )
        return response.content

    upload_dir = get_private_upload_dir()
    safe_name = Path(stored_filename).name
    if safe_name != stored_filename or not safe_name:
        raise ValueError("Invalid private storage path.")
    target = (upload_dir / safe_name).resolve()
    if target.parent != upload_dir or not target.exists():
        raise FileNotFoundError("Stored file unavailable.")
    return target.read_bytes()


def delete_private_file(stored_filename: str, user_id: int) -> None:
    if _supabase_storage_configured():
        expected_prefix = f"users/{user_id}/"
        if not stored_filename.startswith(expected_prefix):
            raise ValueError("Invalid private storage path.")
        bucket = quote(settings.SUPABASE_STORAGE_BUCKET, safe="")
        _storage_request(
            "DELETE",
            f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{bucket}",
            headers=_storage_headers("application/json"),
            json={"prefixes": [stored_filename]},
        )
        return

    upload_dir = get_private_upload_dir()
    safe_name = Path(stored_filename).name
    if safe_name != stored_filename or not safe_name:
        raise ValueError("Invalid private storage path.")
    target = (upload_dir / safe_name).resolve()
    if target.parent == upload_dir and target.exists():
        target.unlink()


def extract_document_content(raw_bytes: bytes, ext: str) -> Dict[str, object]:
    """
    Extract text from PDF, DOCX, or TXT honestly.
    If a PDF contains no extractable text (e.g., scanned image), report status='Needs OCR'.
    """
    text = ""
    page_count = 1
    status = "Completed"
    error_reason = ""

    try:
        if ext == ".pdf":
            reader = PdfReader(io.BytesIO(raw_bytes))
            page_count = max(1, len(reader.pages))
            chunks = [(page.extract_text() or "").strip() for page in reader.pages]
            text = "\n".join(c for c in chunks if c).strip()
            if not text:
                status = "Needs OCR"
                error_reason = "PDF contains no selectable text layer; OCR engine not configured."
        elif ext == ".docx":
            doc = DocxDocument(io.BytesIO(raw_bytes))
            paras = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
            text = "\n".join(paras)
            if not text:
                status = "Needs Review"
        elif ext == ".txt":
            text = raw_bytes.decode("utf-8").strip()
            if not text:
                status = "Needs Review"
    except Exception as exc:
        status = "Failed"
        error_reason = f"Extraction failed: {exc}"

    fields: List[Dict[str, str]] = []
    if text:
        lower = text.lower()
        labeled_fields = (
            (
                "college",
                r"^\s*(?:college|university|institution)\s*[:\-]\s*([^\r\n,;]{2,120})",
            ),
            ("degree", r"^\s*(?:degree|program)\s*[:\-]\s*([^\r\n,;]{2,120})"),
            ("semester", r"^\s*(?:current\s+)?semester\s*[:\-]\s*(\d{1,2})\b"),
            ("target_role", r"^\s*(?:target\s+role|career\s+target)\s*[:\-]\s*([^\r\n,;]{2,120})"),
        )
        for field_type, pattern in labeled_fields:
            match = re.search(pattern, text, flags=re.IGNORECASE | re.MULTILINE)
            if match:
                fields.append(
                    {
                        "field_type": field_type,
                        "field_value": match.group(1).strip(),
                        "confidence_note": "Labeled text extracted from the uploaded document; review before saving.",
                    }
                )
        for kw, category in KNOWN_SKILL_KEYWORDS:
            if re.search(rf"\b{re.escape(kw.lower())}\b", lower):
                fields.append(
                    {
                        "field_type": "skill",
                        "field_value": kw,
                        "confidence_note": f"Keyword match ({category}) — unverified until evidence added",
                    }
                )
        gh = re.search(r"https?://github\.com/[A-Za-z0-9_.-]+", text)
        if gh:
            fields.append({"field_type": "github_url", "field_value": gh.group(0), "confidence_note": "Extracted URL"})
        li = re.search(r"https?://(www\.)?linkedin\.com/in/[A-Za-z0-9_.-]+", text)
        if li:
            fields.append({"field_type": "linkedin_url", "field_value": li.group(0), "confidence_note": "Extracted URL"})
        if fields and status == "Completed":
            status = "Needs Review"

    return {
        "status": status,
        "page_count": page_count,
        "extracted_text": text[:12000],
        "error_reason": error_reason,
        "fields": fields,
    }
