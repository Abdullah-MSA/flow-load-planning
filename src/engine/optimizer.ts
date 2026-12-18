/**
 * Load-plan optimisation engine.
 *
 * The question it answers: which complete customer orders travel on this
 * trailer?
 *
 * Pallets are not free to pick one by one. A customer order is spread across
 * several pallets, and taking some while leaving the rest splits the order
 * across two trucks — the pallets that arrive first then sit at the hub waiting
 * for the rest. So the choice is made over whole orders: an order contributes
 * all of its pallets or none of them.
 *
 * What changed with real geometry is the currency. Capacity used to be a count
 * of identical slots; it is now millimetres of floor. An order of nine Euro
 * pallets needs three rows and 3 690 mm; four American pallets need two rows and
 * 2 092 mm. Because an order never shares a row with another order, the floor it
 * needs is the same wherever it is placed in the sequence — which means a load
 * is still a sum, and the subset search below still works.
 *
 * The search is exhaustive. For a planning batch this size that is exact and
 * instant, and it hands back ranked alternatives for free.
 */

import type { CustomerOrder, MeasuredPallet, PlacedPallet, Truck } from "../data/types";
import { isMeasured, isPlannable, truckSuitsOrder } from "../data/types";
import { floorAreaMm2, groupPallets, orderDepthMm } from "./geometry";

export interface PlanCandidate {
  /** Complete orders selected for the truck */
  selected: CustomerOrder[];
  /** Complete orders left for a future load plan */
  deferred: CustomerOrder[];
  /** Pallets on board */
  loadedPallets: number;
  /** Floor length the load consumes */
  usedLengthMm: number;
  /** Floor length still free behind the last row */
  remainingLengthMm: number;
  /** Floor area covered by pallet footprints */
  usedAreaMm2: number;
  /** Share of the trailer floor covered, as a percentage */
  utilization: number;
  totalWeightKg: number;
  /** Always 0 — an order is never partially loaded */
  splitOrders: number;
  /** Priority + deadline score, used only to rank equally full plans */
  priorityScore: number;
  /**
   * A layout planned elsewhere (the FLOW engine, with stacking). When present
   * it is the arrangement: nothing re-packs it.
   */
  layout?: { placed: PlacedPallet[]; rows: number };
}

const PRIORITY_WEIGHT: Record<CustomerOrder["priority"], number> = {
  High: 3,
  Medium: 2,
  Standard: 1,
};

/** Earlier dispatch deadlines rank slightly higher, well below priority */
const deadlineWeight = (order: CustomerOrder): number =>
  order.dispatchDeadline.startsWith("Today") ? 0.5 : 0;

export const orderScore = (order: CustomerOrder): number =>
  PRIORITY_WEIGHT[order.priority] + deadlineWeight(order);

export const totalWeight = (orders: CustomerOrder[]): number =>
  orders.reduce(
    (sum, order) =>
      sum + order.pallets.reduce((inner, pallet) => inner + (pallet.weightKg ?? 0), 0),
    0,
  );

/** Enumerating subsets is exact and fast for a planning batch of this size. */
const MAX_ENUMERABLE_ORDERS = 22;

/** Every pallet of an order, once they all carry measurements. */
export function measuredPallets(order: CustomerOrder): MeasuredPallet[] | null {
  const measured = order.pallets.filter(isMeasured);
  return measured.length === order.pallets.length ? measured : null;
}

/** What one order costs the trailer, on its own. */
export interface OrderFootprint {
  order: CustomerOrder;
  pallets: MeasuredPallet[];
  depthMm: number;
  areaMm2: number;
  weightKg: number;
}

export function orderFootprint(order: CustomerOrder, truck: Truck): OrderFootprint | null {
  const pallets = measuredPallets(order);
  if (!pallets) return null;

  if (pallets.some((pallet) => pallet.heightMm > truck.innerHeightMm)) return null;

  const depthMm = orderDepthMm(groupPallets(order.id, pallets), truck.innerWidthMm);
  if (depthMm === null) return null;

  return {
    order,
    pallets,
    depthMm,
    areaMm2: pallets.reduce(
      (sum, pallet) => sum + pallet.footprintMm.lengthMm * pallet.footprintMm.widthMm,
      0,
    ),
    weightKg: pallets.reduce((sum, pallet) => sum + pallet.weightKg, 0),
  };
}

/**
 * Orders this truck could carry at all: ready, measured, routed to the same
 * hub, needing nothing the trailer cannot provide, and small enough to fit on
 * their own.
 */
export function eligibleOrders(orders: CustomerOrder[], truck: Truck): OrderFootprint[] {
  return orders
    .filter(
      (order) =>
        order.readiness === "Ready" &&
        isPlannable(order) &&
        order.destination === truck.destination &&
        truckSuitsOrder(truck, order),
    )
    .map((order) => orderFootprint(order, truck))
    .filter((footprint): footprint is OrderFootprint => footprint !== null)
    .filter(
      (footprint) =>
        footprint.depthMm <= truck.innerLengthMm &&
        footprint.weightKg <= truck.weightCapacityKg,
    );
}

function buildCandidate(
  chosen: OrderFootprint[],
  all: CustomerOrder[],
  truck: Truck,
): PlanCandidate {
  const chosenIds = new Set(chosen.map((item) => item.order.id));
  const usedLengthMm = chosen.reduce((sum, item) => sum + item.depthMm, 0);
  const usedAreaMm2 = chosen.reduce((sum, item) => sum + item.areaMm2, 0);
  const loadedPallets = chosen.reduce((sum, item) => sum + item.pallets.length, 0);

  return {
    // largest first, so each order lands as one contiguous block at the nose
    selected: chosen
      .slice()
      .sort((a, b) => b.depthMm - a.depthMm || a.order.id.localeCompare(b.order.id))
      .map((item) => item.order),
    deferred: all.filter((order) => !chosenIds.has(order.id)),
    loadedPallets,
    usedLengthMm,
    remainingLengthMm: truck.innerLengthMm - usedLengthMm,
    usedAreaMm2,
    utilization: Math.round((usedAreaMm2 / floorAreaMm2(truck)) * 1000) / 10,
    totalWeightKg: chosen.reduce((sum, item) => sum + item.weightKg, 0),
    splitOrders: 0,
    priorityScore:
      Math.round(chosen.reduce((sum, item) => sum + orderScore(item.order), 0) * 10) / 10,
  };
}

/**
 * Rank every valid combination of complete orders.
 *
 * Ordering: most pallets carried, then the highest-priority combination, then
 * the one that covers the most floor, then the one that needs fewer orders to
 * get there. Priority sits above floor coverage on purpose — a chilled order
 * due at 14:00 outranks squeezing another square metre out of the deck.
 */
export function rankPlans(orders: CustomerOrder[], truck: Truck): PlanCandidate[] {
  const eligible = eligibleOrders(orders, truck);

  if (eligible.length === 0) return [];
  if (eligible.length > MAX_ENUMERABLE_ORDERS) {
    throw new Error(
      `Too many orders to enumerate exactly (${eligible.length} > ${MAX_ENUMERABLE_ORDERS}).`,
    );
  }

  const candidates: PlanCandidate[] = [];
  const combinations = 1 << eligible.length;

  for (let mask = 1; mask < combinations; mask += 1) {
    const chosen: OrderFootprint[] = [];
    let depth = 0;
    let weight = 0;
    let overflowed = false;

    for (let i = 0; i < eligible.length; i += 1) {
      if (!(mask & (1 << i))) continue;

      depth += eligible[i].depthMm;
      weight += eligible[i].weightKg;
      if (depth > truck.innerLengthMm || weight > truck.weightCapacityKg) {
        overflowed = true;
        break;
      }
      chosen.push(eligible[i]);
    }

    if (overflowed) continue;
    candidates.push(buildCandidate(chosen, orders, truck));
  }

  candidates.sort(
    (a, b) =>
      b.loadedPallets - a.loadedPallets ||
      b.priorityScore - a.priorityScore ||
      b.usedAreaMm2 - a.usedAreaMm2 ||
      a.selected.length - b.selected.length,
  );

  return candidates;
}

/** The plan the AI recommends. */
export function bestPlan(orders: CustomerOrder[], truck: Truck): PlanCandidate | null {
  return rankPlans(orders, truck)[0] ?? null;
}

/**
 * The next distinct combination, kept for planners who want to see what the
 * engine turned down. "Distinct" means a different set of orders, not a
 * different ordering.
 */
export function alternativePlan(
  orders: CustomerOrder[],
  truck: Truck,
): PlanCandidate | null {
  const ranked = rankPlans(orders, truck);
  if (ranked.length < 2) return null;

  const bestIds = ranked[0].selected.map((order) => order.id).sort().join(",");
  return (
    ranked.find(
      (candidate) => candidate.selected.map((o) => o.id).sort().join(",") !== bestIds,
    ) ?? null
  );
}

/**
 * What a greedy "biggest order first" planner would achieve.
 * Kept so the engine can show why the optimised plan is better.
 */
export function greedyPlan(orders: CustomerOrder[], truck: Truck): PlanCandidate {
  const eligible = eligibleOrders(orders, truck).sort((a, b) => b.depthMm - a.depthMm);

  const chosen: OrderFootprint[] = [];
  let depth = 0;
  let weight = 0;

  for (const item of eligible) {
    if (
      depth + item.depthMm <= truck.innerLengthMm &&
      weight + item.weightKg <= truck.weightCapacityKg
    ) {
      chosen.push(item);
      depth += item.depthMm;
      weight += item.weightKg;
    }
  }

  return buildCandidate(chosen, orders, truck);
}

export interface TruckOption {
  truck: Truck;
  plan: PlanCandidate | null;
  /** Same hub, not already on the road */
  compatible: boolean;
}

/**
 * Rate every truck in the yard by how well it can be filled with complete
 * orders, so the interface can mark one as recommended.
 */
export function evaluateTrucks(
  orders: CustomerOrder[],
  trucks: Truck[],
): TruckOption[] {
  return trucks.map((truck) => {
    const compatible =
      truck.availability === "Available" &&
      orders.some((order) => order.destination === truck.destination);
    return {
      truck,
      compatible,
      plan: compatible ? bestPlan(orders, truck) : null,
    };
  });
}

/** The truck the AI puts forward: the one that carries the most pallets. */
export function recommendTruck(
  orders: CustomerOrder[],
  trucks: Truck[],
): Truck | null {
  const ranked = evaluateTrucks(orders, trucks)
    .filter((option) => option.plan)
    .sort(
      (a, b) =>
        b.plan!.loadedPallets - a.plan!.loadedPallets ||
        b.plan!.usedAreaMm2 - a.plan!.usedAreaMm2,
    );
  return ranked[0]?.truck ?? null;
}
