/**
 * Pallet arrangement and constraint validation.
 *
 * This runs after the optimiser has chosen which complete orders travel on the
 * truck. It decides where each individual pallet stands, in what order it is
 * loaded, and in what order it comes off at the hub.
 *
 * Layout: transverse rows from the headboard (row 1) to the doors. Loading
 * fills the nose first and works towards the doors, so unloading is the
 * reverse — the last pallet in is the first one out.
 */

import type { CustomerOrder, PlacedPallet, Truck } from "../data/types";
import { truckStops } from "../data/types";
import type { PackResult, PalletGroup } from "./geometry";
import { floorAreaMm2, groupPallets, packRows, positionsFor } from "./geometry";
import type { PlanCandidate } from "./optimizer";
import { measuredPallets } from "./optimizer";

/**
 * Groups for a whole plan, in placement order.
 *
 * Orders are laid down in the sequence the optimiser settled on — largest
 * first — and each order's groups follow one another, so an order always
 * occupies one unbroken block of the trailer.
 */
function planGroups(plan: PlanCandidate): PalletGroup[] {
  const groups: PalletGroup[] = [];

  for (const order of plan.selected) {
    const pallets = measuredPallets(order);
    if (!pallets) continue;
    groups.push(...groupPallets(order.id, pallets));
  }

  return groups;
}

/** The packed rows for a plan — row count, floor used, and whether it fits. */
export function packPlan(plan: PlanCandidate, truck: Truck): PackResult {
  if (plan.layout) {
    const fits = plan.usedLengthMm <= truck.innerLengthMm;
    return {
      rows: [],
      rowCount: plan.layout.rows,
      usedLengthMm: plan.usedLengthMm,
      usedAreaMm2: plan.usedAreaMm2,
      fits,
      reason: fits ? null : "The planned layout runs past the doors",
    };
  }
  return packRows(planGroups(plan), truck);
}

/**
 * Place every pallet of every selected order.
 *
 * Loading sequence runs row by row from the nose, and left to right across
 * each row: exactly the order a forklift driver would work in.
 */
export function arrangeLoad(plan: PlanCandidate, truck: Truck): PlacedPallet[] {
  if (plan.layout) return plan.layout.placed;
  const orders = new Map(plan.selected.map((order) => [order.id, order]));
  const pack = packPlan(plan, truck);
  const placed: PlacedPallet[] = [];

  for (const row of pack.rows) {
    const order = orders.get(row.orderId);
    if (!order) continue;

    const positions = positionsFor(row);
    row.pallets.forEach((pallet, index) => {
      placed.push({
        pallet,
        order,
        position: positions[index],
        loadingSequence: placed.length + 1,
        unloadingSequence: 0, // filled below, once the total is known
      });
    });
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
  const midpoint = truck.innerLengthMm / 2;
  let frontKg = 0;
  let rearKg = 0;

  for (const item of placed) {
    if (item.position.xCenterMm <= midpoint) frontKg += item.pallet.weightKg;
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

function handlingDetail(
  fragile: number,
  nonStackable: number,
  ventilated: number,
  stacked = 0,
): string {
  const notes: string[] = [];
  if (stacked) notes.push(`${stacked} pallet${stacked === 1 ? "" : "s"} carried on a sledge or stacker`);
  if (fragile) notes.push(`${fragile} fragile order kept upright`);
  if (nonStackable) notes.push(`${nonStackable} non-stackable order on the floor row`);
  if (ventilated) notes.push(`${ventilated} order needing air flow`);
  return notes.length ? notes.join(", ") : "Single-tier layout, no stacking required";
}

export type CheckStatus = "Passed" | "Failed";

export interface ConstraintCheck {
  label: string;
  status: CheckStatus;
  detail: string;
  /** What to do about it, shown only when the check fails */
  correction?: string;
}

export function validatePlan(
  plan: PlanCandidate,
  truck: Truck,
  placed: PlacedPallet[],
): ConstraintCheck[] {
  const balance = weightBalance(placed, truck);
  const pack = packPlan(plan, truck);

  const chilled = plan.selected.filter((order) => order.handling.temperature);
  const ventilated = plan.selected.filter((order) => order.handling.ventilation);
  const fragile = plan.selected.filter((order) => order.handling.fragile);
  const nonStackable = plan.selected.filter((order) => !order.handling.stackable);
  const wrongHub = plan.selected.filter((o) => !truckStops(truck).includes(o.destination));

  // read from the declaration, not from what got placed: an over-height pallet is
  // rejected by the packer before it is ever given a position
  const tallestDeclared = plan.selected
    .flatMap((order) => order.pallets)
    .reduce((max, pallet) => Math.max(max, pallet.heightMm ?? 0), 0);
  // a stacked pallet stands on what carries it: its top is what meets the roof
  const tallest = placed.reduce(
    (max, item) => Math.max(max, (item.position.zMm ?? 0) + item.pallet.heightMm),
    tallestDeclared,
  );

  // Every selected order must have all of its pallets on board
  const incomplete = plan.selected.filter(
    (order) =>
      placed.filter((item) => item.order.id === order.id).length !== order.palletCount,
  );

  const areaPct = Math.round((pack.usedAreaMm2 / floorAreaMm2(truck)) * 1000) / 10;

  return [
    {
      label: "Dimensional Fit",
      status: pack.fits ? "Passed" : "Failed",
      detail: pack.fits
        ? `${pack.rowCount ?? pack.rows.length} rows, ${(pack.usedLengthMm / 1000).toFixed(2)} m of ${(truck.innerLengthMm / 1000).toFixed(2)} m of floor · ${areaPct}% area`
        : (pack.reason ?? "Load does not fit"),
      correction: pack.fits ? undefined : "Defer an order to the next load plan.",
    },
    {
      label: "Height Clearance",
      status: tallest <= truck.innerHeightMm ? "Passed" : "Failed",
      detail: `Highest load ${tallest} mm of ${truck.innerHeightMm} mm`,
      correction:
        tallest <= truck.innerHeightMm ? undefined : "Re-declare the height or use a taller trailer.",
    },
    {
      label: "Weight Capacity",
      status: plan.totalWeightKg <= truck.weightCapacityKg ? "Passed" : "Failed",
      detail: `${plan.totalWeightKg.toLocaleString()} kg of ${truck.weightCapacityKg.toLocaleString()} kg`,
      correction:
        plan.totalWeightKg <= truck.weightCapacityKg ? undefined : "Remove an order from this load.",
    },
    {
      label: "Handling Compatibility",
      status: ventilated.length === 0 || truck.ventilated ? "Passed" : "Failed",
      detail: handlingDetail(
        fragile.length,
        nonStackable.length,
        ventilated.length,
        placed.filter((item) => item.position.level === 2).length,
      ),
      correction:
        ventilated.length === 0 || truck.ventilated
          ? undefined
          : "Move the ventilated order to a curtainsider.",
    },
    {
      label: "Temperature Requirements",
      status: chilled.length === 0 || truck.refrigerated ? "Passed" : "Failed",
      detail: chilled.length
        ? `${chilled.length} order at ${chilled[0].handling.temperature} on a refrigerated trailer`
        : "No temperature-controlled orders in this plan",
      correction:
        chilled.length === 0 || truck.refrigerated
          ? undefined
          : "Move the chilled order to a reefer trailer.",
    },
    {
      label: "Destination Compatibility",
      status: wrongHub.length === 0 ? "Passed" : "Failed",
      detail: `All orders routed to ${truck.destination}`,
      correction: wrongHub.length === 0 ? undefined : "Remove the mis-routed order.",
    },
    {
      label: "Split-Order Check",
      status: incomplete.length === 0 ? "Passed" : "Failed",
      detail:
        incomplete.length === 0
          ? `${plan.selected.length} complete orders, 0 split`
          : `${incomplete.length} order not fully loaded`,
      correction: incomplete.length === 0 ? undefined : "Defer the order whole.",
    },
    {
      label: "Weight Distribution",
      status: balance.balanced ? "Passed" : "Failed",
      detail: `${balance.frontShare}% over the front half`,
      correction: balance.balanced ? undefined : "Re-sequence the heavy orders towards the middle.",
    },
  ];
}

/** Why a deferred order did not make it into this plan. */
export function deferralReason(order: CustomerOrder, plan: PlanCandidate, truck: Truck) {
  const pallets = measuredPallets(order);
  const needed = pallets
    ? (packRows(groupPallets(order.id, pallets), truck).usedLengthMm ?? 0)
    : 0;
  const wouldTotal = plan.usedLengthMm + needed;

  return {
    reason:
      wouldTotal > truck.innerLengthMm
        ? `Adding this complete order would need ${(wouldTotal / 1000).toFixed(2)} m of ${(truck.innerLengthMm / 1000).toFixed(2)} m of floor.`
        : "A higher-priority combination filled the remaining floor.",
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

/** Distance of the kingpin and the bogie centre from the headboard, in metres */
const KINGPIN_FROM_NOSE = 1.2;
const BOGIE_FROM_DOOR = 2.65;
const KINGPIN_LIMIT_KG = 12000;
const BOGIE_LIMIT_KG = 24000;

/**
 * Split the load between the fifth wheel and the rear bogie.
 *
 * Each pallet acts as a point load on a beam supported at those two points, so
 * its share of each support falls out of its distance from them.
 */
export function axleLoads(placed: PlacedPallet[], truck: Truck): AxleLoad {
  const lengthM = truck.innerLengthMm / 1000;
  const bogieX = lengthM - BOGIE_FROM_DOOR;
  const span = bogieX - KINGPIN_FROM_NOSE;

  let bogieKg = 0;
  let totalKg = 0;

  for (const item of placed) {
    const x = item.position.xCenterMm / 1000;
    totalKg += item.pallet.weightKg;
    bogieKg += (item.pallet.weightKg * (x - KINGPIN_FROM_NOSE)) / span;
  }

  const kingpinKg = Math.max(0, Math.round(totalKg - bogieKg));
  const rounded = Math.max(0, Math.round(bogieKg));

  return {
    kingpinKg,
    bogieKg: rounded,
    kingpinLimitKg: KINGPIN_LIMIT_KG,
    bogieLimitKg: BOGIE_LIMIT_KG,
    withinLimits: kingpinKg <= KINGPIN_LIMIT_KG && rounded <= BOGIE_LIMIT_KG,
  };
}

/**
 * Is the loading sequence a complete, gap-free run from the nose to the doors?
 *
 * Checked separately from the scan log: this asks whether the *plan* is
 * loadable at all, before anybody picks up a scanner.
 */
export function loadSequenceCheck(placed: PlacedPallet[]): ConstraintCheck {
  const sequences = placed.map((item) => item.loadingSequence).sort((a, b) => a - b);
  const contiguous = sequences.every((value, index) => value === index + 1);

  // a row nearer the doors must never be loaded before one nearer the nose
  const rowOrdered = placed.every(
    (item, index) => index === 0 || placed[index - 1].position.row <= item.position.row,
  );

  const ok = placed.length > 0 && contiguous && rowOrdered;
  return {
    label: "Load Sequence",
    status: ok ? "Passed" : "Failed",
    detail: ok
      ? `${placed.length} pallets sequenced nose to door`
      : "The loading sequence has a gap or runs out of row order",
    correction: ok ? undefined : "Re-run the arrangement for this plan.",
  };
}

export interface PlanReadiness {
  /** Every constraint the plan has to clear before a loader is sent out */
  checks: ConstraintCheck[];
  failed: ConstraintCheck[];
  validated: boolean;
}

/**
 * Whether physical loading may begin.
 *
 * The dock is not asked to discover that a plan does not fit — that is found
 * here, while the only cost of being wrong is a re-plan.
 */
export function planReadiness(
  plan: PlanCandidate,
  truck: Truck,
  placed: PlacedPallet[],
): PlanReadiness {
  const checks = [...validatePlan(plan, truck, placed), loadSequenceCheck(placed)];
  const failed = checks.filter((check) => check.status === "Failed");
  return { checks, failed, validated: failed.length === 0 };
}
