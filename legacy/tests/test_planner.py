"""اختبارات بناء الخطة وحفظها."""

from sqlalchemy import select

from app.constants import LeftOutReason, OrderStatus, PlanStatus
from app.engine.planner import build_plans, left_out_orders
from app.models import Order, Plan
from tests.conftest import add_hub, add_order, add_truck


def test_mandatory_case_is_persisted_correctly(spec_case):
    """البند 12 عبر المسار الكامل: 70 طبلية · 100% · 0 مقسّم · E متبقٍ."""
    plans = build_plans(spec_case)
    assert len(plans) == 1
    plan = plans[0]

    assert plan.status == PlanStatus.READY
    assert plan.trucks_used == 1
    assert plan.orders_count == 4
    assert plan.loaded_pallets == 70
    assert plan.capacity_pallets == 70
    assert plan.utilization == 100.0
    assert plan.split_orders == 0
    assert plan.left_out_count == 1

    load = plan.loads[0]
    assert load.remaining_pallets == 0
    assert sorted(item.order.code for item in load.items) == ["ORD-A", "ORD-B", "ORD-C", "ORD-D"]
    assert sum(item.pallet_count for item in load.items) == 70

    remaining = left_out_orders(spec_case)
    assert [order.code for order in remaining] == ["ORD-E"]
    assert remaining[0].pallet_count == 18, "الطلب يبقى كاملًا ولا يُقسَّم"
    assert remaining[0].left_out_reason == LeftOutReason.NO_FIT


def test_planned_orders_change_status(spec_case):
    build_plans(spec_case)
    planned = spec_case.scalars(select(Order).where(Order.status == OrderStatus.PLANNED)).all()
    assert len(planned) == 4
    ready = spec_case.scalars(select(Order).where(Order.status == OrderStatus.READY)).all()
    assert [order.code for order in ready] == ["ORD-E"]


def test_hubs_are_never_mixed_in_one_plan(db):
    """البند 5 - الأولوية الأولى: لا تُخلط Hubs مختلفة داخل خطة واحدة."""
    jeddah = add_hub(db, "JED", "جدة")
    riyadh = add_hub(db, "RUH", "الرياض")
    add_truck(db, "TRK-01", jeddah, 50)
    add_truck(db, "TRK-02", riyadh, 50)
    add_order(db, "ORD-J1", jeddah, 20)
    add_order(db, "ORD-R1", riyadh, 30)
    db.commit()

    plans = build_plans(db)
    assert len(plans) == 2
    for plan in plans:
        hubs = {item.order.hub_id for load in plan.loads for item in load.items}
        assert len(hubs) == 1
        assert hubs == {plan.hub_id}


def test_order_larger_than_every_truck_is_reported(db):
    hub = add_hub(db, "JED", "جدة")
    add_truck(db, "TRK-01", hub, 40)
    add_order(db, "ORD-BIG", hub, 55)
    add_order(db, "ORD-OK", hub, 30)
    db.commit()

    build_plans(db)
    remaining = {order.code: order.left_out_reason for order in left_out_orders(db)}
    assert remaining == {"ORD-BIG": LeftOutReason.EXCEEDS_CAPACITY}


def test_hub_without_trucks_keeps_its_orders_whole(db):
    hub = add_hub(db, "DMM", "الدمام")
    add_order(db, "ORD-D1", hub, 12)
    db.commit()

    assert build_plans(db) == []
    remaining = left_out_orders(db)
    assert [order.code for order in remaining] == ["ORD-D1"]
    assert remaining[0].left_out_reason == LeftOutReason.NO_TRUCK_FOR_HUB
    assert remaining[0].pallet_count == 12


def test_a_second_cycle_does_not_duplicate_the_same_plan(spec_case):
    """الطلبات المتبقية وحدها لا تُطلق خطة مطابقة كل دورة."""
    build_plans(spec_case)
    assert build_plans(spec_case) == []
    assert spec_case.scalar(select(Plan).where(Plan.code.is_not(None))) is not None
    assert len(spec_case.scalars(select(Plan)).all()) == 1


def test_a_new_order_replans_together_with_the_leftover(spec_case):
    """وصول طلب جديد يعيد التخطيط شاملًا الطلب المتبقي."""
    build_plans(spec_case)
    hub = spec_case.scalars(select(Order)).first().hub
    add_order(spec_case, "ORD-F", hub, 40)
    spec_case.commit()

    plans = build_plans(spec_case)
    assert len(plans) == 1
    codes = {item.order.code for load in plans[0].loads for item in load.items}
    assert codes == {"ORD-E", "ORD-F"}, "الطلب المتبقي دخل مع الطلب الجديد"
    assert plans[0].loaded_pallets == 58
    assert left_out_orders(spec_case) == []


def test_no_plan_without_ready_orders(db):
    hub = add_hub(db, "JED", "جدة")
    add_truck(db, "TRK-01", hub, 70)
    db.commit()
    assert build_plans(db) == []


def test_split_orders_is_always_zero(spec_case):
    plan = build_plans(spec_case)[0]
    assert plan.split_orders == 0
    for load in plan.loads:
        assert load.split_orders == 0
        # كل طلب يظهر مرة واحدة فقط داخل الشاحنة
        codes = [item.order_id for item in load.items]
        assert len(codes) == len(set(codes))
