"""لوحة التحكم — نظرة مباشرة على حالة التخطيط (البند 8 - الواجهة الأولى)."""

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serializers import plan_brief
from app.automation.scheduler import state as automation_state
from app.constants import OrderStatus, TruckStatus
from app.db import get_db
from app.engine.planner import latest_plan
from app.models import Order, Plan, Truck

router = APIRouter(prefix="/api", tags=["dashboard"])


def build_dashboard(db: Session) -> dict:
    ready_orders = db.scalar(
        select(func.count(Order.id)).where(Order.status == OrderStatus.READY)
    ) or 0
    ready_pallets = db.scalar(
        select(func.coalesce(func.sum(Order.pallet_count), 0)).where(
            Order.status == OrderStatus.READY
        )
    ) or 0
    available_trucks = db.scalar(
        select(func.count(Truck.id)).where(Truck.status == TruckStatus.AVAILABLE)
    ) or 0
    plans_count = db.scalar(select(func.count(Plan.id))) or 0
    left_out = db.scalar(
        select(func.count(Order.id)).where(
            Order.status == OrderStatus.READY, Order.left_out_reason.is_not(None)
        )
    ) or 0

    return {
        "counters": {
            "ready_orders": ready_orders,
            "ready_pallets": int(ready_pallets),
            "available_trucks": available_trucks,
            "plans_count": plans_count,
            "left_out_orders": left_out,
        },
        "plan": plan_brief(latest_plan(db)),
        "automation": {
            "last_message": automation_state.last_message,
            "cycles": automation_state.cycles,
            "last_run_at": automation_state.last_run_at.strftime("%H:%M:%S")
            if automation_state.last_run_at
            else None,
        },
    }


@router.get("/dashboard")
def get_dashboard(db: Session = Depends(get_db)) -> dict:
    return build_dashboard(db)
