/**
 * Load-plan optimisation engine.
 *
 * The question it answers: which 70 pallet slots do we fill?
 *
 * Pallets are not free to pick one by one — a customer order is spread across
 * several pallets, and taking some of them while leaving the rest splits the
 * order across two trucks. So the choice is made over whole orders: an order
 * contributes all of its pallets or none of them.
 *
 * With capacity 70 and orders of 18/15/12/10/8/7/5/22/14/9 pallets, many
 * different combinations reach exactly 70. Picking greedily (largest order
 * first) does not: 22+18+15+9 = 64 leaves six slots empty. So the engine
 * enumerates every combination, keeps the ones that fill the most slots, and
 * then breaks the tie on order priority and dispatch deadline.
 */

import type { CustomerOrder, Truck } from "../data/types";
import { truckSuitsOrder } from "../data/types";

export interface PlanCandidate {
  /** Complete orders selected for the truck */
  selected: CustomerOrder[];
  /** Complete orders left for a future load plan */
  deferred: CustomerOrder[];
  /** Pallet slots filled */
  loadedPallets: number;
  /** Pallet slots left empty */
  remainingPallets: number;
  utilization: number;
  totalWeightKg: number;
  /** Always 0 — an order is never partially loaded */
  splitOrders: number;
  /** Priority + deadline score, used only to rank equally full plans */
  priorityScore: number;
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
      sum + order.pallets.reduce((inner, pallet) => inner + pallet.weightKg, 0),
    0,
  );

/** Enumerating subsets is exact and fast for a planning batch of this size. */
const MAX_ENUMERABLE_ORDERS = 22;

function buildCandidate(
  selected: CustomerOrder[],
  all: CustomerOrder[],
  truck: Truck,
): PlanCandidate {
  const selectedIds = new Set(selected.map((order) => order.id));
  const loadedPallets = selected.reduce((sum, order) => sum + order.palletCount, 0);

  return {
    selected: [...selected].sort((a, b) => b.palletCount - a.palletCount),
    deferred: all.filter((order) => !selectedIds.has(order.id)),
    loadedPallets,
    remainingPallets: truck.palletCapacity - loadedPallets,
    utilization: Math.round((loadedPallets / truck.palletCapacity) * 1000) / 10,
    totalWeightKg: totalWeight(selected),
    splitOrders: 0,
    priorityScore: Math.round(selected.reduce((sum, o) => sum + orderScore(o), 0) * 10) / 10,
  };
}

/**
 * Rank every valid combination of complete orders.
 *
 * Ordering: most pallet slots filled, then highest priority score, then the
 * combination that needs fewer orders to get there.
 */
export function rankPlans(orders: CustomerOrder[], truck: Truck): PlanCandidate[] {
  const eligible = orders.filter(
    (order) =>
      order.readiness === "Ready" &&
      order.destination === truck.destination &&
      order.palletCount <= truck.palletCapacity &&
      truckSuitsOrder(truck, order),
  );

  if (eligible.length === 0) return [];
  if (eligible.length > MAX_ENUMERABLE_ORDERS) {
    throw new Error(
      `Too many orders to enumerate exactly (${eligible.length} > ${MAX_ENUMERABLE_ORDERS}).`,
    );
  }

  const candidates: PlanCandidate[] = [];
  const combinations = 1 << eligible.length;

  for (let mask = 1; mask < combinations; mask += 1) {
    const selected: CustomerOrder[] = [];
    let pallets = 0;

    for (let i = 0; i < eligible.length; i += 1) {
      if (mask & (1 << i)) {
        pallets += eligible[i].palletCount;
        if (pallets > truck.palletCapacity) break;
        selected.push(eligible[i]);
      }
    }

    if (pallets > truck.palletCapacity) continue;
    candidates.push(buildCandidate(selected, orders, truck));
  }

  candidates.sort(
    (a, b) =>
      b.loadedPallets - a.loadedPallets ||
      b.priorityScore - a.priorityScore ||
      a.selected.length - b.selected.length,
  );

  return candidates;
}

/** The plan the AI recommends. */
export function bestPlan(orders: CustomerOrder[], truck: Truck): PlanCandidate | null {
  return rankPlans(orders, truck)[0] ?? null;
}

/**
 * The next distinct combination, shown when the planner asks to regenerate.
 * "Distinct" means a different set of orders, not a different ordering.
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
 * What a greedy "largest order first" planner would achieve.
 * Kept so the interface can show why the optimised plan is better.
 */
export function greedyPlan(orders: CustomerOrder[], truck: Truck): PlanCandidate {
  const eligible = [...orders]
    .filter(
      (order) =>
        order.readiness === "Ready" && order.destination === truck.destination,
    )
    .sort((a, b) => b.palletCount - a.palletCount);

  const selected: CustomerOrder[] = [];
  let pallets = 0;

  for (const order of eligible) {
    if (pallets + order.palletCount <= truck.palletCapacity) {
      selected.push(order);
      pallets += order.palletCount;
    }
  }

  return buildCandidate(selected, orders, truck);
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
        b.plan!.utilization - a.plan!.utilization,
    );
  return ranked[0]?.truck ?? null;
}
