/**
 * FLOW plans, in the shape the rest of the app reads.
 *
 * The FLOW engine (space.ts, plan.ts) answers "which trucks, and where does
 * every unit stand, possibly on top of another". The screens after Orders &
 * Pallets — the load plan, the twin, scan and final verification — read
 * `CustomerOrder`, `Truck`, `PlacedPallet` and a `FleetPlan`. This module
 * turns one route group of one day into those types, keeping the FLOW layout
 * exactly as planned: the app's own packer is not asked to re-pack it.
 */

import type { CustomerOrder, MeasuredPallet, PlacedPallet, Truck } from "../data/types";
import type { FleetPlan, TruckLoad } from "../engine/fleet";
import type { PlanCandidate } from "../engine/optimizer";
import type { DayPlan, GroupPlan } from "./plan";
import { DEFAULT_RULES, type FlowRules } from "./rules";
import type { LoadUnit, PlacedStack, TruckFill } from "./space";

/** One colour per stop, so a loader sees which hub each pallet is for. */
export const STOP_COLORS = ["#174A7E", "#F43F46", "#0E9F6E", "#B45309", "#7C3AED", "#0891B2"];

const TRUCK_PREFIX: Record<TruckFill["truck"]["id"], string> = {
  Container40: "C",
  Lorry: "L",
  Dyna: "D",
};

/** A day's route group, as the import panel lists it. */
export interface GroupChoice {
  date: string;
  index: number;
  label: string;
  group: GroupPlan;
}

export function groupChoices(days: DayPlan[]): GroupChoice[] {
  return days.flatMap((day) =>
    day.groups.map((group, index) => ({
      date: day.date,
      index,
      label: `${group.tours.join(" → ")} · ${group.trucks.length} truck${group.trucks.length === 1 ? "" : "s"}`,
      group,
    })),
  );
}

function toTruck(fill: TruckFill, number: number, tours: string[]): Truck {
  const stops = [...new Set(fill.stacks.map((s) => tours[s.stop - 1]))];
  return {
    id: `${TRUCK_PREFIX[fill.truck.id]}-${String(number).padStart(2, "0")}`,
    type: fill.truck.name,
    innerLengthMm: fill.truck.innerLengthMm,
    innerWidthMm: fill.truck.innerWidthMm,
    innerHeightMm: fill.truck.innerHeightMm,
    weightCapacityKg: fill.truck.maxPayloadKg,
    availability: "Available",
    destination: stops.join(" → "),
    stops,
    refrigerated: false,
    ventilated: false,
  };
}

/** The order a unit is booked under: the order itself, or a shared pallet of several. */
const orderKeyOf = (unit: LoadUnit): string =>
  unit.orderNos.length === 1 ? unit.orderNos[0] : `MIX-${unit.id}`;

interface Slot {
  unit: LoadUnit;
  stack: PlacedStack;
  level: 1 | 2;
}

/**
 * One truck of a FLOW plan as the app's own plan.
 *
 * Every unit becomes a pallet of its order. A stacked unit stands at the
 * height of what carries it, and the position says what that is.
 */
export function truckLoad(
  fill: TruckFill,
  truck: Truck,
  tours: string[],
  rules: FlowRules = DEFAULT_RULES,
): TruckLoad {
  const post = rules.stackerPostMm.value;

  // Nose to doors, near side to far side, the bottom of a stack before its top.
  const stacks = [...fill.stacks].sort((a, b) => a.row - b.row || a.yMm - b.yMm);
  const slots: Slot[] = stacks.flatMap((stack) => {
    const list: Slot[] = [{ unit: stack.bottom, stack, level: 1 }];
    if (stack.top) list.push({ unit: stack.top, stack, level: 2 });
    return list;
  });

  const orders = new Map<string, CustomerOrder>();
  const colorOf = (tour: string) => STOP_COLORS[Math.max(0, tours.indexOf(tour)) % STOP_COLORS.length];

  for (const { unit } of slots) {
    const key = orderKeyOf(unit);
    if (orders.has(key)) continue;
    const shared = unit.orderNos.length > 1;
    orders.set(key, {
      id: key,
      customer: shared ? `Shared pallet · ${unit.orderNos.join(", ")}` : `FLOW order ${key}`,
      destination: unit.tour,
      palletCount: 0,
      priority: "Standard",
      dispatchDeadline: "",
      handling: {
        fragile: false,
        stackable: unit.canCarryLoad,
        temperature: null,
        ventilation: false,
        instructions: shared
          ? "Loose items of several orders on one pallet."
          : unit.canCarryLoad
            ? "No special handling required."
            : "Paper deck: nothing goes on top.",
      },
      readiness: "Ready",
      color: colorOf(unit.tour),
      pallets: [],
    });
  }

  const columns = new Map<number, number>();
  const placed: PlacedPallet[] = slots.map(({ unit, stack, level }, index) => {
    const order = orders.get(orderKeyOf(unit))!;
    const stacker = stack.support === "stacker";
    const across = stack.acrossMm - (stacker ? 2 * post : 0);
    const along = stack.alongMm;

    const pallet: MeasuredPallet = {
      id: `${truck.id.replace("-", "")}-${String(index + 1).padStart(2, "0")}`,
      orderId: order.id,
      type: "C",
      indexInOrder: order.pallets.length + 1,
      footprintMm: { lengthMm: along, widthMm: across },
      heightMm: unit.heightMm,
      weightKg: Math.round(unit.weightKg),
      stackable: unit.canCarryLoad,
      handlingLabel: unit.kind === "Loose" ? "Loose" : `${unit.kind} pallet`,
    };
    order.pallets.push(pallet);
    order.palletCount += 1;

    if (level === 1) columns.set(stack.row, (columns.get(stack.row) ?? 0) + 1);
    const col = columns.get(stack.row) ?? 1;

    let zMm = 0;
    if (level === 2) {
      zMm = stacker
        ? rules.stackerClearHeightMm.value + rules.stackerBeamHeightMm.value
        : stack.bottom.heightMm + rules.sledges.value[stack.bottom.kind === "Long" ? "Long" : "Short"].heightMm;
    }

    return {
      pallet,
      order,
      position: {
        code: `R${stack.row}-C${col}${level === 2 ? "-T" : ""}`,
        row: stack.row,
        col,
        xCenterMm: stack.xMm + along / 2,
        yCenterMm: stack.yMm + stack.acrossMm / 2 - truck.innerWidthMm / 2,
        depthMm: along,
        acrossMm: across,
        zMm,
        level,
        support: level === 2 ? stack.support : null,
        stackWidthMm: stack.acrossMm,
      },
      loadingSequence: index + 1,
      unloadingSequence: slots.length - index,
    };
  });

  const selected = [...orders.values()];
  const floorArea = fill.stacks.reduce((s, p) => s + p.alongMm * p.acrossMm, 0);
  const totalWeightKg = Math.round(placed.reduce((s, p) => s + p.pallet.weightKg, 0));

  const plan: PlanCandidate = {
    selected,
    deferred: [],
    loadedPallets: placed.length,
    usedLengthMm: fill.usedLengthMm,
    remainingLengthMm: truck.innerLengthMm - fill.usedLengthMm,
    usedAreaMm2: floorArea,
    utilization: Math.round((floorArea / (truck.innerLengthMm * truck.innerWidthMm)) * 1000) / 10,
    totalWeightKg,
    splitOrders: 0,
    priorityScore: 0,
    layout: { placed, rows: fill.rows },
  };

  return { truck, plan };
}

/** A whole route group: every truck, and every order it carries. */
export function groupFleet(group: GroupPlan, rules: FlowRules = DEFAULT_RULES): {
  fleet: FleetPlan;
  orders: CustomerOrder[];
} {
  const counters: Partial<Record<TruckFill["truck"]["id"], number>> = {};
  const loads = group.trucks.map((fill) => {
    const number = (counters[fill.truck.id] = (counters[fill.truck.id] ?? 0) + 1);
    return truckLoad(fill, toTruck(fill, number, group.tours), group.tours, rules);
  });

  // An order whose units went on two trucks is listed once on the staging floor.
  const orders = new Map<string, CustomerOrder>();
  for (const load of loads) {
    for (const order of load.plan.selected) {
      const known = orders.get(order.id);
      if (!known) orders.set(order.id, { ...order, pallets: [...order.pallets] });
      else {
        known.pallets.push(...order.pallets);
        known.palletCount += order.palletCount;
      }
    }
  }
  for (const load of loads) {
    const own = new Set(load.plan.selected.map((o) => o.id));
    load.plan.deferred = [...orders.values()].filter((o) => !own.has(o.id));
  }

  return { fleet: { loads, unassigned: [] }, orders: [...orders.values()] };
}
