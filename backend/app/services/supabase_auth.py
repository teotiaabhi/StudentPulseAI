from typing import Any, Dict
from uuid import UUID

import httpx
from fastapi import HTTPException, status

from app.core.config import settings


def verify_supabase_access_token(access_token: str) -> Dict[str, Any]:
    if not settings.SUPABASE_URL or not settings.SUPABASE_PUBLISHABLE_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase authentication is not configured.",
        )
    if settings.ENVIRONMENT.lower() in {"production", "prod"} and not settings.SUPABASE_URL.startswith("https://"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase authentication requires HTTPS in production.",
        )

    url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user"
    headers = {
        "apikey": settings.SUPABASE_PUBLISHABLE_KEY,
        "Authorization": f"Bearer {access_token}",
    }
    try:
        with httpx.Client(timeout=settings.SUPABASE_AUTH_TIMEOUT_SECONDS) as client:
            response = client.get(url, headers=headers)
    except httpx.TimeoutException:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase authentication timed out.",
        )
    except httpx.RequestError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase authentication is temporarily unavailable.",
        )

    if response.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Supabase access token.",
        )
    if response.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase authentication could not be verified.",
        )

    try:
        identity = response.json()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase returned an invalid authentication response.",
        )

    if not isinstance(identity, dict):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Supabase identity.")

    auth_id = identity.get("id")
    email = identity.get("email")
    try:
        UUID(str(auth_id))
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Supabase identity.")

    if not isinstance(email, str) or not email.strip():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="A verified email is required.")

    identities = identity.get("identities") or []
    provider_email_verified = any(
        isinstance(item, dict)
        and isinstance(item.get("identity_data"), dict)
        and item["identity_data"].get("email_verified") is True
        for item in identities
    )
    if not (identity.get("email_confirmed_at") or identity.get("confirmed_at") or provider_email_verified):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="A verified email is required.")

    return identity
