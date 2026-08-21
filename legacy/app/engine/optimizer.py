"""خوارزمية التحسين — البند 5.

المسألة ليست تعبئة صناديق، بل **اختيار تركيبة من طلبات العملاء الكاملة**:
لكل شاحنة نبحث عن المجموعة الجزئية من الطلبات التي مجموع طبلياتها أقرب ما يكون
لسعة الشاحنة دون تجاوزها، وبلا تقسيم أي طلب.

هذه مسألة حقيبة (0/1 Knapsack) تُحلّ بالبرمجة الديناميكية، لا بالجشع:
مثال البند 12 — سعة 70 وطلبات 25 و20 و18 و15 و10:
    الجشع (الأكبر أولًا) يعطي 25+20+18 = 63 طبلية ويترك 7 خانات فارغة.
    الحل الأمثل يعطي 25+20+15+10 = 70 طبلية واستغلال 100%.
"""

from dataclasses import dataclass, field
from datetime import date


@dataclass(frozen=True)
class OrderRequest:
    """طلب عميل كامل كما تراه الخوارزمية."""

    order_id: int
    code: str
    customer: str
    pallets: int
    priority: int = 3      # 1 عالية .. 3 عادية
    ship_date: date | None = None


@dataclass
class TruckOption:
    """شاحنة متاحة للتخطيط."""

    truck_id: int
    code: str
    capacity: int


@dataclass
class TruckPlan:
    """التركيبة المختارة لشاحنة واحدة."""

    truck: TruckOption
    orders: list[OrderRequest] = field(default_factory=list)

    @property
    def loaded(self) -> int:
        return sum(order.pallets for order in self.orders)

    @property
    def remaining(self) -> int:
        return self.truck.capacity - self.loaded

    @property
    def utilization(self) -> float:
        return round(self.loaded / self.truck.capacity * 100, 1) if self.truck.capacity else 0.0


@dataclass
class HubPlan:
    """نتيجة التخطيط لـ Hub واحد."""

    loads: list[TruckPlan] = field(default_factory=list)
    left_out: list[OrderRequest] = field(default_factory=list)

    @property
    def loaded(self) -> int:
        return sum(load.loaded for load in self.loads)

    @property
    def capacity(self) -> int:
        return sum(load.truck.capacity for load in self.loads)

    @property
    def utilization(self) -> float:
        return round(self.loaded / self.capacity * 100, 1) if self.capacity else 0.0


def tie_break_score(order: OrderRequest, reference: date | None) -> float:
    """ترجيح خفيف يُستخدم فقط عند تساوي عدد الطبليات (البند 5 - آخر أولوية).

    الأولوية الأعلى والموعد الأقرب يُرجَّحان، والقيمة تبقى صغيرة كي لا تتغلب
    أبدًا على هدف تعظيم عدد الطبليات المحمّلة.
    """
    score = float(4 - max(1, min(3, order.priority)))
    if reference is not None and order.ship_date is not None:
        days = (order.ship_date - reference).days
        score += max(0.0, 3.0 - days) / 4  # الأقرب موعدًا أعلى قليلًا
    return score


def best_combination(
    orders: list[OrderRequest], capacity: int, reference: date | None = None
) -> list[OrderRequest]:
    """أفضل تركيبة من الطلبات الكاملة لا يتجاوز مجموع طبلياتها سعة الشاحنة.

    الهدف الأول: أكبر عدد طبليات محمّلة (أعلى استغلال).
    عند التساوي: الطلبات ذات الأولوية الأعلى والموعد الأقرب.
    ثم: عدد أقل من الطلبات (تركيبة أبسط).
    """
    usable = [order for order in orders if 0 < order.pallets <= capacity]
    if not usable or capacity <= 0:
        return []

    # dp[c] = (مجموع الطبليات, مجموع الترجيح, -عدد الطلبات) لأفضل تركيبة ضمن سعة c
    dp: list[tuple[int, float, int]] = [(0, 0.0, 0)] * (capacity + 1)
    picked: list[list[int]] = [[] for _ in range(capacity + 1)]

    for index, order in enumerate(usable):
        weight = order.pallets
        score = tie_break_score(order, reference)
        for c in range(capacity, weight - 1, -1):
            previous = dp[c - weight]
            candidate = (previous[0] + weight, previous[1] + score, previous[2] - 1)
            if candidate > dp[c]:
                dp[c] = candidate
                picked[c] = picked[c - weight] + [index]

    chosen = [usable[i] for i in picked[capacity]]
    # الترتيب المعروض: الأكبر طبليات أولًا ثم الأولوية
    chosen.sort(key=lambda order: (-order.pallets, order.priority, order.code))
    return chosen


def plan_hub(
    orders: list[OrderRequest], trucks: list[TruckOption], reference: date | None = None
) -> HubPlan:
    """توزيع طلبات Hub واحد على شاحناته.

    نبدأ بالشاحنة الأكبر سعة ونختار لها أفضل تركيبة، ثم ننتقل للتالية بما تبقى
    من طلبات — هذا يقلل عدد الشاحنات ويرفع الاستغلال دون تقسيم أي طلب.
    """
    plan = HubPlan()
    pool = list(orders)
    fleet = sorted(trucks, key=lambda truck: -truck.capacity)

    for truck in fleet:
        if not pool:
            break
        chosen = best_combination(pool, truck.capacity, reference)
        if not chosen:
            continue
        plan.loads.append(TruckPlan(truck=truck, orders=chosen))
        chosen_ids = {order.order_id for order in chosen}
        pool = [order for order in pool if order.order_id not in chosen_ids]

    plan.left_out = sorted(pool, key=lambda order: (order.priority, -order.pallets, order.code))
    return plan
