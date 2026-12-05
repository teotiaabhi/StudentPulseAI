import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_development_can_use_sqlite():
    settings = Settings(
        _env_file=None,
        ENVIRONMENT="development",
        DATABASE_URL="sqlite:///./studentpulse.db",
    )
    assert settings.DATABASE_URL.startswith("sqlite:")


def test_production_requires_postgresql_ssl_and_a_unique_secret():
    Settings(
        _env_file=None,
        ENVIRONMENT="production",
        DATABASE_URL="postgresql+psycopg2://postgres:encoded%40password@db.example:5432/postgres?sslmode=require",
        JWT_SECRET="a" * 40,
    )

    with pytest.raises(ValidationError, match="postgresql\\+psycopg2"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DATABASE_URL="sqlite:///./studentpulse.db",
            JWT_SECRET="a" * 40,
        )

    with pytest.raises(ValidationError, match="sslmode=require"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DATABASE_URL="postgresql+psycopg2://postgres:encoded%40password@db.example:5432/postgres",
            JWT_SECRET="a" * 40,
        )

    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DATABASE_URL="postgresql+psycopg2://postgres:encoded%40password@db.example:5432/postgres?sslmode=require",
            JWT_SECRET="studentpulse-dev-secret-change-in-prod",
        )


def test_production_validation_errors_do_not_echo_database_url():
    marker = "example-not-a-secret"
    with pytest.raises(ValidationError) as error:
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DATABASE_URL=f"sqlite:///{marker}",
            JWT_SECRET="a" * 40,
        )
    assert marker not in str(error.value)
