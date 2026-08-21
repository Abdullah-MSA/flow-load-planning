"""إعداد قاعدة البيانات (SQLite + SQLAlchemy)."""

import os
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
# FLOW_DB يسمح بتوجيه الاختبارات إلى قاعدة بيانات منفصلة
DB_PATH = Path(os.environ.get("FLOW_DB", BASE_DIR / "flow.db"))
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False, "timeout": 30},
    future=True,
)


@event.listens_for(engine, "connect")
def _sqlite_pragmas(dbapi_connection, _record):
    """WAL يسمح لحلقة الأتمتة والواجهات بالقراءة والكتابة دون تعارض."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """تبعية FastAPI: جلسة لكل طلب."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def session_scope() -> Session:
    """جلسة مستقلة تُستخدم داخل حلقة الأتمتة وسكربت البذور."""
    return SessionLocal()


def init_db() -> None:
    """إنشاء الجداول إن لم تكن موجودة."""
    from app import models  # noqa: F401  (تسجيل النماذج قبل الإنشاء)

    Base.metadata.create_all(bind=engine)
