from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings

is_sqlite = settings.DATABASE_URL.startswith("sqlite")

connect_args = (
    {"check_same_thread": False}
    if is_sqlite
    else {"connect_timeout": 10}
)

engine_options = {}

if not is_sqlite:
    engine_options.update(
        pool_pre_ping=True,
        pool_size=2,
        max_overflow=0
    )

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    **engine_options
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()