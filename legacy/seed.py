"""تهيئة قاعدة البيانات بحالة الاختبار الإلزامية (البند 12).

    Hub: جدة | سعة الشاحنة: 70 طبلية
    الطلبات: A=25 · B=20 · C=15 · D=10 · E=18

النتيجة المتوقعة: الشاحنة الأولى A+B+C+D = 70 طبلية · استغلال 100% ·
الطلبات المقسمة 0 · ويبقى الطلب E كاملًا للشاحنة التالية.

    python seed.py            إعادة بناء قاعدة البيانات من الصفر
    python seed.py --keep     إضافة الناقص فقط
"""

import sys
from datetime import timedelta

from app.constants import OrderStatus, TruckStatus
from app.db import DB_PATH, engine, init_db, session_scope
from app.models import Hub, Order, Truck, today

# (رمز الـ Hub, الاسم)
HUBS = [
    ("JED", "جدة"),
    ("RUH", "الرياض"),
]

# (رقم الشاحنة, الـ Hub, السعة بالطبليات)
TRUCKS = [
    ("TRK-01", "JED", 70),
    ("TRK-02", "RUH", 66),
    ("TRK-03", "RUH", 40),
]

# (رقم الطلب, العميل, الـ Hub, عدد الطبليات, الأولوية, بعد كم يوم يُشحن)
ORDERS = [
    # حالة الاختبار الإلزامية — Hub جدة وشاحنة واحدة سعتها 70
    ("ORD-A", "مؤسسة النور التجارية", "JED", 25, 1, 0),
    ("ORD-B", "شركة الرياض للتوريدات", "JED", 20, 2, 0),
    ("ORD-C", "متاجر الواحة", "JED", 15, 2, 1),
    ("ORD-D", "شركة الخليج للمواد", "JED", 10, 3, 1),
    ("ORD-E", "مؤسسة الفجر", "JED", 18, 2, 1),
    # طلبات الرياض لإظهار التخطيط على أكثر من شاحنة و Hub
    ("ORD-1001", "شركة التقنية الحديثة", "RUH", 24, 1, 0),
    ("ORD-1002", "معارض السلام", "RUH", 18, 2, 0),
    ("ORD-1003", "شركة البحر الأحمر", "RUH", 14, 2, 1),
    ("ORD-1004", "مؤسسة الأمانة", "RUH", 10, 3, 1),
    ("ORD-1005", "شركة نجد للتجارة", "RUH", 22, 2, 1),
    ("ORD-1006", "متاجر السدرة", "RUH", 12, 3, 2),
    ("ORD-1007", "شركة الوفاء", "RUH", 9, 3, 2),
]


def seed(reset: bool = True) -> None:
    if reset and DB_PATH.exists():
        engine.dispose()
        for suffix in ("", "-wal", "-shm"):
            path = DB_PATH.with_name(DB_PATH.name + suffix)
            if path.exists():
                path.unlink()
        print(f"حُذفت قاعدة البيانات السابقة: {DB_PATH.name}")

    init_db()

    with session_scope() as db:
        if db.query(Hub).count() == 0:
            for code, name in HUBS:
                db.add(Hub(code=code, name=name))
            db.commit()

        hubs = {hub.code: hub for hub in db.query(Hub).all()}

        if db.query(Truck).count() == 0:
            for code, hub_code, capacity in TRUCKS:
                db.add(
                    Truck(
                        code=code,
                        hub_id=hubs[hub_code].id,
                        pallet_capacity=capacity,
                        status=TruckStatus.AVAILABLE,
                    )
                )
            db.commit()

        if db.query(Order).count() == 0:
            base = today()
            for code, customer, hub_code, pallets, priority, day_offset in ORDERS:
                db.add(
                    Order(
                        code=code,
                        customer_name=customer,
                        hub_id=hubs[hub_code].id,
                        pallet_count=pallets,
                        priority=priority,
                        ship_date=base + timedelta(days=day_offset),
                        status=OrderStatus.READY,
                    )
                )
            db.commit()

        orders = db.query(Order).count()
        pallets = sum(order.pallet_count for order in db.query(Order).all())
        trucks = db.query(Truck).count()

    print(f"جاهز: {len(HUBS)} Hub · {trucks} شاحنات · {orders} طلبًا · {pallets} طبلية.")
    print("شغّل الخادم:  uvicorn app.main:app --reload")


if __name__ == "__main__":
    seed(reset="--keep" not in sys.argv)
