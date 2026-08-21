"""حلقة الأتمتة: سحب الطلبات الجاهزة ← تشغيل التحسين ← إنشاء خطة التوزيع.

تعمل في خلفية الخادم بلا واجهة مستقلة.
"""

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy.orm import Session

from app import config
from app.automation import generator
from app.db import session_scope
from app.engine.planner import build_plans
from app.models import utcnow

logger = logging.getLogger("flow.automation")


@dataclass
class AutomationState:
    running: bool = False
    last_run_at: datetime | None = None
    last_message: str = "بانتظار أول دورة."
    cycles: int = 0
    errors: list[str] = field(default_factory=list)


state = AutomationState()
_lock = asyncio.Lock()


def run_cycle(db: Session) -> str:
    """دورة أتمتة واحدة. تُعيد رسالة مختصرة عمّا حدث."""
    messages: list[str] = []

    if config.GENERATE_ORDERS:
        created = generator.tick(db)
        if created:
            messages.append(f"وصل {created} طلب جديد")

    plans = build_plans(db)
    for plan in plans:
        messages.append(
            f"خطة {plan.code} ({plan.hub.name}): {plan.trucks_used} شاحنة · "
            f"{plan.orders_count} طلب · {plan.loaded_pallets} طبلية · استغلال {plan.utilization}%"
        )

    return " · ".join(messages) if messages else "لا تغييرات"


def run_once() -> str:
    """تشغيل دورة واحدة (تُستدعى من الحلقة ومن الاختبارات)."""
    with session_scope() as db:
        message = run_cycle(db)
        state.last_message = message
        state.last_run_at = utcnow()
        state.cycles += 1
        return message


async def automation_loop() -> None:
    """الحلقة الدائمة التي تعمل مع الخادم."""
    state.running = True
    while state.running:
        async with _lock:
            try:
                await asyncio.to_thread(run_once)
                logger.info("دورة الأتمتة: %s", state.last_message)
            except Exception as exc:  # لا نوقف الحلقة بسبب دورة فاشلة
                logger.exception("فشلت دورة الأتمتة")
                state.errors.append(str(exc))
                state.errors = state.errors[-5:]
        await asyncio.sleep(config.PLANNING_INTERVAL_SECONDS)
