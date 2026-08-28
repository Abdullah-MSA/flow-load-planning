import { describe, expect, it } from "vitest";

import { ACCOUNT, ORDERS } from "./dataset";
import { completedOrders } from "../engine/fixtures";
import { draftFromOrder, updateOrder } from "./orderEdits";
import {
  buildSubmission,
  canSubmit,
  submissionBlockers,
  submittableOrders,
} from "./submission";
import { orderCompletion } from "./types";

/**
 * The seam between the two routes.
 *
 * The customer cannot hand over a shipment whose paperwork is unfinished, and
 * what they do hand over has to be exactly what the dock later plans — so these
 * tests check the gate and the count, not the wording of the screen.
 */
describe("handing the shipment to Flow", () => {
  it("blocks submission while the custom pallets are undeclared", () => {
    expect(canSubmit(ORDERS)).toBe(false);

    const blockers = submissionBlockers(ORDERS);
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toContain("ORD-1005");
    expect(blockers[0]).toContain("Custom pallet data incomplete");
  });

  it("names dimensions and weight as the two things still missing", () => {
    const issues = orderCompletion(ORDERS[4]).issues;
    expect(issues).toContain("Dimensions required");
    expect(issues).toContain("Weight required");
  });

  it("still blocks when only the width has been typed in", () => {
    const half = draftFromOrder(ORDERS[4]);
    half.groups[0] = { ...half.groups[0], widthMm: 1150 };
    expect(canSubmit(updateOrder(ORDERS, "ORD-1005", half))).toBe(false);
  });

  it("releases once every order is declared", () => {
    const complete = completedOrders();
    expect(canSubmit(complete)).toBe(true);
    expect(submissionBlockers(complete)).toHaveLength(0);
    expect(submittableOrders(complete)).toHaveLength(5);
  });

  it("counts the orders and pallets that were actually handed over", () => {
    const complete = completedOrders();
    const submission = buildSubmission(ACCOUNT.id, submittableOrders(complete), 1, 0);

    expect(submission.reference).toBe("SHP-4471-01");
    expect(submission.orderCount).toBe(5);
    expect(submission.palletCount).toBe(27);
    expect(submission.orderIds).toContain("ORD-1005");
  });

  it("gives each submission from an account its own reference", () => {
    const complete = submittableOrders(completedOrders());
    expect(buildSubmission(ACCOUNT.id, complete, 2, 0).reference).toBe("SHP-4471-02");
  });

  it("leaves an undeclared order out of the handover rather than sending it half-known", () => {
    const submission = buildSubmission(ACCOUNT.id, submittableOrders(ORDERS), 1, 0);
    expect(submission.orderIds).not.toContain("ORD-1005");
    expect(submission.orderCount).toBe(4);
  });
});

describe("the account the shipment belongs to", () => {
  it("is the steel transport company, not a placeholder", () => {
    expect(ACCOUNT.company).toBe("Al Saif Steel Transport");
    expect(ACCOUNT.contact).toBe("Abdullah Saif");
    expect(ACCOUNT.activity).toBe("Steel and iron transportation");
    expect(ACCOUNT.id).toBe("ACC-4471");
  });
});
