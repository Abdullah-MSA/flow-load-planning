/**
 * Floor geometry: how many pallets actually fit, and where they stand.
 *
 * A trailer is not a grid of interchangeable slots. It is 13 600 mm of floor,
 * 2 480 mm wide, and what fits depends on the footprint of each pallet and
 * which way round it is turned.
 *
 * Loading is done as transverse rows running from the headboard to the doors.
 * A row holds one pallet type in one orientation — that is how a forklift
 * driver builds a load, and it is what makes a row of pallets sit square
 * against the one in front of it. Choosing the orientation per row is what
 * makes the standard capacities fall out on their own:
 *
 *   Euro 1200 x 800, short side leading   3 across x 11 rows = 33
 *   GMA  1219 x 1016, long side leading   2 across x 13 rows = 26
 *
 * Neither number is written down anywhere. Both are computed.
 *
 * The clearances below are why those figures land where the industry says they
 * do. Seventeen Euro pallets at exactly 800 mm would measure 13 600 mm and
 * "fit" on paper, but nothing can be loaded with zero gap: a driver needs a
 * hand's width to set a pallet down and the doors need room to close.
 */

import type { Footprint, MeasuredPallet, PalletType, Position, Truck } from "../data/types";
import { PALLET_SPECS } from "../data/types";

/** Gap left behind every row, and between pallets across the width */
export const ROW_CLEARANCE_MM = 30;
export const LATERAL_CLEARANCE_MM = 30;

export interface Orientation {
  /** The footprint dimension running across the trailer */
  acrossMm: number;
  /** The footprint dimension running along the trailer */
  depthMm: number;
}

/** Both ways a footprint can be turned — one way, when it is square. */
export function orientationsFor(footprint: Footprint): Orientation[] {
  const { lengthMm, widthMm } = footprint;
  if (lengthMm === widthMm) {
    return [{ acrossMm: lengthMm, depthMm: widthMm }];
  }
  return [
    { acrossMm: lengthMm, depthMm: widthMm },
    { acrossMm: widthMm, depthMm: lengthMm },
  ];
}

/** How many pallets of this width stand side by side across the trailer. */
export const palletsAcross = (acrossMm: number, innerWidthMm: number): number =>
  Math.floor((innerWidthMm + LATERAL_CLEARANCE_MM) / (acrossMm + LATERAL_CLEARANCE_MM));

/** Floor length one row consumes, including the gap behind it. */
export const rowPitch = (depthMm: number): number => depthMm + ROW_CLEARANCE_MM;

export interface Layout {
  orientation: Orientation;
  /** Pallets side by side in each row */
  across: number;
  /** Rows this many pallets need */
  rows: number;
  /** Floor length consumed, including the gap behind the last row */
  depthMm: number;
}

/**
 * The cheapest way to lay down `count` identical pallets.
 *
 * Cheapest means shortest run of floor. That is not always the orientation
 * that packs most densely in the abstract: four Euro pallets turned three
 * across need two rows and 2 460 mm, while turned two across they need two
 * rows and 1 660 mm. Six of them reverse the answer. So the choice is made
 * against the actual count, never from a table.
 */
export function bestLayout(
  count: number,
  footprint: Footprint,
  innerWidthMm: number,
): Layout | null {
  let best: Layout | null = null;

  for (const orientation of orientationsFor(footprint)) {
    const across = palletsAcross(orientation.acrossMm, innerWidthMm);
    if (across < 1) continue; // too wide to stand in this trailer at all

    const rows = Math.ceil(count / across);
    const depthMm = rows * rowPitch(orientation.depthMm);

    const better =
      !best ||
      depthMm < best.depthMm ||
      (depthMm === best.depthMm && across > best.across);

    if (better) best = { orientation, across, rows, depthMm };
  }

  return best;
}

/**
 * The most pallets of one standard type a trailer can hold, loaded on its own.
 *
 * This is the figure a planner quotes — 33 Euro, 26 American — and it is
 * derived here rather than stored, so changing the trailer changes it.
 */
export function maxPalletsOfType(type: "A" | "E", truck: Truck): number {
  const footprint = PALLET_SPECS[type];
  let best = 0;

  for (const orientation of orientationsFor(footprint)) {
    const across = palletsAcross(orientation.acrossMm, truck.innerWidthMm);
    const rows = Math.floor(truck.innerLengthMm / rowPitch(orientation.depthMm));
    best = Math.max(best, across * rows);
  }

  return best;
}

// ----------------------------------------------------------------- packing

/** A run of pallets from one order sharing a footprint, laid down together. */
export interface PalletGroup {
  orderId: string;
  type: PalletType;
  footprint: Footprint;
  pallets: MeasuredPallet[];
}

const footprintKey = (footprint: Footprint): string =>
  `${footprint.lengthMm}x${footprint.widthMm}`;

/**
 * Split an order's pallets into runs that can share a row.
 *
 * An order carrying both Euro and custom pallets becomes two groups. They are
 * still laid down back to back, so the order occupies one unbroken block of
 * the trailer.
 */
export function groupPallets(orderId: string, pallets: MeasuredPallet[]): PalletGroup[] {
  const groups: PalletGroup[] = [];

  for (const pallet of pallets) {
    const key = footprintKey(pallet.footprintMm);
    const open = groups.at(-1);

    if (open && open.type === pallet.type && footprintKey(open.footprint) === key) {
      open.pallets.push(pallet);
    } else {
      groups.push({
        orderId,
        type: pallet.type,
        footprint: pallet.footprintMm,
        pallets: [pallet],
      });
    }
  }

  return groups;
}

export interface PackedRow {
  /** 1 = against the headboard */
  index: number;
  orderId: string;
  type: PalletType;
  orientation: Orientation;
  /** Distance from the headboard to the front edge of this row */
  xStartMm: number;
  pallets: MeasuredPallet[];
}

export interface PackResult {
  rows: PackedRow[];
  /** Row count when `rows` is not filled in (a layout planned elsewhere) */
  rowCount?: number;
  /** Floor length consumed, including the gap behind the last row */
  usedLengthMm: number;
  /** Floor area covered by pallet footprints */
  usedAreaMm2: number;
  /** False when the load runs past the doors, or a pallet is too wide or too tall */
  fits: boolean;
  /** Why it does not fit, when it does not */
  reason: string | null;
}

/**
 * Depth of floor one order needs, on its own.
 *
 * Groups are packed into whole rows and never share a row with another order,
 * so an order's footprint on the trailer is the same wherever it is placed in
 * the sequence. That is what lets the optimiser treat a load as a sum.
 */
export function orderDepthMm(
  groups: PalletGroup[],
  innerWidthMm: number,
): number | null {
  let total = 0;

  for (const group of groups) {
    const layout = bestLayout(group.pallets.length, group.footprint, innerWidthMm);
    if (!layout) return null;
    total += layout.depthMm;
  }

  return total;
}

/**
 * Lay every group down in sequence and hand back the rows.
 *
 * Rows are numbered from the headboard, columns from the near side, and the
 * millimetre positions are the ones the twin renders and the axle calculation
 * reads. Nothing here decides *which* orders travel — that is the optimiser's
 * job. This decides where they stand once chosen.
 */
export function packRows(groups: PalletGroup[], truck: Truck): PackResult {
  const rows: PackedRow[] = [];
  let x = 0;
  let usedAreaMm2 = 0;
  let reason: string | null = null;

  for (const group of groups) {
    const tooTall = group.pallets.find((p) => p.heightMm > truck.innerHeightMm);
    if (tooTall) {
      reason = `${tooTall.id} stands ${tooTall.heightMm} mm, over the ${truck.innerHeightMm} mm roof`;
      break;
    }

    const layout = bestLayout(group.pallets.length, group.footprint, truck.innerWidthMm);
    if (!layout) {
      reason = `${group.pallets[0].id} is too wide for a ${truck.innerWidthMm} mm trailer`;
      break;
    }

    for (let r = 0; r < layout.rows; r += 1) {
      const slice = group.pallets.slice(r * layout.across, (r + 1) * layout.across);
      rows.push({
        index: rows.length + 1,
        orderId: group.orderId,
        type: group.type,
        orientation: layout.orientation,
        xStartMm: x,
        pallets: slice,
      });
      x += rowPitch(layout.orientation.depthMm);
      usedAreaMm2 += slice.length * group.footprint.lengthMm * group.footprint.widthMm;
    }
  }

  const overhang = x > truck.innerLengthMm;
  if (!reason && overhang) {
    reason = `Load runs to ${x} mm of ${truck.innerLengthMm} mm of floor`;
  }

  return {
    rows,
    usedLengthMm: x,
    usedAreaMm2,
    fits: reason === null,
    reason,
  };
}

/**
 * Turn packed rows into the positions the rest of the system reads.
 *
 * Row 1 is against the headboard and column 1 is the near side, so R2-C4 means
 * the fourth pallet across the second row back — which is exactly how a loader
 * would describe it out loud.
 */
export function positionsFor(row: PackedRow): Position[] {
  const { acrossMm, depthMm } = row.orientation;
  const count = row.pallets.length;
  const span = count * acrossMm + (count - 1) * LATERAL_CLEARANCE_MM;
  const left = -span / 2;

  return row.pallets.map((_, col) => ({
    code: `R${row.index}-C${col + 1}`,
    row: row.index,
    col: col + 1,
    xCenterMm: row.xStartMm + depthMm / 2,
    yCenterMm: left + col * (acrossMm + LATERAL_CLEARANCE_MM) + acrossMm / 2,
    depthMm,
    acrossMm,
  }));
}

/** Usable floor area of a trailer, in square millimetres. */
export const floorAreaMm2 = (truck: Truck): number =>
  truck.innerLengthMm * truck.innerWidthMm;
