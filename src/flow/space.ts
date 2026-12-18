/**
 * Using the truck's space the way a FLOW loading crew can.
 *
 * Three things waste a truck in FLOW's real orders, and this module deals
 * with each one in turn:
 *
 *   1. Loose boxes and pieces each taking a pallet's place on the floor.
 *      They are gathered onto shared pallets per stop (or laid on the floor
 *      at their real size, if FLOW says that is how they ride).
 *   2. Low pallets with the truck's full height empty above them. Two pallets
 *      of the same stop share one floor place, only with one of the two
 *      supports FLOW's rules allow and only under the roof:
 *        - a middle sledge, a fixed-size board laid on the lower pallet's
 *          goods. It only goes on a pallet at least its size, the upper pallet
 *          must not stick out past it, and the goods below carry the upper
 *          pallet, so it must be light, lighter than the lower one, and the
 *          lower deck must be wood. It takes no extra floor.
 *        - a wooden stacker, a frame of fixed height whose posts stand on the
 *          floor beside the lower pallet and carry the upper one. The lower
 *          pallet must fit under its beam. The goods below carry nothing, but
 *          the posts widen the place, which a full Lorry row has no room for.
 *      Either support's own weight counts against the truck's payload.
 *      The sledge is preferred; the stacker only where the sledge is refused.
 *   3. Pieces longer than their pallet. Such a pallet covers as much floor as
 *      its longest piece, so it is packed at that size rather than pretended
 *      to fit one grid place.
 *
 * The floor itself is filled in rows across the truck, nose to door, the way
 * a forklift loads: the last stop goes in first. Each row is centred across
 * the truck, so any spare width is split between the two walls. With plain pallets this
 * reproduces FLOW's own counts exactly (Lorry 14 short / 9 long, etc.).
 */

import type { FlowTruck } from "./fleet";
import { floorGrid } from "./fleet";
import { DEFAULT_RULES, type FlowRules } from "./rules";
import type { FlowOrder } from "./types";

export interface LoadUnit {
  id: string;
  /** Orders whose goods are on this unit (several for a shared pallet) */
  orderNos: string[];
  tour: string;
  kind: "Short" | "Long" | "Loose";
  /** Paper decks are never stacked on */
  canCarryLoad: boolean;
  /** Floor footprint, longest side first */
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  weightKg: number;
  goodsVolumeM3: number;
}

export type StackSupport = "sledge" | "stacker";

/** One floor place: a unit, possibly with a second unit above it on a sledge or stacker. */
export interface FloorStack {
  bottom: LoadUnit;
  top: LoadUnit | null;
  /** Set exactly when there is a top unit */
  support: StackSupport | null;
  /** Weight of the sledge or stacker itself, carried by the truck */
  supportWeightKg?: number;
  heightMm: number;
}

export interface PlacedStack extends FloorStack {
  /** Distance of the near edge from the nose */
  xMm: number;
  /** Distance of the near edge from the left wall; rows are centred across the truck */
  yMm: number;
  /** Footprint as laid: along the truck, across it */
  alongMm: number;
  acrossMm: number;
  row: number;
  stop: number;
}

export interface TruckFill {
  truck: FlowTruck;
  stacks: PlacedStack[];
  rows: number;
  usedLengthMm: number;
  weightKg: number;
  goodsVolumeM3: number;
  /** Share of the floor covered by unit footprints */
  floorUse: number;
  /** Share of the truck's volume holding goods */
  volumeUse: number;
}

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/** How high a pallet carrying this much stands, deck included. */
function palletHeight(volumeM3: number, lengthMm: number, widthMm: number, tallestPieceMm: number, rules: FlowRules): number {
  const deck = rules.palletDeckHeightMm.value;
  const goods = (volumeM3 * 1e9) / (lengthMm * widthMm * rules.palletFillRatio.value);
  return Math.round(deck + Math.max(goods, tallestPieceMm));
}

/** The physical units an order arrives as, before any sharing. */
export function unitsForOrder(order: FlowOrder, rules: FlowRules = DEFAULT_RULES): LoadUnit[] {
  if (order.kind === "Short" || order.kind === "Long" || order.kind === "Sledge") {
    const kind = order.kind === "Sledge" ? "Long" : order.kind;
    const spec = rules.pallets[kind].value;
    const count = Math.max(1, order.minimumUnits);
    const overhang = rules.maxOverhangPerEndMm.value;
    // A piece longer than the pallet covers floor the pallet does not.
    const lengthMm = Math.max(spec.lengthMm, order.longestPieceMm - 2 * overhang);
    const tallest = Math.max(0, ...order.lines.map((l) => Math.min(l.widthMm, l.heightMm)));
    const volume = order.volumeM3 / count;
    return Array.from({ length: count }, (_, i) => ({
      id: `${order.orderNo}#${i + 1}`,
      orderNos: [order.orderNo],
      tour: order.tour,
      kind,
      canCarryLoad: order.deck !== "Paper",
      lengthMm,
      widthMm: spec.widthMm,
      heightMm: palletHeight(volume, lengthMm, spec.widthMm, tallest, rules),
      weightKg: round(order.weightKg / count + spec.emptyWeightKg, 1),
      goodsVolumeM3: volume,
    }));
  }
  // Box or Piece: one loose unit per order, at the size of its goods laid together.
  const longest = Math.max(0, ...order.lines.map((l) => l.lengthMm));
  const widest = Math.max(0, ...order.lines.map((l) => l.widthMm));
  const height = order.volumeM3 > 0 && longest > 0 && widest > 0 ? (order.volumeM3 * 1e9) / (longest * widest) : 0;
  return [
    {
      id: `${order.orderNo}#1`,
      orderNos: [order.orderNo],
      tour: order.tour,
      kind: "Loose",
      canCarryLoad: false,
      lengthMm: longest,
      widthMm: widest,
      heightMm: Math.round(height),
      weightKg: order.weightKg,
      goodsVolumeM3: order.volumeM3,
    },
  ];
}

/**
 * Gather one stop's loose units onto as few shared pallets as their volume
 * and weight allow. A Long pallet is used when a piece will not sit on a Short.
 */
export function shareLooseUnits(loose: LoadUnit[], rules: FlowRules = DEFAULT_RULES): LoadUnit[] {
  if (!loose.length) return [];
  const shortSpec = rules.pallets.Short.value;
  const kind: "Short" | "Long" = loose.some((u) => u.lengthMm > shortSpec.lengthMm + 2 * rules.maxOverhangPerEndMm.value) ? "Long" : "Short";
  const spec = rules.pallets[kind].value;
  const usable = rules.maxPalletHeightMm.value - rules.palletDeckHeightMm.value;
  const capacityM3 = ((spec.lengthMm * spec.widthMm * usable) / 1e9) * rules.palletFillRatio.value;
  const maxKg = rules.maxPalletWeightKg.value;

  const bins: LoadUnit[][] = [];
  for (const unit of [...loose].sort((a, b) => b.goodsVolumeM3 - a.goodsVolumeM3)) {
    const bin = bins.find(
      (b) =>
        b.reduce((s, u) => s + u.goodsVolumeM3, 0) + unit.goodsVolumeM3 <= capacityM3 &&
        b.reduce((s, u) => s + u.weightKg, 0) + unit.weightKg <= maxKg,
    );
    if (bin) bin.push(unit);
    else bins.push([unit]);
  }
  return bins.map((bin, i) => {
    const volume = bin.reduce((s, u) => s + u.goodsVolumeM3, 0);
    const tallest = Math.max(0, ...bin.map((u) => Math.min(u.widthMm, u.heightMm)));
    return {
      id: `${bin[0].tour}:shared#${i + 1}`,
      orderNos: bin.flatMap((u) => u.orderNos),
      tour: bin[0].tour,
      kind,
      canCarryLoad: true,
      lengthMm: spec.lengthMm,
      widthMm: spec.widthMm,
      heightMm: palletHeight(volume, spec.lengthMm, spec.widthMm, tallest, rules),
      weightKg: round(bin.reduce((s, u) => s + u.weightKg, 0) + spec.emptyWeightKg, 1),
      goodsVolumeM3: volume,
    };
  });
}

/**
 * Pair same-stop pallets onto one floor place where FLOW's rules and the roof
 * allow. Works from the tallest pallet down, giving each the tallest partner
 * that still fits, so low pallets are not wasted on each other. A sledge pair
 * is preferred; a stacker pair is used only when no sledge pair is possible.
 */
export function stackUnits(units: LoadUnit[], innerHeightMm: number, rules: FlowRules = DEFAULT_RULES): FloorStack[] {
  const single = (u: LoadUnit): FloorStack => ({ bottom: u, top: null, support: null, heightMm: u.heightMm });
  const sledge = rules.sledgeAvailable.value;
  const stacker = rules.stackerAvailable.value;
  if (!sledge && !stacker) return units.map(single);

  const roof = innerHeightMm - rules.roofClearanceMm.value;
  const stacks: FloorStack[] = [];
  const groups = new Map<string, LoadUnit[]>();
  for (const u of units) {
    if (u.kind === "Loose") {
      stacks.push(single(u));
      continue;
    }
    const key = `${u.kind}|${u.widthMm}`;
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }

  /** The stack `a` and `b` make on this support, lower unit first, or null. */
  const pair = (a: LoadUnit, b: LoadUnit, support: StackSupport): FloorStack | null => {
    for (const [bottom, top] of [
      [a, b],
      [b, a],
    ] as const) {
      if (bottom.kind === "Loose") continue;
      if (support === "sledge" && sledge) {
        const board = rules.sledges.value[bottom.kind];
        const heightMm = bottom.heightMm + board.heightMm + top.heightMm;
        if (
          heightMm <= roof &&
          bottom.canCarryLoad &&
          // the sledge sits fully on the pallet below, the upper pallet fully on the sledge
          board.lengthMm <= bottom.lengthMm &&
          board.widthMm <= bottom.widthMm &&
          top.lengthMm <= board.lengthMm &&
          top.widthMm <= board.widthMm &&
          top.weightKg <= bottom.weightKg &&
          top.weightKg <= rules.sledgeMaxTopWeightKg.value
        ) {
          return { bottom, top, support, supportWeightKg: board.weightKg, heightMm };
        }
      } else if (support === "stacker" && stacker) {
        const clear = rules.stackerClearHeightMm.value;
        const heightMm = clear + rules.stackerBeamHeightMm.value + top.heightMm;
        if (
          heightMm <= roof &&
          bottom.heightMm <= clear &&
          top.lengthMm <= bottom.lengthMm &&
          top.weightKg <= rules.stackerMaxTopWeightKg.value
        ) {
          return { bottom, top, support, supportWeightKg: rules.stackerWeightKg.value, heightMm };
        }
      }
    }
    return null;
  };

  for (const group of groups.values()) {
    const free = [...group].sort((a, b) => b.heightMm - a.heightMm);
    while (free.length) {
      const first = free.shift()!;
      let match: { index: number; stack: FloorStack } | null = null;
      for (const support of ["sledge", "stacker"] as const) {
        const index = free.findIndex((other) => pair(first, other, support) !== null);
        if (index >= 0) {
          match = { index, stack: pair(first, free[index], support)! };
          break;
        }
      }
      if (!match) {
        stacks.push(single(first));
        continue;
      }
      free.splice(match.index, 1);
      stacks.push(match.stack);
    }
  }
  return stacks;
}

/** Floor footprint of a stack as it will be laid in this truck, stacker posts included. */
function orient(stack: FloorStack, truck: FlowTruck, rules: FlowRules): { alongMm: number; acrossMm: number } | null {
  const { lengthMm, widthMm, kind } = stack.bottom;
  // A stacker's posts stand on the floor on each side, across the truck.
  const posts = stack.support === "stacker" ? 2 * rules.stackerPostMm.value : 0;
  const options: [number, number][] = [
    [lengthMm, widthMm + posts],
    [widthMm, lengthMm + posts],
  ];
  // Plain pallets take FLOW's grid orientation; anything else the one that fits more per row.
  if (kind !== "Loose") {
    const grid = floorGrid(truck, kind, rules);
    const spec = rules.pallets[kind].value;
    if (lengthMm === spec.lengthMm && widthMm === spec.widthMm) {
      const dims = { alongMm: grid.alongMm, acrossMm: grid.acrossMm + posts };
      if (dims.acrossMm <= truck.innerWidthMm) return dims;
    }
  }
  const fits = options.filter(([along, across]) => along <= truck.innerLengthMm && across <= truck.innerWidthMm);
  if (!fits.length) return null;
  fits.sort((a, b) => Math.floor(truck.innerWidthMm / b[1]) - Math.floor(truck.innerWidthMm / a[1]) || a[0] - b[0]);
  return { alongMm: fits[0][0], acrossMm: fits[0][1] };
}

/**
 * Lay stacks on one truck's floor in rows, last stop at the nose.
 * Returns null when they do not all fit, by floor, height or payload.
 *
 * Within each stop the deepest stacks go first, so rows hold like with like;
 * a row may be topped up with the next stop's stacks, which then sit beside
 * the earlier stop's — both reachable from the door at the same depth.
 */
export function fillTruck(stacksByStop: FloorStack[][], truck: FlowTruck, rules: FlowRules = DEFAULT_RULES): TruckFill | null {
  interface Row {
    depth: number;
    usedAcross: number;
    stacks: { stack: FloorStack; along: number; across: number; stop: number; y: number }[];
  }
  const rows: Row[] = [];
  let weight = 0;
  let volume = 0;

  // Last stop first, at the nose.
  const order = stacksByStop.map((stacks, stop) => ({ stacks, stop })).reverse();
  for (const { stacks, stop } of order) {
    const oriented = stacks.map((stack) => ({ stack, dims: orient(stack, truck, rules) }));
    if (oriented.some((o) => !o.dims)) return null;
    oriented.sort((a, b) => b.dims!.alongMm - a.dims!.alongMm || b.dims!.acrossMm - a.dims!.acrossMm);
    const firstRowOfStop = rows.length ? rows.length - 1 : 0;

    for (const { stack, dims } of oriented) {
      if (stack.heightMm > truck.innerHeightMm - rules.roofClearanceMm.value) return null;
      const { alongMm, acrossMm } = dims!;
      // First fit among this stop's rows (and the last row of the stop before).
      let row = rows.slice(firstRowOfStop).find((r) => r.usedAcross + acrossMm <= truck.innerWidthMm && alongMm <= r.depth);
      if (!row) {
        row = { depth: alongMm, usedAcross: 0, stacks: [] };
        rows.push(row);
      }
      row.stacks.push({ stack, along: alongMm, across: acrossMm, stop, y: row.usedAcross });
      row.usedAcross += acrossMm;
      weight += stack.bottom.weightKg + (stack.top?.weightKg ?? 0) + (stack.supportWeightKg ?? 0);
      volume += stack.bottom.goodsVolumeM3 + (stack.top?.goodsVolumeM3 ?? 0);
    }
  }

  const usedLengthMm = rows.reduce((s, r) => s + r.depth, 0);
  if (usedLengthMm > truck.innerLengthMm || weight > truck.maxPayloadKg) return null;

  const placed: PlacedStack[] = [];
  let x = 0;
  rows.forEach((row, i) => {
    // Centre each row across the truck, so the load sits on the centreline and not against one wall.
    const margin = (truck.innerWidthMm - row.usedAcross) / 2;
    for (const s of row.stacks) {
      placed.push({ ...s.stack, xMm: x, yMm: margin + s.y, alongMm: s.along, acrossMm: s.across, row: i + 1, stop: s.stop + 1 });
    }
    x += row.depth;
  });
  const footprint = placed.reduce((s, p) => s + p.alongMm * p.acrossMm, 0);
  return {
    truck,
    stacks: placed,
    rows: rows.length,
    usedLengthMm,
    weightKg: round(weight, 1),
    goodsVolumeM3: round(volume, 3),
    floorUse: round(footprint / (truck.innerLengthMm * truck.innerWidthMm), 3),
    volumeUse: round((volume * 1e9) / (truck.innerLengthMm * truck.innerWidthMm * truck.innerHeightMm), 3),
  };
}
