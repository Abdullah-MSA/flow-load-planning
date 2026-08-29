import { describe, expect, it } from "vitest";

import { ORDERS, TRUCK } from "../data/dataset";
import { updateOrder } from "../data/orderEdits";
import { arrangeLoad } from "./arrangement";
import { deriveTruck, fitProblem, fleetOrderCount, fleetPalletCount, planFleet } from "./fleet";
import { completedOrders } from "./fixtures";

const complete = completedOrders();

/**
 * A shipment that does not fit one trailer gets a second one — it does not get
 * told no. Only a fault in the order itself keeps it off a truck.
 */
describe("the second trailer", () => {
  it("names it after the next number in the fleet, keeping the spec", () => {
    const second = deriveTruck(TRUCK, 1);
    expect(second.id).toBe("T-05");
    expect(second.innerLengthMm).toBe(TRUCK.innerLengthMm);
    expect(second.innerWidthMm).toBe(TRUCK.innerWidthMm);
    expect(second.innerHeightMm).toBe(TRUCK.innerHeightMm);
    expect(second.destination).toBe(TRUCK.destination);
    expect(second.refrigerated).toBe(TRUCK.refrigerated);
  });

  it("uses one trailer when one trailer is enough", () => {
    const fleet = planFleet(complete, TRUCK);
    expect(fleet.loads).toHaveLength(1);
    expect(fleet.loads[0].truck.id).toBe(TRUCK.id);
    expect(fleet.unassigned).toEqual([]);
    expect(fleetPalletCount(fleet)).toBe(27);
    expect(fleetOrderCount(fleet)).toBe(5);
  });
});

describe("a shipment too big for one trailer", () => {
  // four oversized crates no longer fit alongside the rest
  const crowded = updateOrder(complete, "ORD-1005", {
    groups: [
      { type: "C", count: 4, lengthMm: 1500, widthMm: 1150, heightMm: 1900, weightKg: 1180 },
    ],
  });
  const fleet = planFleet(crowded, TRUCK);

  it("opens a second trailer rather than leaving the order behind", () => {
    expect(fleet.loads).toHaveLength(2);
    expect(fleet.loads[0].truck.id).toBe("T-04");
    expect(fleet.loads[1].truck.id).toBe("T-05");
  });

  it("puts the order truck one turned down onto truck two, whole", () => {
    const second = fleet.loads[1].plan;
    expect(second.selected.map((order) => order.id)).toEqual(["ORD-1005"]);
    expect(second.loadedPallets).toBe(4);
    expect(second.splitOrders).toBe(0);
  });

  it("leaves nothing unassigned when a trailer could take it", () => {
    expect(fleet.unassigned).toEqual([]);
  });

  it("carries every order across the two trailers, none split", () => {
    expect(fleetOrderCount(fleet)).toBe(5);
    expect(fleetPalletCount(fleet)).toBe(29);

    const carried = fleet.loads.flatMap((load) => load.plan.selected.map((o) => o.id));
    expect(new Set(carried).size).toBe(carried.length);
    for (const load of fleet.loads) {
      expect(load.plan.splitOrders).toBe(0);
    }
  });

  it("gives each trailer its own arrangeable load", () => {
    for (const load of fleet.loads) {
      const placed = arrangeLoad(load.plan, load.truck);
      expect(placed).toHaveLength(load.plan.loadedPallets);
      expect(placed.every((item) => item.position.xCenterMm > 0)).toBe(true);
    }
  });
});

/**
 * Unassigned has to mean "there is something wrong with this order", never
 * "the first truck filled up".
 */
describe("what stays behind, and why", () => {
  it("holds back an order whose paperwork is unfinished", () => {
    const fleet = planFleet(ORDERS, TRUCK);
    const held = fleet.unassigned.find((item) => item.order.id === "ORD-1005");
    expect(held?.reason).toBe("Shipment data incomplete");
  });

  it("holds back a pallet no trailer of this type could take", () => {
    const tall = updateOrder(complete, "ORD-1005", {
      groups: [
        { type: "C", count: 2, lengthMm: 1500, widthMm: 1150, heightMm: 2900, weightKg: 1180 },
      ],
    });
    const fleet = planFleet(tall, TRUCK);
    const held = fleet.unassigned.find((item) => item.order.id === "ORD-1005");
    expect(held).toBeDefined();
    expect(held!.reason).toContain("too tall");
  });

  it("holds back an order routed to another hub", () => {
    const elsewhere = complete.map((order) =>
      order.id === "ORD-1003" ? { ...order, destination: "Hub RUH-01" } : order,
    );
    const fleet = planFleet(elsewhere, TRUCK);
    const held = fleet.unassigned.find((item) => item.order.id === "ORD-1003");
    expect(held?.reason).toContain("Hub RUH-01");
  });

  it("holds back an order the trailer cannot keep cold", () => {
    const box = { ...TRUCK, refrigerated: false, ventilated: false };
    const fleet = planFleet(complete, box);
    const reasons = fleet.unassigned.map((item) => item.reason);
    expect(reasons).toContain("Needs a refrigerated trailer");
  });

  it("names a real fault rather than a shortage of space", () => {
    for (const { reason } of planFleet(ORDERS, TRUCK).unassigned) {
      expect(reason).not.toContain("No room left");
    }
  });

  it("stops at two trailers rather than opening a third", () => {
    // eleven oversized crates need more floor than two trailers have
    const huge = updateOrder(complete, "ORD-1005", {
      groups: [
        { type: "C", count: 11, lengthMm: 2400, widthMm: 1200, heightMm: 1900, weightKg: 900 },
      ],
    });
    const fleet = planFleet(huge, TRUCK);
    expect(fleet.loads.length).toBeLessThanOrEqual(2);
  });

  it("passes a healthy order with no complaint", () => {
    for (const order of complete) {
      expect(fitProblem(order, TRUCK)).toBeNull();
    }
  });
});
