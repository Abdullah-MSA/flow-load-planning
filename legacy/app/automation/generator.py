"""محاكاة نظام الطلبات الخارجي — يضخّ طلبات عملاء جاهزة للشحن (البند 4-1).

في التشغيل الحقيقي يُستبدل هذا الملف بتكامل مع نظام الطلبات؛ الواجهة نفسها:
    tick(db)  ← تُستدعى من حلقة الأتمتة كل دورة.
"""

import random
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.constants import OrderStatus
from app.models import Hub, Order, today

_rng = random.Random()

CUSTOMERS = [
    "مؤسسة النور التجارية", "شركة الرياض للتوريدات", "متاجر الواحة",
    "شركة الخليج للمواد", "مؤسسة الفجر", "شركة التقنية الحديثة",
    "معارض السلام", "شركة البحر الأحمر", "مؤسسة الأمانة",
    "شركة نجد للتجارة", "متاجر السدرة", "شركة الوفاء",
    "مؤسسة الرواد", "شركة المستقبل", "معارض الياسمين",
]

# احتمالية وصول دفعة طلبات في كل دورة، وحجم الدفعة
ARRIVAL_PROBABILITY = 0.6
BATCH_SIZE = (1, 3)
# عدد طبليات الطلب الواحد
PALLETS_RANGE = (4, 28)


def _next_order_number(db: Session) -> int:
    last = db.scalar(select(func.max(Order.code)))
    if not last:
        return 1001
    try:
        return int(str(last).split("-")[-1]) + 1
    except ValueError:
        return (db.scalar(select(func.count(Order.id))) or 0) + 1001


def create_order(db: Session, hub: Hub) -> Order:
    """طلب عميل واحد جديد جاهز للشحن."""
    order = Order(
        code=f"ORD-{_next_order_number(db)}",
        customer_name=_rng.choice(CUSTOMERS),
        hub_id=hub.id,
        pallet_count=_rng.randint(*PALLETS_RANGE),
        priority=_rng.choice([1, 2, 2, 3, 3]),
        ship_date=today() + timedelta(days=_rng.choice([0, 0, 1, 1, 2])),
        status=OrderStatus.READY,
    )
    db.add(order)
    db.flush()
    return order


def tick(db: Session) -> int:
    """دورة واحدة من مولّد الطلبات. تُعيد عدد الطلبات الجديدة."""
    if _rng.random() > ARRIVAL_PROBABILITY:
        return 0
    hubs = list(db.scalars(select(Hub)))
    if not hubs:
        return 0
    created = 0
    for _ in range(_rng.randint(*BATCH_SIZE)):
        create_order(db, _rng.choice(hubs))
        created += 1
    db.commit()
    return created
