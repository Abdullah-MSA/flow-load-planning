import { describe, expect, it } from "vitest";

import { ORDERS, TRUCKS } from "../data/dataset";
import {
  arrangeLoad,
  axleLoads,
  buildPositions,
  validatePlan,
  weightBalance,
} from "./arrangement";
import {
  alternativePlan,
  bestPlan,
  greedyPlan,
  rankPlans,
  recommendTruck,
} from "./optimizer";

const truck = TRUCKS[0]; // T-104, 70 pallets
const ids = (orders: { id: string }[]) => orders.map((o) => o.id).sort();

describe("choosing which 70 pallet slots to fill", () => {
  it("fills the truck exactly, using only complete orders", () => {
    const plan = bestPlan(ORDERS, truck)!;

    expect(plan.loadedPallets).toBe(70);
    expect(plan.remainingPallets).toBe(0);
    expect(plan.utilization).toBe(100);
    expect(plan.splitOrders).toBe(0);
    expect(ids(plan.selected)).toEqual([
      "ORD-1001",
      "ORD-1002",
      "ORD-1003",
      "ORD-1004",
      "ORD-1005",
      "ORD-1006",
    ]);
  });

  it("defers ORD-1007 whole rather than loading part of it", () => {
    const plan = bestPlan(ORDERS, truck)!;
    const deferred = plan.deferred.find((order) => order.id === "ORD-1007")!;

    expect(deferred.palletCount).toBe(5);
    expect(plan.loadedPallets + deferred.palletCount).toBeGreaterThan(truck.palletCapacity);
  });

  it("beats a greedy largest-order-first planner", () => {
    const greedy = greedyPlan(ORDERS, truck);
    const optimal = bestPlan(ORDERS, truck)!;

    expect(greedy.loadedPallets).toBeLessThan(optimal.loadedPallets);
    expect(optimal.loadedPallets).toBe(70);
  });

  it("never exceeds truck capacity, whatever the capacity is", () => {
    for (const capacity of [20, 35, 47, 60, 70]) {
      const plan = bestPlan(ORDERS, { ...truck, palletCapacity: capacity });
      expect(plan!.loadedPallets).toBeLessThanOrEqual(capacity);
    }
  });

  it("takes every pallet of a selected order or none of them", () => {
    const plan = bestPlan(ORDERS, truck)!;
    const sum = plan.selected.reduce((total, order) => total + order.pallets.length, 0);

    expect(sum).toBe(plan.loadedPallets);
    for (const order of plan.selected) {
      expect(order.pallets).toHaveLength(order.palletCount);
    }
  });

  it("breaks a tie between equally full plans on priority", () => {
    const ranked = rankPlans(ORDERS, truck);
    const full = ranked.filter((plan) => plan.loadedPallets === 70);

    expect(full.length).toBeGreaterThan(1); // several combinations reach 70
    expect(full[0].priorityScore).toBeGreaterThan(full[1].priorityScore);
    expect(ids(full[0].selected)).toContain("ORD-1001"); // the highest-priority order
  });

  it("offers a genuinely different alternative combination", () => {
    const best = bestPlan(ORDERS, truck)!;
    const alternative = alternativePlan(ORDERS, truck)!;

    expect(ids(alternative.selected)).not.toEqual(ids(best.selected));
    expect(alternative.loadedPallets).toBeLessThanOrEqual(best.loadedPallets);
    expect(alternative.splitOrders).toBe(0);
  });

  it("ignores orders routed to another hub", () => {
    const other = { ...truck, destination: "Hub RUH-01" };
    expect(bestPlan(ORDERS, other)).toBeNull();
  });
});

describe("arranging the pallets inside the truck", () => {
  const plan = bestPlan(ORDERS, truck)!;
  const placed = arrangeLoad(plan, truck);

  it("gives each of the 70 pallets its own position", () => {
    expect(placed).toHaveLength(70);
    expect(new Set(placed.map((item) => item.position.code)).size).toBe(70);
    expect(new Set(placed.map((item) => item.pallet.id)).size).toBe(70);
  });

  it("uses rows A and B running from the nose to the door", () => {
    const positions = buildPositions(70);
    expect(positions).toHaveLength(70);
    expect(positions[0].code).toBe("A1");
    expect(positions[1].code).toBe("B1");
    expect(positions.at(-1)!.code).toBe("B35");
  });

  it("numbers loading 1..70 and unloading in reverse", () => {
    const loading = placed.map((item) => item.loadingSequence);
    expect(loading).toEqual([...Array(70)].map((_, i) => i + 1));

    const first = placed.find((item) => item.loadingSequence === 1)!;
    const last = placed.find((item) => item.loadingSequence === 70)!;
    expect(first.unloadingSequence).toBe(70);
    expect(last.unloadingSequence).toBe(1);
  });

  it("keeps every pallet of one order inside a single block", () => {
    for (const order of plan.selected) {
      const indexes = placed
        .filter((item) => item.order.id === order.id)
        .map((item) => item.loadingSequence)
        .sort((a, b) => a - b);

      expect(indexes).toHaveLength(order.palletCount);
      expect(indexes.at(-1)! - indexes[0]).toBe(order.palletCount - 1);
    }
  });

  it("passes every operational constraint", () => {
    const checks = validatePlan(plan, truck, placed);
    expect(checks.every((check) => check.status === "Passed")).toBe(true);
    expect(checks.find((c) => c.label === "Split-Order Check")!.detail).toContain("0 split");
  });

  it("keeps the load balanced across the trailer", () => {
    expect(weightBalance(placed, truck).balanced).toBe(true);
  });

  it("stays inside the weight capacity", () => {
    expect(plan.totalWeightKg).toBeLessThanOrEqual(truck.weightCapacityKg);
  });
});

describe("operational handling constraints", () => {
  const boxTrailer = TRUCKS[1]; // T-108, not refrigerated, not ventilated

  it("keeps a chilled order off a trailer with no reefer", () => {
    const plan = bestPlan(ORDERS, boxTrailer)!;
    const chilled = plan.selected.filter((order) => order.handling.temperature);
    expect(chilled).toHaveLength(0);
  });

  it("keeps a ventilated order off a closed box trailer", () => {
    const plan = bestPlan(ORDERS, boxTrailer)!;
    expect(plan.selected.filter((order) => order.handling.ventilation)).toHaveLength(0);
  });

  it("still loads those orders on the reefer curtainsider", () => {
    const plan = bestPlan(ORDERS, truck)!;
    expect(ids(plan.selected)).toContain("ORD-1003"); // chilled
    expect(ids(plan.selected)).toContain("ORD-1005"); // ventilated
  });

  it("reports temperature and handling separately", () => {
    const plan = bestPlan(ORDERS, truck)!;
    const checks = validatePlan(plan, truck, arrangeLoad(plan, truck));
    const temperature = checks.find((c) => c.label === "Temperature Requirements")!;
    const handling = checks.find((c) => c.label === "Handling Compatibility")!;

    expect(temperature.detail).toContain("2-8 °C");
    expect(handling.detail).toContain("fragile");
    expect(handling.detail).toContain("air flow");
  });

  it("recommends the truck that carries the most pallets", () => {
    expect(recommendTruck(ORDERS, TRUCKS)!.id).toBe("T-104");
  });
});

describe("axle loads", () => {
  const plan = bestPlan(ORDERS, truck)!;
  const placed = arrangeLoad(plan, truck);
  const load = axleLoads(placed, truck);

  it("splits the whole load between the kingpin and the bogie", () => {
    expect(load.kingpinKg + load.bogieKg).toBeCloseTo(plan.totalWeightKg, -1);
  });

  it("stays inside both legal limits", () => {
    expect(load.kingpinKg).toBeLessThanOrEqual(load.kingpinLimitKg);
    expect(load.bogieKg).toBeLessThanOrEqual(load.bogieLimitKg);
    expect(load.withinLimits).toBe(true);
  });

  it("puts more on the bogie when the load sits towards the door", () => {
    const rear = placed.filter((item) => item.position.index > 25);
    expect(axleLoads(rear, truck).bogieKg).toBeGreaterThan(
      axleLoads(rear, truck).kingpinKg,
    );
  });
});
