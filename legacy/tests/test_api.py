"""اختبارات الواجهات الأربع ومسار الاستخدام (البند 9)."""

import pytest

from app.constants import PlanStatus
from app.engine.planner import build_plans


@pytest.fixture()
def plan(spec_case):
    return build_plans(spec_case)[0]


# ------------------------------------------------------------------ الصفحات
def test_only_four_screens_render(client, spec_case, plan):
    pages = ["/", f"/plans/{plan.code}", f"/plans/{plan.code}/twin", "/remaining"]
    for url in pages:
        response = client.get(url)
        assert response.status_code == 200, url
        assert 'dir="rtl"' in response.text, url


def test_removed_screens_are_gone(client, spec_case, plan):
    """البند 10: لا عامل تحميل ولا باركود ولا استثناءات تقنية."""
    for url in ["/execution", "/execution/1", "/exceptions", "/api/exceptions"]:
        assert client.get(url).status_code == 404, url


# --------------------------------------------------------------- لوحة التحكم
def test_dashboard_shows_only_the_required_counters(client, spec_case, plan):
    data = client.get("/api/dashboard").json()
    assert set(data["counters"]) == {
        "ready_orders", "ready_pallets", "available_trucks", "plans_count", "left_out_orders",
    }
    assert data["counters"]["ready_orders"] == 1       # الطلب E فقط
    assert data["counters"]["ready_pallets"] == 18
    assert data["counters"]["available_trucks"] == 1
    assert data["counters"]["plans_count"] == 1
    assert data["counters"]["left_out_orders"] == 1
    assert data["plan"]["code"] == plan.code
    assert data["plan"]["status"] == PlanStatus.READY


# --------------------------------------------------- خطة توزيع الشاحنات
def test_plan_card_reports_pallets_not_boxes(client, spec_case, plan):
    data = client.get(f"/api/plans/{plan.code}").json()
    assert data["plan"]["utilization"] == 100.0
    assert data["plan"]["split_orders"] == 0

    load = data["loads"][0]
    assert load["capacity"] == 70
    assert load["loaded"] == 70
    assert load["remaining"] == 0
    assert load["orders_count"] == 4
    assert load["split_orders"] == 0
    assert sum(order["pallets"] for order in load["orders"]) == 70
    assert sorted(order["code"] for order in load["orders"]) == [
        "ORD-A", "ORD-B", "ORD-C", "ORD-D"
    ]


def test_each_order_shows_its_pallet_count(client, spec_case, plan):
    load = client.get(f"/api/plans/{plan.code}").json()["loads"][0]
    counts = {order["code"]: order["pallets"] for order in load["orders"]}
    assert counts == {"ORD-A": 25, "ORD-B": 20, "ORD-C": 15, "ORD-D": 10}


# ------------------------------------------------------ المحاكاة الرقمية
def test_twin_is_a_grid_of_pallet_cells(client, spec_case, plan):
    truck = client.get(f"/api/plans/{plan.code}/twin").json()["trucks"][0]
    cells = truck["cells"]

    assert len(cells) == truck["capacity"] == 70, "خانة واحدة لكل طبلية"
    assert sum(1 for cell in cells if not cell["empty"]) == 70
    assert sum(1 for cell in cells if cell["empty"]) == 0


def test_same_order_shares_one_colour(client, spec_case, plan):
    cells = client.get(f"/api/plans/{plan.code}/twin").json()["trucks"][0]["cells"]
    colours: dict[str, set[str]] = {}
    for cell in cells:
        if not cell["empty"]:
            colours.setdefault(cell["order_code"], set()).add(cell["color"])

    for code, used in colours.items():
        assert len(used) == 1, f"الطلب {code} ظهر بأكثر من لون"
    assert len(set().union(*colours.values())) == len(colours), "لكل طلب لون مختلف"

    counts = {code: sum(1 for c in cells if c.get("order_code") == code) for code in colours}
    assert counts == {"ORD-A": 25, "ORD-B": 20, "ORD-C": 15, "ORD-D": 10}


def test_empty_cells_show_the_free_space(client, spec_case):
    """شاحنة غير ممتلئة ← خانات فارغة بعدد المساحة المتبقية."""
    from sqlalchemy import select

    from app.models import Order, Truck
    from tests.conftest import add_order

    truck_row = spec_case.scalar(select(Truck))
    truck_row.pallet_capacity = 50
    hub = spec_case.scalar(select(Order)).hub
    add_order(spec_case, "ORD-G", hub, 12)
    spec_case.commit()

    plan = build_plans(spec_case)[0]
    truck = client.get(f"/api/plans/{plan.code}/twin").json()["trucks"][0]
    cells = truck["cells"]

    assert len(cells) == 50
    assert sum(1 for cell in cells if cell["empty"]) == truck["remaining"]
    assert sum(1 for cell in cells if not cell["empty"]) == truck["loaded"]


# ----------------------------------------------------- الطلبات المتبقية
def test_remaining_lists_whole_orders_with_reason_and_suggestion(client, spec_case, plan):
    data = client.get("/api/remaining").json()
    assert len(data["orders"]) == 1
    order = data["orders"][0]

    assert order["code"] == "ORD-E"
    assert order["pallets"] == 18, "الطلب يبقى كاملًا"
    assert order["hub"] == "جدة"
    assert order["reason"] == "لا توجد تركيبة تتسع له في هذه الخطة"
    assert order["suggestion"] == "إبقاء الطلب كاملًا للشاحنة التالية."
    assert data["total_pallets"] == 18
