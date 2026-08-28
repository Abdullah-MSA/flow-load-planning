/**
 * The shipment as it stands once the customer has finished the account screen.
 *
 * Imported only by tests, so it never reaches the bundle: ORD-1004's weights
 * declared at 640 kg a pallet, and ORD-1005's two custom crates measured at
 * 1500 x 1150 x 1900 and 1180 kg.
 */

import { ORDERS } from "../data/dataset";
import { draftFromOrder, updateOrder } from "../data/orderEdits";
import type { CustomerOrder } from "../data/types";

export function completedOrders(): CustomerOrder[] {
  let orders = ORDERS;

  const weights = draftFromOrder(orders[3]);
  weights.groups[0].weightKg = 640;
  orders = updateOrder(orders, "ORD-1004", weights);

  const crates = draftFromOrder(orders[4]);
  crates.groups[0] = {
    ...crates.groups[0],
    lengthMm: 1500,
    widthMm: 1150,
    heightMm: 1900,
    weightKg: 1180,
  };
  return updateOrder(orders, "ORD-1005", crates);
}
