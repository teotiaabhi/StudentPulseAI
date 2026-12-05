import re
import uuid

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, sessionmaker
from starlette.testclient import TestClient

from app.core.database import get_db
from app.main import app, create_notification, get_current_user
from app.models.models import User


def install_test_auth(session_factory: sessionmaker) -> None:
    def resolve_test_user(request: Request, db: Session = Depends(get_db)) -> User:
        authorization = request.headers.get("authorization", "")
        match = re.fullmatch(r"Bearer test-user-(\d+)", authorization)
        if not match:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
        user = db.query(User).filter(User.id == int(match.group(1)), User.is_active.is_(True)).first()
        if user is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Test account unavailable.")
        return user

    app.dependency_overrides[get_current_user] = resolve_test_user


def create_test_user(
    client: TestClient,
    email: str,
    name: str = "Student Test",
    *,
    data_mode: str = "real",
    onboarding_completed: bool = True,
) -> tuple[int, dict[str, str]]:
    session_factory = client.app.state.testing_session_factory
    address = f"{uuid.uuid4().hex[:8]}_{email}".lower()
    db = session_factory()
    try:
        user = User(
            email=address,
            full_name=name,
            hashed_password="test-only-not-a-valid-login",
            data_mode=data_mode,
            onboarding_completed=onboarding_completed,
        )
        db.add(user)
        db.flush()
        create_notification(
            db,
            user.id,
            "system",
            "Test welcome",
            "This notification exists only in isolated tests.",
            "/app",
        )
        db.commit()
        db.refresh(user)
        user_id = user.id
    finally:
        db.close()
    return user_id, {"Authorization": f"Bearer test-user-{user_id}"}
