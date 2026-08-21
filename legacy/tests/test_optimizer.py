"""اختبارات خوارزمية التحسين — اختيار تركيبة من الطلبات الكاملة."""

from datetime import date, timedelta

from app.engine.optimizer import OrderRequest, TruckOption, best_combination, plan_hub


def order(code: str, pallets: int, priority: int = 2, days: int = 0) -> OrderRequest:
    return OrderRequest(
        order_id=abs(hash(code)) % 10_000,
        code=code,
        customer=f"عميل {code}",
        pallets=pallets,
        priority=priority,
        ship_date=date(2026, 1, 1) + timedelta(days=days),
    )


SPEC_ORDERS = [order("A", 25), order("B", 20), order("C", 15), order("D", 10), order("E", 18)]


def test_mandatory_case_from_the_document():
    """البند 12: سعة 70 و A25 B20 C15 D10 E18 ← الشاحنة الأولى 70 طبلية بالضبط."""
    chosen = best_combination(SPEC_ORDERS, 70)
    codes = sorted(item.code for item in chosen)

    assert codes == ["A", "B", "C", "D"]
    assert sum(item.pallets for item in chosen) == 70
    assert "E" not in codes, "الطلب E يبقى كاملًا للشاحنة التالية"


def test_result_beats_a_greedy_largest_first_fill():
    """الجشع يعطي 25+20+18=63 ويترك 7 خانات؛ الأمثل يعطي 70."""
    greedy_total, capacity = 0, 70
    for item in sorted(SPEC_ORDERS, key=lambda o: -o.pallets):
        if greedy_total + item.pallets <= capacity:
            greedy_total += item.pallets

    optimal_total = sum(item.pallets for item in best_combination(SPEC_ORDERS, capacity))
    assert greedy_total == 63
    assert optimal_total == 70 > greedy_total


def test_never_exceeds_capacity():
    for capacity in range(5, 90, 7):
        chosen = best_combination(SPEC_ORDERS, capacity)
        assert sum(item.pallets for item in chosen) <= capacity


def test_no_order_is_ever_split():
    """كل طلب مختار يدخل بكامل طبلياته."""
    chosen = best_combination(SPEC_ORDERS, 60)
    by_code = {item.code: item.pallets for item in chosen}
    original = {item.code: item.pallets for item in SPEC_ORDERS}
    for code, pallets in by_code.items():
        assert pallets == original[code]


def test_orders_bigger_than_the_truck_are_skipped():
    chosen = best_combination([order("X", 90), order("Y", 20)], 70)
    assert [item.code for item in chosen] == ["Y"]


def test_empty_input_returns_nothing():
    assert best_combination([], 70) == []
    assert best_combination(SPEC_ORDERS, 0) == []


def test_priority_breaks_a_tie_between_equal_combinations():
    """تركيبتان بمجموع 30 ← تُفضَّل الأعلى أولوية (البند 5 - آخر معيار)."""
    orders = [order("HIGH", 30, priority=1), order("LOW", 30, priority=3)]
    chosen = best_combination(orders, 30, reference=date(2026, 1, 1))
    assert [item.code for item in chosen] == ["HIGH"]


def test_plan_hub_uses_the_largest_truck_first():
    result = plan_hub(SPEC_ORDERS, [TruckOption(1, "TRK-01", 70), TruckOption(2, "TRK-02", 30)])
    assert result.loads[0].truck.code == "TRK-01"
    assert result.loads[0].loaded == 70
    assert result.loads[0].utilization == 100.0
    # الطلب E يذهب كاملًا للشاحنة التالية
    assert [item.code for item in result.loads[1].orders] == ["E"]
    assert result.left_out == []


def test_plan_hub_leaves_whole_orders_when_no_room():
    """شاحنة واحدة سعتها 70 ← يبقى E كاملًا خارج الخطة."""
    result = plan_hub(SPEC_ORDERS, [TruckOption(1, "TRK-01", 70)])
    assert len(result.loads) == 1
    assert result.loads[0].loaded == 70
    assert result.loads[0].remaining == 0
    assert [item.code for item in result.left_out] == ["E"]


def test_plan_hub_opens_a_second_truck_only_when_needed():
    orders = [order("A", 25), order("B", 20)]
    result = plan_hub(orders, [TruckOption(1, "T1", 70), TruckOption(2, "T2", 70)])
    assert len(result.loads) == 1, "لا تُفتح شاحنة ثانية بلا حاجة"


def test_utilization_is_reported_per_truck():
    result = plan_hub([order("A", 30)], [TruckOption(1, "T1", 40)])
    load = result.loads[0]
    assert load.loaded == 30
    assert load.remaining == 10
    assert load.utilization == 75.0
