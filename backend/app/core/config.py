from typing import List
from urllib.parse import parse_qs, urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "StudentPulse AI API"
    ENVIRONMENT: str = "development"
    API_V1_PREFIX: str = "/api/v1"
    DATABASE_URL: str = "sqlite:///./studentpulse.db"

    SUPABASE_URL: str = ""
    SUPABASE_PUBLISHABLE_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "student-documents"
    SUPABASE_AUTH_TIMEOUT_SECONDS: float = Field(default=8.0, gt=0, le=30)

    JWT_SECRET: str = "studentpulse-dev-secret-change-in-prod"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # AI Provider Configuration (Keys remain strictly on backend)
    AI_PRIMARY_PROVIDER: str = "groq"  # groq | gemini | huggingface
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    HUGGINGFACE_API_KEY: str = ""
    HUGGINGFACE_MODEL: str = "mistralai/Mistral-7B-Instruct-v0.3"
    AI_REQUEST_TIMEOUT_SECONDS: float = 20.0
    AI_MAX_RETRIES: int = 2
    AI_RATE_LIMIT_PER_MINUTE: int = 20

    # Private Document Storage
    PRIVATE_UPLOAD_DIR: str = "private_uploads"
    MAX_UPLOAD_SIZE_BYTES: int = 10 * 1024 * 1024  # 10 MB

    # Optional seed toggle for demo environment only
    SEED_DEMO_ON_STARTUP: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    @model_validator(mode="after")
    def validate_production_configuration(self) -> "Settings":
        if self.ENVIRONMENT.lower() not in {"production", "prod"}:
            return self
        if self.JWT_SECRET == "studentpulse-dev-secret-change-in-prod" or len(self.JWT_SECRET) < 32:
            raise ValueError("Production requires a unique JWT_SECRET of at least 32 characters.")
        parsed_database_url = urlsplit(self.DATABASE_URL)
        if parsed_database_url.scheme != "postgresql+psycopg2":
            raise ValueError("Production DATABASE_URL must use the postgresql+psycopg2 driver.")
        if parse_qs(parsed_database_url.query).get("sslmode") != ["require"]:
            raise ValueError("Production DATABASE_URL must require SSL with sslmode=require.")
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()
