import { describe, expect, it } from "vitest";

import { ORDERS, TRUCK } from "../data/dataset";
import { updateOrder } from "../data/orderEdits";
import type { Truck } from "../data/types";
import { orderCompletion } from "../data/types";
import { completedOrders } from "./fixtures";
import {
  alternativePlan,
  bestPlan,
  eligibleOrders,
  greedyPlan,
  orderFootprint,
  rankPlans,
  recommendTruck,
} from "./optimizer";

const complete = completedOrders();

describe("the shipment as shipped", () => {
  it("arrives with the custom-pallet order still to finish, and nothing else", () => {
    const incomplete = ORDERS.filter(
      (order) => orderCompletion(order).status === "Incomplete",
    );
    expect(incomplete.map((order) => order.id)).toEqual(["ORD-1005"]);

    // a C pallet is whatever the customer built — nothing can be looked up
    expect(orderCompletion(ORDERS[4]).issues).toContain("Custom pallet data incomplete");
    expect(orderCompletion(ORDERS[4]).issues).toContain("Dimensions required");
    expect(orderCompletion(ORDERS[4]).issues).toContain("Weight required");
  });

  it("is fully declared once the account screen is done", () => {
    for (const order of complete) {
      expect(orderCompletion(order).status).toBe("Validated");
    }
  });

  it("numbers pallets across the whole shipment with the type in front", () => {
    const ids = complete.flatMap((order) => order.pallets.map((p) => p.id));
    expect(ids.slice(0, 3)).toEqual(["E01", "E02", "E03"]);
    expect(ids).toContain("A16");
    expect(ids).toContain("C26");
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("planning the load", () => {
  const plan = bestPlan(complete, TRUCK)!;

  it("carries all five complete orders", () => {
    expect(plan.selected).toHaveLength(5);
    expect(plan.deferred).toHaveLength(0);
  });

  it("carries 27 pallets", () => {
    expect(plan.loadedPallets).toBe(27);
  });

  it("uses 12.91 m of the 13.60 m floor", () => {
    expect(plan.usedLengthMm).toBe(12910);
    expect(plan.remainingLengthMm).toBe(690);
  });

  it("covers 89.6% of the floor area", () => {
    expect(plan.utilization).toBe(89.6);
  });

  it("weighs 19 560 kg, inside the 24 000 kg limit", () => {
    expect(plan.totalWeightKg).toBe(19560);
    expect(plan.totalWeightKg).toBeLessThanOrEqual(TRUCK.weightCapacityKg);
  });

  it("never splits an order", () => {
    expect(plan.splitOrders).toBe(0);
    for (const candidate of rankPlans(complete, TRUCK)) {
      expect(candidate.splitOrders).toBe(0);
    }
  });

  it("lays the deepest order down first, so each order is one block", () => {
    const depths = plan.selected.map(
      (order) => orderFootprint(order, TRUCK)!.depthMm,
    );
    expect(depths).toEqual([...depths].sort((a, b) => b - a));
  });

  it("keeps every ranked plan inside the trailer", () => {
    for (const candidate of rankPlans(complete, TRUCK)) {
      expect(candidate.usedLengthMm).toBeLessThanOrEqual(TRUCK.innerLengthMm);
      expect(candidate.totalWeightKg).toBeLessThanOrEqual(TRUCK.weightCapacityKg);
    }
  });
});

describe("orders that are not ready to plan", () => {
  it("ignores orders the customer has not finished declaring", () => {
    // ORD-1005's custom crates are undeclared, so they cannot be planned;
    // everything else on the shipment can be
    const plan = bestPlan(ORDERS, TRUCK)!;
    expect(plan.selected.map((o) => o.id)).not.toContain("ORD-1005");
    expect(plan.deferred.map((o) => o.id)).toContain("ORD-1005");
    expect(plan.selected).toHaveLength(4);
    expect(plan.loadedPallets).toBe(25);
  });

  it("leaves a chilled order behind when the trailer has no reefer", () => {
    const box: Truck = {
      ...TRUCK,
      id: "T-09",
      type: "Box trailer",
      refrigerated: false,
      ventilated: false,
    };
    const ids = eligibleOrders(complete, box).map((item) => item.order.id);
    expect(ids).not.toContain("ORD-1003"); // 2-8 °C
    expect(ids).not.toContain("ORD-1004"); // needs air flow
  });

  it("ignores orders routed to another hub", () => {
    const elsewhere: Truck = { ...TRUCK, destination: "Hub RUH-01" };
    expect(eligibleOrders(complete, elsewhere)).toHaveLength(0);
    expect(bestPlan(complete, elsewhere)).toBeNull();
  });

  it("refuses an order too tall for the trailer", () => {
    const tall = updateOrder(complete, "ORD-1005", {
      groups: [
        { type: "C", count: 2, lengthMm: 1500, widthMm: 1150, heightMm: 2900, weightKg: 1180 },
      ],
    });
    expect(eligibleOrders(tall, TRUCK).map((i) => i.order.id)).not.toContain("ORD-1005");
  });
});

describe("deferring rather than splitting", () => {
  const crowded = updateOrder(complete, "ORD-1005", {
    groups: [
      { type: "C", count: 4, lengthMm: 1500, widthMm: 1150, heightMm: 1900, weightKg: 1180 },
    ],
  });
  const plan = bestPlan(crowded, TRUCK)!;

  it("defers the whole order rather than loading part of it", () => {
    expect(plan.deferred.map((o) => o.id)).toEqual(["ORD-1005"]);
    expect(plan.selected).toHaveLength(4);
    expect(plan.loadedPallets).toBe(25);
  });

  it("keeps the higher-priority order when two combinations carry the same count", () => {
    // dropping ORD-1003 also carries 25 pallets, but scores lower on priority
    expect(plan.selected.map((o) => o.id)).toContain("ORD-1003");
  });

  it("still fits", () => {
    expect(plan.usedLengthMm).toBeLessThanOrEqual(TRUCK.innerLengthMm);
  });
});

describe("alternatives", () => {
  it("offers a genuinely different set of orders", () => {
    const best = bestPlan(complete, TRUCK)!;
    const next = alternativePlan(complete, TRUCK)!;
    expect(next.selected.map((o) => o.id).sort()).not.toEqual(
      best.selected.map((o) => o.id).sort(),
    );
  });

  it("never beats the optimised plan on pallets carried", () => {
    const best = bestPlan(complete, TRUCK)!;
    expect(greedyPlan(complete, TRUCK).loadedPallets).toBeLessThanOrEqual(best.loadedPallets);
  });
});

describe("choosing a truck", () => {
  it("puts forward the trailer that carries the most", () => {
    expect(recommendTruck(complete, [TRUCK])?.id).toBe("T-04");
  });

  it("has nothing to recommend when no truck serves the hub", () => {
    const elsewhere: Truck = { ...TRUCK, id: "T-77", destination: "Hub RUH-01" };
    expect(recommendTruck(complete, [elsewhere])).toBeNull();
  });
});
