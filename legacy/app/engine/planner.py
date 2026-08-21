"""بناء خطة التوزيع وحفظها — البند 4.

    طلبات جاهزة ← تجميع حسب الـ Hub ← قراءة عدد الطبليات ← تشغيل التحسين
    ← توزيع الطلبات الكاملة على الشاحنات ← إظهار المتبقي
"""

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.constants import LeftOutReason, OrderStatus, PlanStatus, TruckStatus
from app.engine.optimizer import HubPlan, OrderRequest, TruckOption, plan_hub
from app.models import Hub, Order, Plan, PlanOrder, PlanTruck, Truck, today, utcnow


# ------------------------------------------------------------ قراءة البيانات
def ready_orders(db: Session, hub_id: int | None = None) -> list[Order]:
    """طلبات العملاء الجاهزة للشحن ولم تدخل خطة بعد."""
    stmt = select(Order).where(Order.status == OrderStatus.READY)
    if hub_id is not None:
        stmt = stmt.where(Order.hub_id == hub_id)
    return list(db.scalars(stmt.order_by(Order.priority, Order.ship_date, Order.code)))


def available_trucks(db: Session, hub_id: int | None = None) -> list[Truck]:
    stmt = select(Truck).where(Truck.status == TruckStatus.AVAILABLE)
    if hub_id is not None:
        stmt = stmt.where(Truck.hub_id == hub_id)
    return list(db.scalars(stmt.order_by(Truck.pallet_capacity.desc(), Truck.code)))


def latest_plan(db: Session) -> Plan | None:
    return db.scalar(select(Plan).order_by(Plan.created_at.desc(), Plan.id.desc()))


def left_out_orders(db: Session) -> list[Order]:
    """الطلبات التي لم تجد تركيبة مناسبة وما زالت تنتظر التوزيع."""
    stmt = select(Order).where(
        Order.status == OrderStatus.READY,
        Order.left_out_reason.is_not(None),
    )
    return list(db.scalars(stmt.order_by(Order.priority, Order.ship_date, Order.code)))


# --------------------------------------------------------------- التحويلات
def to_request(order: Order) -> OrderRequest:
    return OrderRequest(
        order_id=order.id,
        code=order.code,
        customer=order.customer_name,
        pallets=order.pallet_count,
        priority=order.priority,
        ship_date=order.ship_date,
    )


def to_option(truck: Truck) -> TruckOption:
    return TruckOption(truck_id=truck.id, code=truck.code, capacity=truck.pallet_capacity)


def left_out_reason(order: Order, trucks: list[Truck]) -> str:
    if not trucks:
        return LeftOutReason.NO_TRUCK_FOR_HUB
    if order.pallet_count > max(truck.pallet_capacity for truck in trucks):
        return LeftOutReason.EXCEEDS_CAPACITY
    return LeftOutReason.NO_FIT


# ------------------------------------------------------------------ الحفظ
def _next_plan_code(db: Session) -> str:
    stamp = utcnow().strftime("%Y%m%d")
    count = db.scalar(select(func.count(Plan.id)).where(Plan.code.like(f"PLN-{stamp}-%"))) or 0
    return f"PLN-{stamp}-{count + 1:02d}"


def persist_plan(db: Session, hub: Hub, result: HubPlan, orders: dict[int, Order],
                 trucks: list[Truck]) -> Plan:
    """حفظ نتيجة التحسين لـ Hub واحد."""
    plan = Plan(code=_next_plan_code(db), hub_id=hub.id, status=PlanStatus.PROCESSING)
    db.add(plan)
    db.flush()

    for sequence, truck_plan in enumerate(result.loads, start=1):
        load = PlanTruck(
            plan_id=plan.id,
            truck_id=truck_plan.truck.truck_id,
            sequence=sequence,
            capacity_pallets=truck_plan.truck.capacity,
            loaded_pallets=truck_plan.loaded,
            remaining_pallets=truck_plan.remaining,
            utilization=truck_plan.utilization,
            orders_count=len(truck_plan.orders),
            split_orders=0,
        )
        db.add(load)
        db.flush()

        for order_seq, request in enumerate(truck_plan.orders, start=1):
            db.add(
                PlanOrder(
                    load_id=load.id,
                    order_id=request.order_id,
                    sequence=order_seq,
                    pallet_count=request.pallets,
                )
            )
            order = orders[request.order_id]
            order.status = OrderStatus.PLANNED
            order.left_out_reason = None
            order.left_out_plan_id = None

    for request in result.left_out:
        order = orders[request.order_id]
        order.left_out_reason = left_out_reason(order, trucks)
        order.left_out_plan_id = plan.id

    plan.trucks_used = len(result.loads)
    plan.orders_count = sum(len(load.orders) for load in result.loads)
    plan.loaded_pallets = result.loaded
    plan.capacity_pallets = result.capacity
    plan.utilization = result.utilization
    plan.split_orders = 0
    plan.left_out_count = len(result.left_out)
    plan.status = PlanStatus.READY
    plan.note = (
        f"اختيرت {plan.orders_count} طلبات كاملة بمجموع {plan.loaded_pallets} طبلية "
        f"من أصل {plan.capacity_pallets} طبلية متاحة."
    )
    db.commit()
    return plan


# ------------------------------------------------------------- نقطة الدخول
def build_plan_for_hub(db: Session, hub: Hub, reference: date | None = None) -> Plan | None:
    """تشغيل التحسين على طلبات Hub واحد وحفظ الخطة."""
    orders = ready_orders(db, hub.id)
    if not orders:
        return None

    trucks = available_trucks(db, hub.id)
    order_map = {order.id: order for order in orders}

    if not trucks:
        # لا شاحنة لهذا الـ Hub: تبقى الطلبات كاملة بانتظار شاحنة
        for order in orders:
            order.left_out_reason = LeftOutReason.NO_TRUCK_FOR_HUB
            order.left_out_plan_id = None
        db.commit()
        return None

    result = plan_hub(
        [to_request(order) for order in orders],
        [to_option(truck) for truck in trucks],
        reference or today(),
    )

    if not result.loads:
        for order in orders:
            order.left_out_reason = left_out_reason(order, trucks)
            order.left_out_plan_id = None
        db.commit()
        return None

    return persist_plan(db, hub, result, order_map, trucks)


def hubs_needing_planning(db: Session) -> list[int]:
    """Hub لديه طلب جاهز لم يمر بالتحسين بعد.

    الطلبات المتبقية وحدها لا تُطلق خطة جديدة — تنتظر وصول طلب جديد يغيّر
    التركيبة الممكنة، وإلا لتكررت الخطة نفسها كل دورة.
    """
    return list(
        db.scalars(
            select(Order.hub_id)
            .where(Order.status == OrderStatus.READY, Order.left_out_reason.is_(None))
            .distinct()
        )
    )


def build_plans(db: Session, reference: date | None = None) -> list[Plan]:
    """خطة لكل Hub لديه طلبات جاهزة — لا تُخلط Hubs مختلفة في خطة واحدة."""
    hub_ids = hubs_needing_planning(db)
    plans: list[Plan] = []
    for hub_id in hub_ids:
        hub = db.get(Hub, hub_id)
        if hub is None:
            continue
        plan = build_plan_for_hub(db, hub, reference)
        if plan is not None:
            plans.append(plan)
    return plans
