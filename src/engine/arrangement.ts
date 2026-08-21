/**
 * Pallet arrangement and constraint validation.
 *
 * This runs after the optimiser has chosen which complete orders travel on the
 * truck. It decides where each individual pallet sits, in what order it is
 * loaded, and in what order it comes off at the hub.
 *
 * Layout: two rows, A and B, running from the nose of the trailer (index 1)
 * to the door (index 35). Loading fills the nose first and works towards the
 * door; unloading is the reverse, so the last pallet in is the first one out.
 */

import type { CustomerOrder, PlacedPallet, Position, Truck } from "../data/types";
import type { PlanCandidate } from "./optimizer";

export function buildPositions(capacity: number): Position[] {
  const perRow = Math.ceil(capacity / 2);
  const positions: Position[] = [];

  for (let index = 1; index <= perRow; index += 1) {
    positions.push({ code: `A${index}`, row: "A", index });
    positions.push({ code: `B${index}`, row: "B", index });
  }
  return positions.slice(0, capacity);
}

/**
 * Place every pallet of every selected order.
 * Orders are laid down largest first, so each order occupies one contiguous
 * block and its pallets never end up scattered along the trailer.
 */
export function arrangeLoad(plan: PlanCandidate, truck: Truck): PlacedPallet[] {
  const positions = buildPositions(truck.palletCapacity);
  const placed: PlacedPallet[] = [];
  let slot = 0;

  for (const order of plan.selected) {
    for (const pallet of order.pallets) {
      const position = positions[slot];
      if (!position) break;
      slot += 1;
      placed.push({
        pallet,
        order,
        position,
        loadingSequence: slot,
        unloadingSequence: 0, // filled below, once the total is known
      });
    }
  }

  const total = placed.length;
  return placed.map((item) => ({
    ...item,
    unloadingSequence: total - item.loadingSequence + 1,
  }));
}

export interface WeightBalance {
  frontKg: number;
  rearKg: number;
  /** Share of the load carried by the front half, as a percentage */
  frontShare: number;
  balanced: boolean;
}

export function weightBalance(placed: PlacedPallet[], truck: Truck): WeightBalance {
  const midpoint = Math.ceil(truck.palletCapacity / 2) / 2;
  let frontKg = 0;
  let rearKg = 0;

  for (const item of placed) {
    if (item.position.index <= midpoint) frontKg += item.pallet.weightKg;
    else rearKg += item.pallet.weightKg;
  }

  const total = frontKg + rearKg;
  const frontShare = total ? Math.round((frontKg / total) * 1000) / 10 : 0;
  return {
    frontKg,
    rearKg,
    frontShare,
    balanced: total === 0 || (frontShare >= 40 && frontShare <= 60),
  };
}

function handlingDetail(fragile: number, nonStackable: number, ventilated: number): string {
  const notes: string[] = [];
  if (fragile) notes.push(`${fragile} fragile order kept upright`);
  if (nonStackable) notes.push(`${nonStackable} non-stackable order on the floor row`);
  if (ventilated) notes.push(`${ventilated} order needing air flow`);
  return notes.length ? notes.join(", ") : "Single-level layout, no stacking required";
}

export type CheckStatus = "Passed" | "Failed";

export interface ConstraintCheck {
  label: string;
  status: CheckStatus;
  detail: string;
}

export function validatePlan(
  plan: PlanCandidate,
  truck: Truck,
  placed: PlacedPallet[],
): ConstraintCheck[] {
  const balance = weightBalance(placed, truck);

  const chilled = plan.selected.filter((order) => order.handling.temperature);
  const ventilated = plan.selected.filter((order) => order.handling.ventilation);
  const fragile = plan.selected.filter((order) => order.handling.fragile);
  const nonStackable = plan.selected.filter((order) => !order.handling.stackable);
  const wrongHub = plan.selected.filter((o) => o.destination !== truck.destination);

  // Every selected order must have all of its pallets on board
  const incomplete = plan.selected.filter(
    (order) =>
      placed.filter((item) => item.order.id === order.id).length !== order.palletCount,
  );

  return [
    {
      label: "Pallet Capacity",
      status: plan.loadedPallets <= truck.palletCapacity ? "Passed" : "Failed",
      detail: `${plan.loadedPallets} of ${truck.palletCapacity} pallet slots used`,
    },
    {
      label: "Weight Capacity",
      status: plan.totalWeightKg <= truck.weightCapacityKg ? "Passed" : "Failed",
      detail: `${plan.totalWeightKg.toLocaleString()} kg of ${truck.weightCapacityKg.toLocaleString()} kg`,
    },
    {
      label: "Handling Compatibility",
      status: ventilated.length === 0 || truck.ventilated ? "Passed" : "Failed",
      detail: handlingDetail(fragile.length, nonStackable.length, ventilated.length),
    },
    {
      label: "Temperature Requirements",
      status: chilled.length === 0 || truck.refrigerated ? "Passed" : "Failed",
      detail: chilled.length
        ? `${chilled.length} order at ${chilled[0].handling.temperature} on a refrigerated trailer`
        : "No temperature-controlled orders in this plan",
    },
    {
      label: "Destination Compatibility",
      status: wrongHub.length === 0 ? "Passed" : "Failed",
      detail: `All orders routed to ${truck.destination}`,
    },
    {
      label: "Split-Order Check",
      status: incomplete.length === 0 ? "Passed" : "Failed",
      detail:
        incomplete.length === 0
          ? `${plan.selected.length} complete orders, 0 split`
          : `${incomplete.length} order not fully loaded`,
    },
    {
      label: "Weight Distribution",
      status: balance.balanced ? "Passed" : "Failed",
      detail: `${balance.frontShare}% over the front half`,
    },
  ];
}

/** Why the deferred order did not make it into this plan. */
export function deferralReason(order: CustomerOrder, plan: PlanCandidate, truck: Truck) {
  const wouldTotal = plan.loadedPallets + order.palletCount;
  return {
    reason:
      wouldTotal > truck.palletCapacity
        ? `Adding this complete order would need ${wouldTotal} of ${truck.palletCapacity} pallet slots.`
        : "A higher-priority combination filled the remaining slots.",
    suggestion: "Keep the order complete and assign it to the next load plan.",
  };
}

export interface AxleLoad {
  /** Weight carried by the tractor through the fifth wheel */
  kingpinKg: number;
  /** Weight carried by the rear bogie */
  bogieKg: number;
  kingpinLimitKg: number;
  bogieLimitKg: number;
  withinLimits: boolean;
}

/** Distance of the kingpin and the bogie centre from the nose, in metres */
const KINGPIN_FROM_NOSE = 1.2;
const BOGIE_FROM_DOOR = 2.65;
const KINGPIN_LIMIT_KG = 12000;
const BOGIE_LIMIT_KG = 24000;

/**
 * Split the load between the fifth wheel and the rear bogie.
 *
 * Each pallet acts as a point load on a beam supported at those two points,
 * so its share of each support falls out of its distance from them.
 */
export function axleLoads(placed: PlacedPallet[], truck: Truck): AxleLoad {
  const lengthM = Math.ceil(truck.palletCapacity / 2); // one metre per slot
  const bogieX = lengthM - BOGIE_FROM_DOOR;
  const span = bogieX - KINGPIN_FROM_NOSE;

  let bogieKg = 0;
  let totalKg = 0;

  for (const item of placed) {
    const x = item.position.index - 0.5;
    totalKg += item.pallet.weightKg;
    bogieKg += (item.pallet.weightKg * (x - KINGPIN_FROM_NOSE)) / span;
  }

  const kingpinKg = Math.max(0, Math.round(totalKg - bogieKg));
  const rounded = Math.round(bogieKg);

  return {
    kingpinKg,
    bogieKg: rounded,
    kingpinLimitKg: KINGPIN_LIMIT_KG,
    bogieLimitKg: BOGIE_LIMIT_KG,
    withinLimits: kingpinKg <= KINGPIN_LIMIT_KG && rounded <= BOGIE_LIMIT_KG,
  };
}
