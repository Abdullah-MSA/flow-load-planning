import { describe, expect, it } from "vitest";

import { SUPERVISORS, TRUCK, findForeignPallet, findSupervisor } from "../data/dataset";
import { updateOrder } from "../data/orderEdits";
import { arrangeLoad, loadSequenceCheck, planReadiness } from "./arrangement";
import { completedOrders } from "./fixtures";
import { bestPlan } from "./optimizer";
import {
  isAuthorisedOverride,
  manualConfirmations,
  verificationSummary,
  type ScanEvent,
} from "./verification";

const complete = completedOrders();
const plan = bestPlan(complete, TRUCK)!;
const placed = arrangeLoad(plan, TRUCK);

const scan = (item: (typeof placed)[number]): ScanEvent => ({
  expectedId: item.pallet.id,
  scannedId: item.pallet.id,
  result: "verified",
  sequence: item.loadingSequence,
  at: item.loadingSequence,
});

/**
 * Physical loading is gated on the plan, not on the loader noticing.
 */
describe("before a loader is sent out", () => {
  it("validates the recommended plan for this shipment", () => {
    const readiness = planReadiness(plan, TRUCK, placed);
    expect(readiness.failed).toEqual([]);
    expect(readiness.validated).toBe(true);
  });

  it("covers every constraint the dock depends on", () => {
    const labels = planReadiness(plan, TRUCK, placed).checks.map((check) => check.label);
    for (const required of [
      "Dimensional Fit",
      "Height Clearance",
      "Weight Capacity",
      "Weight Distribution",
      "Split-Order Check",
      "Load Sequence",
    ]) {
      expect(labels).toContain(required);
    }
  });

  it("refuses a plan whose load runs out of row order", () => {
    const scrambled = [placed[placed.length - 1], ...placed.slice(0, -1)];
    expect(loadSequenceCheck(scrambled).status).toBe("Failed");
  });

  it("refuses a plan with a gap in the sequence", () => {
    const gapped = placed.map((item, index) =>
      index === 3 ? { ...item, loadingSequence: item.loadingSequence + 40 } : item,
    );
    expect(loadSequenceCheck(gapped).status).toBe("Failed");
  });

  it("refuses an empty load", () => {
    expect(loadSequenceCheck([]).status).toBe("Failed");
  });

  it("blocks the plan when the trailer cannot carry the weight", () => {
    const heavy = { ...TRUCK, weightCapacityKg: 4000 };
    const readiness = planReadiness(plan, heavy, placed);
    expect(readiness.validated).toBe(false);
    expect(readiness.failed.map((check) => check.label)).toContain("Weight Capacity");
  });
});

/**
 * A whole order is deferred rather than cut in half — the reason the engine
 * exists, and the scenario the summary has to be able to show.
 */
describe("deferring a whole order", () => {
  const crowded = updateOrder(complete, "ORD-1005", {
    groups: [
      { type: "C", count: 4, lengthMm: 1500, widthMm: 1150, heightMm: 1900, weightKg: 1180 },
    ],
  });
  const crowdedPlan = bestPlan(crowded, TRUCK)!;

  it("reports four complete orders, one deferred, and no splits", () => {
    expect(crowdedPlan.selected).toHaveLength(4);
    expect(crowdedPlan.deferred.map((order) => order.id)).toEqual(["ORD-1005"]);
    expect(crowdedPlan.splitOrders).toBe(0);
  });

  it("still validates, because deferring is the correct answer and not a fault", () => {
    const crowdedPlaced = arrangeLoad(crowdedPlan, TRUCK);
    expect(planReadiness(crowdedPlan, TRUCK, crowdedPlaced).validated).toBe(true);
  });
});

/**
 * The override is a control, not a formality.
 */
describe("manual verification", () => {
  const first = placed[0];

  const authorised: ScanEvent = {
    expectedId: first.pallet.id,
    scannedId: first.pallet.id,
    result: "manual",
    sequence: first.loadingSequence,
    at: 1,
    orderId: first.order.id,
    truckId: TRUCK.id,
    supervisor: "SUP-207 R. Haddad",
    reason: "Damaged label",
  };

  it("accepts only a PIN that belongs to a supervisor", () => {
    expect(findSupervisor(SUPERVISORS[0].pin)?.id).toBe("SUP-207");
    expect(findSupervisor("0000")).toBeUndefined();
    expect(findSupervisor("")).toBeUndefined();
  });

  it("logs the pallet, order, truck, supervisor, reason and time", () => {
    const log = manualConfirmations([authorised]);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      expectedId: first.pallet.id,
      orderId: first.order.id,
      truckId: TRUCK.id,
      supervisor: "SUP-207 R. Haddad",
      reason: "Damaged label",
    });
    expect(log[0].at).toBeGreaterThan(0);
  });

  it("counts as manually verified, never as a scan", () => {
    const rest = placed.slice(1).map(scan);
    const summary = verificationSummary([authorised, ...rest], placed);

    expect(summary.manual).toBe(1);
    expect(summary.scanned).toBe(placed.length - 1);
    expect(summary.confirmed).toBe(placed.length);
    expect(summary.outstanding).toBe(0);
    expect(summary.complete).toBe(true);
  });

  it("rejects an override taken without a supervisor or a reason", () => {
    expect(isAuthorisedOverride(authorised)).toBe(true);
    expect(isAuthorisedOverride({ ...authorised, supervisor: undefined })).toBe(false);
    expect(isAuthorisedOverride({ ...authorised, reason: undefined })).toBe(false);

    const summary = verificationSummary(
      [{ ...authorised, reason: undefined }],
      placed,
    );
    expect(summary.unauthorisedOverrides).toBe(1);
  });

  it("leaves an ordinary scan out of the override count", () => {
    const summary = verificationSummary(placed.map(scan), placed);
    expect(summary.manual).toBe(0);
    expect(summary.unauthorisedOverrides).toBe(0);
  });
});

/**
 * A wrong pallet has to be traceable to the plan it does belong to — "wrong
 * pallet" on its own sends nobody anywhere.
 */
describe("a pallet from another load", () => {
  it("names the plan and truck A31 should be on", () => {
    const foreign = findForeignPallet("A31");
    expect(foreign).toMatchObject({ planId: "LP-108", truckId: "T-08" });
  });

  it("is never one of the pallets on this plan", () => {
    const ours = new Set(placed.map((item) => item.pallet.id));
    expect(ours.has("A31")).toBe(false);
  });

  it("is recorded as a mismatch and loads nothing", () => {
    const mismatch: ScanEvent = {
      expectedId: placed[0].pallet.id,
      scannedId: "A31",
      result: "mismatch",
      sequence: 1,
      at: 1,
    };
    const summary = verificationSummary([mismatch], placed);

    expect(summary.confirmed).toBe(0);
    expect(summary.rejected).toBe(1);
    expect(summary.outstanding).toBe(placed.length);
  });
});
