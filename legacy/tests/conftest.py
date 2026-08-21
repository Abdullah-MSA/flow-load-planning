"""تهيئة الاختبارات: قاعدة بيانات مؤقتة وإيقاف حلقة الأتمتة."""

import os
import sys
import tempfile
from pathlib import Path

# يجب ضبط المتغيرات قبل استيراد وحدات التطبيق
os.environ["FLOW_DB"] = str(Path(tempfile.gettempdir()) / "flow_test.db")
os.environ["FLOW_DISABLE_AUTOMATION"] = "1"
os.environ["FLOW_GENERATE_ORDERS"] = "0"

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from datetime import timedelta  # noqa: E402

import pytest  # noqa: E402

from app.constants import OrderStatus, TruckStatus  # noqa: E402
from app.db import DB_PATH, Base, engine, session_scope  # noqa: E402
from app.models import Hub, Order, Truck, today  # noqa: E402


@pytest.fixture()
def db():
    """قاعدة بيانات نظيفة لكل اختبار."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = session_scope()
    try:
        yield session
    finally:
        session.close()


def add_hub(db, code: str, name: str) -> Hub:
    hub = Hub(code=code, name=name)
    db.add(hub)
    db.flush()
    return hub


def add_truck(db, code: str, hub: Hub, capacity: int) -> Truck:
    truck = Truck(code=code, hub_id=hub.id, pallet_capacity=capacity,
                  status=TruckStatus.AVAILABLE)
    db.add(truck)
    db.flush()
    return truck


def add_order(db, code: str, hub: Hub, pallets: int, priority: int = 2,
              days: int = 0, customer: str = "عميل") -> Order:
    order = Order(code=code, customer_name=customer, hub_id=hub.id,
                  pallet_count=pallets, priority=priority,
                  ship_date=today() + timedelta(days=days), status=OrderStatus.READY)
    db.add(order)
    db.flush()
    return order


@pytest.fixture()
def spec_case(db):
    """حالة الاختبار الإلزامية — البند 12.

    Hub جدة · سعة 70 طبلية · الطلبات A=25 B=20 C=15 D=10 E=18
    """
    hub = add_hub(db, "JED", "جدة")
    add_truck(db, "TRK-01", hub, 70)
    for code, pallets in (("A", 25), ("B", 20), ("C", 15), ("D", 10), ("E", 18)):
        add_order(db, f"ORD-{code}", hub, pallets)
    db.commit()
    return db


@pytest.fixture()
def client(spec_case):
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


def pytest_sessionfinish(session, exitstatus):
    engine.dispose()
    for suffix in ("", "-wal", "-shm"):
        path = DB_PATH.with_name(DB_PATH.name + suffix)
        if path.exists():
            try:
                path.unlink()
            except OSError:
                pass
