"""الحالات والنصوص الظاهرة للمستخدم."""


class OrderStatus:
    READY = "READY"        # جاهز للشحن وينتظر التوزيع
    PLANNED = "PLANNED"    # دخل في خطة توزيع


ORDER_STATUS_AR = {
    OrderStatus.READY: "جاهز",
    OrderStatus.PLANNED: "موزّع",
}


class PlanStatus:
    PROCESSING = "PROCESSING"
    READY = "READY"


PLAN_STATUS_AR = {
    PlanStatus.PROCESSING: "قيد المعالجة",
    PlanStatus.READY: "جاهزة",
}

PLAN_STATUS_MESSAGE = {
    PlanStatus.PROCESSING: "جاري تشغيل خوارزمية التحسين.",
    PlanStatus.READY: "تم اختيار أفضل تركيبة من الطلبات الكاملة.",
}


class TruckStatus:
    AVAILABLE = "AVAILABLE"
    MAINTENANCE = "MAINTENANCE"


TRUCK_STATUS_AR = {
    TruckStatus.AVAILABLE: "متاحة",
    TruckStatus.MAINTENANCE: "صيانة",
}


class LeftOutReason:
    """سبب بقاء طلب خارج الخطة الحالية — ليست أخطاء تقنية."""

    NO_FIT = "NO_FIT"
    EXCEEDS_CAPACITY = "EXCEEDS_CAPACITY"
    NO_TRUCK_FOR_HUB = "NO_TRUCK_FOR_HUB"


LEFT_OUT_REASON_AR = {
    LeftOutReason.NO_FIT: "لا توجد تركيبة تتسع له في هذه الخطة",
    LeftOutReason.EXCEEDS_CAPACITY: "عدد طبلياته يتجاوز سعة أكبر شاحنة",
    LeftOutReason.NO_TRUCK_FOR_HUB: "لا توجد شاحنة متاحة لهذا الـ Hub",
}

LEFT_OUT_SUGGESTION = {
    LeftOutReason.NO_FIT: "إبقاء الطلب كاملًا للشاحنة التالية.",
    LeftOutReason.EXCEEDS_CAPACITY: "تخصيص شاحنة بسعة طبليات أكبر.",
    LeftOutReason.NO_TRUCK_FOR_HUB: "انتظار توفر شاحنة متجهة إلى هذا الـ Hub.",
}


PRIORITY_AR = {1: "عالية", 2: "متوسطة", 3: "عادية"}
