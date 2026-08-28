/**
 * Handing a shipment over to Flow.
 *
 * The customer route and the operations route are two different jobs done by
 * two different people, and this record is the seam between them: the moment
 * the declared pallet data stops being a draft and becomes the thing the dock
 * will plan and load.
 *
 * It is deliberately thin. The orders themselves are the shared data — a
 * submission only says which of them were handed over, when, and under what
 * reference the dock should ask about them.
 */

import type { CustomerOrder } from "./types";
import { orderCompletion } from "./types";

export interface Submission {
  /** SHP-4471-01 — what the customer quotes and the dock searches for */
  reference: string;
  orderIds: string[];
  orderCount: number;
  palletCount: number;
  at: number;
}

/** Orders whose data is complete enough to be planned. */
export const submittableOrders = (orders: CustomerOrder[]): CustomerOrder[] =>
  orders.filter((order) => orderCompletion(order).status !== "Incomplete");

/**
 * Everything the customer still has to close before the shipment can go.
 *
 * One line per order, short enough to read at a glance — the detail is on the
 * order itself.
 */
export function submissionBlockers(orders: CustomerOrder[]): string[] {
  return orders
    .map((order) => {
      const { status, issues } = orderCompletion(order);
      return status === "Incomplete" ? `${order.id} — ${issues.join(", ")}` : null;
    })
    .filter((line): line is string => line !== null);
}

export const canSubmit = (orders: CustomerOrder[]): boolean =>
  orders.length > 0 && submissionBlockers(orders).length === 0;

/**
 * @param sequence which submission this account is on, 1-based — kept as an
 * argument rather than read from a clock so a reference is reproducible
 */
export function buildSubmission(
  accountId: string,
  orders: CustomerOrder[],
  sequence = 1,
  at = Date.now(),
): Submission {
  const digits = accountId.replace(/\D/g, "") || "0000";

  return {
    reference: `SHP-${digits}-${String(sequence).padStart(2, "0")}`,
    orderIds: orders.map((order) => order.id),
    orderCount: orders.length,
    palletCount: orders.reduce((sum, order) => sum + order.palletCount, 0),
    at,
  };
}
