from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings
from sqlalchemy.engine import make_url

try:
    parsed_url = make_url(settings.DATABASE_URL)
    print("DATABASE URL CHECK:", {
        "driver": parsed_url.drivername,
        "host": parsed_url.host,
        "port": parsed_url.port,
        "database": parsed_url.database,
        "has_username": bool(parsed_url.username),
        "has_password": bool(parsed_url.password),
    })
except Exception as exc:
    print("DATABASE URL PARSE FAILED:", type(exc).__name__)
    raise
is_sqlite = settings.DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine_options = {}

if not is_sqlite:
    engine_options.update(pool_pre_ping=True, pool_size=2, max_overflow=0)

engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, **engine_options)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
