import { describe, expect, it } from "vitest";

import { TRUCK } from "../data/dataset";
import { updateOrder } from "../data/orderEdits";
import { arrangeLoad, axleLoads, packPlan, validatePlan, weightBalance } from "./arrangement";
import { completedOrders } from "./fixtures";
import { bestPlan } from "./optimizer";

const complete = completedOrders();
const plan = bestPlan(complete, TRUCK)!;
const placed = arrangeLoad(plan, TRUCK);

describe("arranging the load", () => {
  it("places every pallet of every selected order", () => {
    expect(placed).toHaveLength(27);
    for (const order of plan.selected) {
      const mine = placed.filter((item) => item.order.id === order.id);
      expect(mine).toHaveLength(order.palletCount);
    }
  });

  it("fills 11 rows from the headboard", () => {
    const pack = packPlan(plan, TRUCK);
    expect(pack.rows).toHaveLength(11);
    expect(pack.fits).toBe(true);
    expect(pack.rows[0].xStartMm).toBe(0);
  });

  it("gives every pallet a unique position", () => {
    const codes = placed.map((item) => item.position.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("loads nose to door, and unloads in reverse", () => {
    expect(placed[0].loadingSequence).toBe(1);
    expect(placed[0].unloadingSequence).toBe(27);
    expect(placed.at(-1)!.loadingSequence).toBe(27);
    expect(placed.at(-1)!.unloadingSequence).toBe(1);

    for (let i = 1; i < placed.length; i += 1) {
      expect(placed[i].position.xCenterMm).toBeGreaterThanOrEqual(
        placed[i - 1].position.xCenterMm,
      );
    }
  });

  it("keeps each order in one unbroken block", () => {
    for (const order of plan.selected) {
      const sequences = placed
        .filter((item) => item.order.id === order.id)
        .map((item) => item.loadingSequence);
      const span = Math.max(...sequences) - Math.min(...sequences) + 1;
      expect(span).toBe(sequences.length);
    }
  });

  it("keeps every pallet inside the trailer", () => {
    for (const item of placed) {
      const nose = item.position.xCenterMm - item.position.depthMm / 2;
      const door = item.position.xCenterMm + item.position.depthMm / 2;
      expect(nose).toBeGreaterThanOrEqual(0);
      expect(door).toBeLessThanOrEqual(TRUCK.innerLengthMm);
      expect(Math.abs(item.position.yCenterMm) + item.position.acrossMm / 2).toBeLessThanOrEqual(
        TRUCK.innerWidthMm / 2,
      );
    }
  });
});

describe("weight", () => {
  it("accounts for every kilogram once", () => {
    const balance = weightBalance(placed, TRUCK);
    expect(balance.frontKg + balance.rearKg).toBe(plan.totalWeightKg);
  });

  it("splits the load between the fifth wheel and the bogie", () => {
    const axles = axleLoads(placed, TRUCK);
    expect(axles.kingpinKg + axles.bogieKg).toBeCloseTo(plan.totalWeightKg, 0);
    expect(axles.withinLimits).toBe(true);
  });

  it("carries nothing on an empty trailer", () => {
    const axles = axleLoads([], TRUCK);
    expect(axles.kingpinKg).toBe(0);
    expect(axles.bogieKg).toBe(0);
  });
});

describe("validation", () => {
  const checks = validatePlan(plan, TRUCK, placed);

  it("passes every check for the recommended plan", () => {
    for (const check of checks) {
      expect(check.status, `${check.label}: ${check.detail}`).toBe("Passed");
    }
  });

  it("reports the floor actually used", () => {
    const fit = checks.find((c) => c.label === "Dimensional Fit")!;
    expect(fit.detail).toContain("11 rows");
    expect(fit.detail).toContain("12.91 m of 13.60 m");
  });

  it("offers a correction only when a check fails", () => {
    for (const check of checks) {
      expect(check.correction).toBeUndefined();
    }
  });

  it("fails the height check and says what to do about it", () => {
    const tall = updateOrder(complete, "ORD-1005", {
      groups: [
        { type: "C", count: 2, lengthMm: 1500, widthMm: 1150, heightMm: 2900, weightKg: 1180 },
      ],
    });
    const order = tall.find((o) => o.id === "ORD-1005")!;
    const forced = { ...plan, selected: [order], deferred: [] };
    const failing = validatePlan(forced, TRUCK, arrangeLoad(forced, TRUCK));
    const height = failing.find((c) => c.label === "Height Clearance")!;
    expect(height.status).toBe("Failed");
    expect(height.correction).toBeTruthy();
  });
});
