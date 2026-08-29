/**
 * Units at the customer boundary.
 *
 * The system is millimetres end to end — the geometry, the packer, the axle
 * arithmetic and the twin all read millimetres, and none of that changes.
 * Customers do not think in millimetres, though; a crate is "a hundred and
 * twenty by eighty", not "1200 by 800". So the shipment screen asks in
 * centimetres and converts here, at the edge, once.
 *
 * This module is the whole of that boundary. Nothing downstream of it sees a
 * centimetre, and nothing upstream of it has to know the internal unit.
 */

export const MM_PER_CM = 10;

/**
 * Centimetres in, millimetres out.
 *
 * Rounded, because the field accepts a decimal — a standard American pallet is
 * 121.9 cm, and 1218.9999 mm is not a number anyone wants in a load plan.
 */
export const cmToMm = (cm: number): number => Math.round(cm * MM_PER_CM);

/**
 * Millimetres in, centimetres out.
 *
 * Kept to one decimal: that is the precision a tape measure gives, and it is
 * enough to show 1219 mm back as the 121.9 cm the customer would recognise.
 */
export const mmToCm = (mm: number): number => Math.round(mm) / MM_PER_CM;

/** The same conversions, tolerant of the empty field. */
export const cmToMmOrNull = (cm: number | null): number | null =>
  cm === null ? null : cmToMm(cm);

export const mmToCmOrNull = (mm: number | null): number | null =>
  mm === null ? null : mmToCm(mm);

/** How a measurement reads on a customer-facing screen. */
export const formatCm = (mm: number): string => `${mmToCm(mm)} cm`;
