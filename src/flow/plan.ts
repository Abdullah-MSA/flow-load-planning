/**
 * One day's orders onto trucks, route group by route group.
 *
 * Each group (destinations one truck can serve together) is planned on its
 * own. For every truck type the group's stacks are laid in as few trucks of
 * that type as they need; the type needing fewest trucks wins, and on a tie
 * the smaller truck. Mixing truck types inside a group is left for later.
 */

import { FLOW_TRUCKS, type FlowTruck } from "./fleet";
import { DEFAULT_RULES, type FlowRules } from "./rules";
import { fillTruck, shareLooseUnits, stackUnits, unitsForOrder, type FloorStack, type LoadUnit, type TruckFill } from "./space";
import type { FlowOrder } from "./types";

export interface SpaceOptions {
  /** Gather Box/Piece orders onto shared pallets per stop (else each takes a Short pallet place) */
  shareLoose: boolean;
  /** Double-stack on a sledge or stacker where FLOW's rules allow */
  stack: boolean;
}

export const OPTIMIZED: SpaceOptions = { shareLoose: true, stack: true };
export const AS_DECLARED: SpaceOptions = { shareLoose: false, stack: false };

export interface GroupPlan {
  tours: string[];
  trucks: TruckFill[];
  /** Floor places used (a stack of two counts once) */
  floorPlaces: number;
  units: number;
}

export interface DayPlan {
  date: string;
  groups: GroupPlan[];
  truckCount: number;
  floorPlaces: number;
  units: number;
}

/** Route groups for these tours: the configured ones, then any unknown tour on its own. */
export function groupTours(tours: string[], rules: FlowRules = DEFAULT_RULES): string[][] {
  const groups = rules.routeGroups.value.map((g) => g.filter((t) => tours.includes(t))).filter((g) => g.length);
  const known = new Set(groups.flat());
  for (const tour of tours) if (!known.has(tour)) groups.push([tour]);
  return groups;
}

function unitsForStop(orders: FlowOrder[], options: SpaceOptions, rules: FlowRules): LoadUnit[] {
  const units = orders.flatMap((o) => unitsForOrder(o, rules));
  const loose = units.filter((u) => u.kind === "Loose");
  const pallets = units.filter((u) => u.kind !== "Loose");
  if (options.shareLoose && rules.looseHandling.value === "shared-pallet") return [...pallets, ...shareLooseUnits(loose, rules)];
  if (options.shareLoose) return units; // laid on the floor at their real size
  // As declared: each loose order takes a Short pallet place of its own.
  const spec = rules.pallets.Short.value;
  return [
    ...pallets,
    ...loose.map((u) => ({ ...u, kind: "Short" as const, lengthMm: spec.lengthMm, widthMm: spec.widthMm, canCarryLoad: false })),
  ];
}

/** Lay stops' stacks into as many trucks of one type as needed, keeping stop order. */
export function packIntoTrucks(stacksByStop: FloorStack[][], truck: FlowTruck, rules: FlowRules = DEFAULT_RULES): TruckFill[] | null {
  const queue = stacksByStop.flatMap((stacks, stop) => stacks.map((stack) => ({ stack, stop })));
  const fills: TruckFill[] = [];
  while (queue.length) {
    let taken = 0;
    let best: TruckFill | null = null;
    for (let n = 1; n <= queue.length; n++) {
      const byStop: FloorStack[][] = stacksByStop.map(() => []);
      for (const { stack, stop } of queue.slice(0, n)) byStop[stop].push(stack);
      const fill = fillTruck(byStop, truck, rules);
      if (!fill) break;
      best = fill;
      taken = n;
    }
    if (!best) return null; // a single stack does not fit this truck at all
    fills.push(best);
    queue.splice(0, taken);
  }
  return fills;
}

export function planGroup(
  ordersByTour: Map<string, FlowOrder[]>,
  tours: string[],
  options: SpaceOptions,
  rules: FlowRules = DEFAULT_RULES,
  trucks: FlowTruck[] = FLOW_TRUCKS,
): GroupPlan | null {
  const unitsByStop = tours.map((t) => unitsForStop(ordersByTour.get(t) ?? [], options, rules));
  let best: GroupPlan | null = null;
  for (const truck of [...trucks].sort((a, b) => a.innerLengthMm * a.innerWidthMm - b.innerLengthMm * b.innerWidthMm)) {
    const stacksByStop = unitsByStop.map((units) =>
      options.stack ? stackUnits(units, truck.innerHeightMm, rules) : units.map((u) => ({ bottom: u, top: null, support: null, heightMm: u.heightMm })),
    );
    const fills = packIntoTrucks(stacksByStop, truck, rules);
    if (!fills) continue;
    if (!best || fills.length < best.trucks.length) {
      best = {
        tours,
        trucks: fills,
        floorPlaces: stacksByStop.flat().length,
        units: unitsByStop.flat().length,
      };
    }
  }
  return best;
}

export function planDay(orders: FlowOrder[], date: string, options: SpaceOptions, rules: FlowRules = DEFAULT_RULES): DayPlan {
  const ordersByTour = new Map<string, FlowOrder[]>();
  for (const o of orders) ordersByTour.set(o.tour, [...(ordersByTour.get(o.tour) ?? []), o]);
  const groups = groupTours([...ordersByTour.keys()], rules)
    .map((tours) => planGroup(ordersByTour, tours, options, rules))
    .filter((g): g is GroupPlan => g !== null);
  return {
    date,
    groups,
    truckCount: groups.reduce((s, g) => s + g.trucks.length, 0),
    floorPlaces: groups.reduce((s, g) => s + g.floorPlaces, 0),
    units: groups.reduce((s, g) => s + g.units, 0),
  };
}
