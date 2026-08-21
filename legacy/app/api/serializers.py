"""تحويل نماذج قاعدة البيانات إلى قواميس جاهزة للعرض."""

from app.constants import (
    LEFT_OUT_REASON_AR,
    LEFT_OUT_SUGGESTION,
    ORDER_STATUS_AR,
    PLAN_STATUS_AR,
    PLAN_STATUS_MESSAGE,
    PRIORITY_AR,
)
from app.models import Order, Plan, PlanTruck

# ألوان الطبليات في المحاكاة: درجات من هوية Flow وحدها (كورال وكحلي بالتناوب)
PALLET_COLORS = [
    "#174A7E", "#F43F46", "#4A7CB0", "#F8797E", "#0F3358",
    "#C42E34", "#6E97C0", "#FBA5A8", "#23578C", "#8F2226",
]


def color_for(index: int) -> str:
    return PALLET_COLORS[index % len(PALLET_COLORS)]


def fmt_date(value) -> str:
    return value.strftime("%Y-%m-%d") if value else "—"


def fmt_datetime(value) -> str:
    return value.strftime("%Y-%m-%d %H:%M") if value else "—"


def order_brief(order: Order) -> dict:
    return {
        "id": order.id,
        "code": order.code,
        "customer": order.customer_name,
        "hub": order.hub.name if order.hub else "—",
        "hub_code": order.hub.code if order.hub else "—",
        "pallets": order.pallet_count,
        "priority": order.priority,
        "priority_ar": PRIORITY_AR.get(order.priority, "عادية"),
        "ship_date": fmt_date(order.ship_date),
        "status": order.status,
        "status_ar": ORDER_STATUS_AR.get(order.status, order.status),
    }


def left_out_brief(order: Order) -> dict:
    """طلب لم يجد تركيبة مناسبة — ليست حالة خطأ تقني."""
    data = order_brief(order)
    data.update(
        {
            "reason": LEFT_OUT_REASON_AR.get(order.left_out_reason, "لم يدخل الخطة الحالية"),
            "suggestion": LEFT_OUT_SUGGESTION.get(
                order.left_out_reason, "إبقاء الطلب كاملًا للشاحنة التالية."
            ),
            "plan_code": order.left_out_plan_id,
        }
    )
    return data


def load_brief(load: PlanTruck) -> dict:
    """بطاقة شاحنة داخل الخطة (البند 8 - الواجهة الثانية)."""
    orders = []
    for index, item in enumerate(load.items):
        orders.append(
            {
                "id": item.order_id,
                "code": item.order.code,
                "customer": item.order.customer_name,
                "pallets": item.pallet_count,
                "priority_ar": PRIORITY_AR.get(item.order.priority, "عادية"),
                "ship_date": fmt_date(item.order.ship_date),
                "color": color_for(index),
            }
        )
    return {
        "id": load.id,
        "sequence": load.sequence,
        "truck_code": load.truck.code,
        "hub": load.truck.hub.name if load.truck.hub else "—",
        "capacity": load.capacity_pallets,
        "loaded": load.loaded_pallets,
        "remaining": load.remaining_pallets,
        "utilization": load.utilization,
        "orders_count": load.orders_count,
        "split_orders": load.split_orders,
        "orders": orders,
    }


def plan_brief(plan: Plan | None) -> dict | None:
    if plan is None:
        return None
    return {
        "code": plan.code,
        "hub": plan.hub.name if plan.hub else "—",
        "status": plan.status,
        "status_ar": PLAN_STATUS_AR.get(plan.status, plan.status),
        "message": PLAN_STATUS_MESSAGE.get(plan.status, ""),
        "trucks_used": plan.trucks_used,
        "orders_count": plan.orders_count,
        "loaded_pallets": plan.loaded_pallets,
        "capacity_pallets": plan.capacity_pallets,
        "remaining_pallets": plan.remaining_pallets,
        "utilization": plan.utilization,
        "split_orders": plan.split_orders,
        "left_out_count": plan.left_out_count,
        "created_at": fmt_datetime(plan.created_at),
        "note": plan.note,
    }


def pallet_grid(load: PlanTruck) -> list[dict]:
    """خانات الطبليات: خانة واحدة لكل طبلية، ولون موحّد لكل طلب."""
    cells: list[dict] = []
    for index, item in enumerate(load.items):
        for _ in range(item.pallet_count):
            cells.append(
                {
                    "order_code": item.order.code,
                    "customer": item.order.customer_name,
                    "pallets": item.pallet_count,
                    "label": str(index + 1),
                    "color": color_for(index),
                    "empty": False,
                }
            )
    for _ in range(max(0, load.capacity_pallets - len(cells))):
        cells.append({"empty": True, "label": "", "color": "", "order_code": "", "customer": "",
                      "pallets": 0})
    return cells
