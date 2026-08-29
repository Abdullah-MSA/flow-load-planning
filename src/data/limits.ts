/**
 * What the selected trailer will physically take.
 *
 * The maximum pallet is not a constant written down somewhere — it is whatever
 * the truck currently booked for the shipment can swallow. Change the truck and
 * the limits change with it, which is why they are derived here rather than
 * stored.
 *
 * Everything in and out is millimetres, like the rest of the system; the
 * customer screen converts to centimetres for display.
 */

import type { Footprint, Truck } from "./types";
import { formatCm } from "./units";

export interface DimensionLimits {
  maxLengthMm: number;
  maxWidthMm: number;
  maxHeightMm: number;
}

export const truckLimits = (truck: Truck): DimensionLimits => ({
  maxLengthMm: truck.innerLengthMm,
  maxWidthMm: truck.innerWidthMm,
  maxHeightMm: truck.innerHeightMm,
});

export interface DimensionBreach {
  /** Which measurement is over — named as the customer's field is named */
  field: "Length" | "Width" | "Height";
  valueMm: number;
  limitMm: number;
  /** "Length 1400 cm exceeds truck length 1360 cm" */
  message: string;
}

const breach = (
  field: DimensionBreach["field"],
  valueMm: number,
  limitMm: number,
): DimensionBreach => ({
  field,
  valueMm,
  limitMm,
  message: `${field} ${formatCm(valueMm)} exceeds truck ${field.toLowerCase()} ${formatCm(limitMm)}`,
});

/**
 * Every way one pallet is too big for this trailer.
 *
 * A pallet is loaded either way round, so its footprint only fails on width
 * when *both* of its sides are wider than the trailer — a 1 200 x 800 pallet
 * fits a 1 000 mm trailer turned sideways, and calling that a breach would
 * reject loads that go on every day. The longer side is checked against the
 * trailer's length for the same reason.
 */
export function footprintBreaches(
  footprint: Footprint | null,
  heightMm: number | null,
  limits: DimensionLimits,
): DimensionBreach[] {
  const breaches: DimensionBreach[] = [];

  if (footprint) {
    const longer = Math.max(footprint.lengthMm, footprint.widthMm);
    const shorter = Math.min(footprint.lengthMm, footprint.widthMm);

    if (longer > limits.maxLengthMm) {
      breaches.push(breach("Length", longer, limits.maxLengthMm));
    }
    if (shorter > limits.maxWidthMm) {
      breaches.push(breach("Width", shorter, limits.maxWidthMm));
    }
  }

  if (heightMm !== null && heightMm > limits.maxHeightMm) {
    breaches.push(breach("Height", heightMm, limits.maxHeightMm));
  }

  return breaches;
}
