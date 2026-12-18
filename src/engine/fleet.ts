/**
 * Filling more than one trailer.
 *
 * The planner answers one question — which complete orders fit on *this*
 * truck — and it answers it well. What it cannot say is what to do with the
 * orders it turned down, and until now the answer was "nothing": they sat in
 * `deferred` because truck one was full, which is a scheduling outcome dressed
 * up as a refusal.
 *
 * So this module runs the same planner twice. Truck one is filled exactly as
 * before; whatever is left and could travel is put on a second trailer of the
 * same specification. Nothing here changes how a load is packed, sequenced or
 * drawn — it only decides which truck a given order is packed onto.
 *
 * An order is only ever left unassigned for a reason of its own: its paperwork
 * is unfinished, it will not physically go on a trailer of this type, or the
 * two trucks are genuinely full.
 */

import type { CustomerOrder, Truck } from "../data/types";
import { orderCompletion, truckStops, truckSuitsOrder } from "../data/types";
import { bestPlan, eligibleOrders, orderFootprint, type PlanCandidate } from "./optimizer";

/** How many trailers a shipment may be spread over. */
export const MAX_TRUCKS = 2;

export interface TruckLoad {
  truck: Truck;
  plan: PlanCandidate;
}

export interface UnassignedOrder {
  order: CustomerOrder;
  reason: string;
}

export interface FleetPlan {
  /** One entry per trailer that carries something, in loading order */
  loads: TruckLoad[];
  /** Orders that could not travel, each with why */
  unassigned: UnassignedOrder[];
}

/**
 * The next trailer in the yard.
 *
 * Same specification as the one already booked — a second truck for the same
 * shipment to the same hub is the same kind of truck — with the next number in
 * the fleet. Cloning the spec rather than picking another record out of the
 * yard keeps the geometry identical, which is what lets the twin draw it with
 * the code that already exists.
 */
export function deriveTruck(truck: Truck, index: number): Truck {
  const digits = truck.id.replace(/\D/g, "");
  const width = digits.length || 2;
  const next = String(Number(digits) + index).padStart(width, "0");

  return { ...truck, id: truck.id.replace(/\d+/, next) };
}

/**
 * Why this order will not go on a trailer of this type, whatever the load.
 *
 * Distinguishes a fault in the order from a shortage of space: the first is
 * the customer's to fix, the second is the planner's.
 */
export function fitProblem(order: CustomerOrder, truck: Truck): string | null {
  if (orderCompletion(order).status === "Incomplete") {
    return "Shipment data incomplete";
  }
  if (!truckStops(truck).includes(order.destination)) {
    return `Routed to ${order.destination}, not ${truck.destination}`;
  }
  if (!truckSuitsOrder(truck, order)) {
    return order.handling.temperature
      ? "Needs a refrigerated trailer"
      : "Needs a ventilated trailer";
  }

  const footprint = orderFootprint(order, truck);
  if (!footprint) return "A pallet is too tall or too wide for this trailer";
  if (footprint.depthMm > truck.innerLengthMm) {
    return "Longer than the trailer floor, even on its own";
  }
  if (footprint.weightKg > truck.weightCapacityKg) {
    return "Heavier than the trailer can carry, even on its own";
  }

  return null;
}

/**
 * Plan the shipment across up to `maxTrucks` trailers.
 *
 * Each pass is the existing optimiser on the orders nobody has taken yet, so
 * every truck is filled by the same rules — whole orders only, never split.
 */
export function planFleet(
  orders: CustomerOrder[],
  truck: Truck,
  maxTrucks: number = MAX_TRUCKS,
): FleetPlan {
  const loads: TruckLoad[] = [];
  let remaining = orders;

  for (let index = 0; index < maxTrucks; index += 1) {
    if (remaining.length === 0) break;

    const current = index === 0 ? truck : deriveTruck(truck, index);

    // nothing left that this trailer could take at all — a third pass would
    // turn up the same answer
    if (eligibleOrders(remaining, current).length === 0) break;

    const plan = bestPlan(remaining, current);
    if (!plan || plan.selected.length === 0) break;

    loads.push({ truck: current, plan });

    const taken = new Set(plan.selected.map((order) => order.id));
    remaining = remaining.filter((order) => !taken.has(order.id));
  }

  const unassigned = remaining.map((order) => ({
    order,
    reason:
      fitProblem(order, truck) ??
      `No room left on ${loads.length} trailer${loads.length === 1 ? "" : "s"}`,
  }));

  return { loads, unassigned };
}

/** Every pallet the shipment will actually move, across all trailers. */
export const fleetPalletCount = (fleet: FleetPlan): number =>
  fleet.loads.reduce((sum, load) => sum + load.plan.loadedPallets, 0);

/** Every complete order the shipment will actually move. */
export const fleetOrderCount = (fleet: FleetPlan): number =>
  fleet.loads.reduce((sum, load) => sum + load.plan.selected.length, 0);
