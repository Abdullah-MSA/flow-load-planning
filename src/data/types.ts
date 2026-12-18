/**
 * Domain model.
 *
 * A customer order is spread across one or more pallets. Every pallet belongs
 * to exactly one order and stands on the trailer floor in exactly one position.
 *
 * Pallets are not interchangeable slots: an American pallet covers 1219 x 1016
 * mm of floor, a Euro pallet 1200 x 800, and a custom pallet whatever the
 * customer declares. Truck capacity is therefore a *result* of the geometry,
 * never a number typed into the truck record.
 *
 * Dimensions are held in millimetres throughout — the unit shipping paperwork
 * uses, and the only one that avoids rounding drift when pallets are packed
 * against a 13 600 mm trailer.
 */

export type Priority = "High" | "Medium" | "Standard";

/** A = American / GMA, E = Euro, C = customer-specified */
export type PalletType = "A" | "E" | "C";

/** Footprint of a pallet base, in millimetres. */
export interface Footprint {
  lengthMm: number;
  widthMm: number;
}

/** The two standardised footprints. Custom pallets are measured, not looked up. */
export const PALLET_SPECS: Record<"A" | "E", Footprint & { name: string }> = {
  A: { lengthMm: 1219, widthMm: 1016, name: "American / GMA" },
  E: { lengthMm: 1200, widthMm: 800, name: "Euro" },
};

export const PALLET_TYPE_NAMES: Record<PalletType, string> = {
  A: "American / GMA",
  E: "Euro",
  C: "Custom",
};

/** The footprint a type implies, or null when the customer has to supply it. */
export const standardFootprint = (type: PalletType): Footprint | null =>
  type === "C" ? null : { ...PALLET_SPECS[type] };

/** The handling requirements of a customer order, kept as separate facts. */
export interface HandlingProfile {
  fragile: boolean;
  stackable: boolean;
  /** Required temperature range, or null when the goods need no cooling */
  temperature: string | null;
  ventilation: boolean;
  instructions: string;
}

/** Short labels for the active requirements, for chips and compact panels. */
export function handlingTags(handling: HandlingProfile): string[] {
  const tags: string[] = [];
  if (handling.temperature) tags.push(`Chilled ${handling.temperature}`);
  if (handling.fragile) tags.push("Fragile");
  if (!handling.stackable) tags.push("Non-stackable");
  if (handling.ventilation) tags.push("Ventilated");
  return tags.length ? tags : ["Standard"];
}

export const handlingSummary = (handling: HandlingProfile): string =>
  handlingTags(handling).join(" · ");

/**
 * One pallet.
 *
 * Footprint, height and weight are nullable because this is also the record the
 * customer fills in on the account screen: an A or E pallet arrives with its
 * footprint already known, a C pallet arrives empty, and height and weight are
 * declared per order. Nothing may be planned until they are all present.
 */
export interface Pallet {
  /** A02 — the type letter, then a number unique across the whole shipment */
  id: string;
  /** The order this pallet belongs to — ORD-1002 */
  orderId: string;
  type: PalletType;
  /** Index of this pallet inside its own order, 1-based */
  indexInOrder: number;
  /** Standard for A and E, declared by the customer for C */
  footprintMm: Footprint | null;
  /** Total loaded height including the deck, in millimetres */
  heightMm: number | null;
  weightKg: number | null;
  stackable: boolean;
  /** Short handling label inherited from the order */
  handlingLabel: string;
}

/** A pallet with every measurement present — the only kind that can be planned. */
export interface MeasuredPallet extends Pallet {
  footprintMm: Footprint;
  heightMm: number;
  weightKg: number;
}

export const isMeasured = (pallet: Pallet): pallet is MeasuredPallet =>
  pallet.footprintMm !== null && pallet.heightMm !== null && pallet.weightKg !== null;

export interface CustomerOrder {
  /** ORD-1001 */
  id: string;
  customer: string;
  /** Hub JED-02 */
  destination: string;
  /** How many pallets this order is spread across */
  palletCount: number;
  priority: Priority;
  /** Dispatch deadline, used only to break ties between equal plans */
  dispatchDeadline: string;
  handling: HandlingProfile;
  readiness: "Ready" | "Preparing";
  /** One consistent colour for every pallet of this order, across all screens */
  color: string;
  pallets: Pallet[];
}

export interface Truck {
  /** T-04 */
  id: string;
  type: string;
  /** Usable load space, in millimetres */
  innerLengthMm: number;
  innerWidthMm: number;
  innerHeightMm: number;
  weightCapacityKg: number;
  availability: "Available" | "In Transit" | "Maintenance";
  destination: string;
  /** Refrigeration unit on board */
  refrigerated: boolean;
  /** Curtain sides give the load air flow */
  ventilated: boolean;
  /** Every hub a multi-drop truck calls at; absent = only `destination` */
  stops?: string[];
}

/** The hubs a truck may carry orders for. */
export const truckStops = (truck: Truck): string[] => truck.stops ?? [truck.destination];

/**
 * A place on the trailer floor.
 *
 * The floor is filled as transverse rows running from the nose to the door.
 * Row 1 is against the headboard; column 1 is the near side. `code` is what
 * the dock sees — R2-C4 — and the millimetre fields are what the twin and the
 * axle calculation read.
 */
export interface Position {
  /** R2-C4 */
  code: string;
  /** 1 = nose of the trailer */
  row: number;
  /** 1 = near side */
  col: number;
  /** Centre of the pallet, measured from the headboard */
  xCenterMm: number;
  /** Centre of the pallet across the trailer, 0 = centreline */
  yCenterMm: number;
  /** Footprint as laid down: along the trailer, and across it */
  depthMm: number;
  acrossMm: number;
  /** Height of the pallet's base above the floor; absent or 0 = on the floor */
  zMm?: number;
  /** 2 = carried above another pallet */
  level?: 1 | 2;
  /** What carries a level-2 pallet */
  support?: "sledge" | "stacker" | null;
  /** Floor width the whole stack takes, stacker posts included */
  stackWidthMm?: number;
}

/** One pallet placed in one position, with its loading and unloading order */
export interface PlacedPallet {
  pallet: MeasuredPallet;
  order: CustomerOrder;
  position: Position;
  loadingSequence: number;
  unloadingSequence: number;
}

export const orderTotalWeight = (order: CustomerOrder): number =>
  order.pallets.reduce((sum, pallet) => sum + (pallet.weightKg ?? 0), 0);

/** The pallet types present in an order, in a stable order — "A · E · C" */
export const orderTypeSummary = (order: CustomerOrder): string =>
  (["A", "E", "C"] as const)
    .filter((type) => order.pallets.some((pallet) => pallet.type === type))
    .join(" · ");

/** Can this truck carry the goods in this order? */
export const truckSuitsOrder = (truck: Truck, order: CustomerOrder): boolean =>
  (!order.handling.temperature || truck.refrigerated) &&
  (!order.handling.ventilation || truck.ventilated);

// ------------------------------------------------------------- completion

/**
 * "Submitted" is not derived — an order carries it once the customer has handed
 * the shipment to Flow. Everything else falls out of what is on the record.
 */
export type CompletionStatus = "Incomplete" | "Ready" | "Validated" | "Submitted";

export interface OrderCompletion {
  status: CompletionStatus;
  /** Short, specific messages — "Custom pallet data incomplete" */
  issues: string[];
}

/**
 * What is still missing before this order can be planned.
 *
 * Derived rather than stored, so it can never drift out of step with an edit
 * the customer just made.
 */
export function orderCompletion(order: CustomerOrder): OrderCompletion {
  const issues: string[] = [];

  if (order.pallets.length === 0) {
    issues.push("No pallets declared");
  }
  if (order.pallets.some((pallet) => pallet.type === "C" && !pallet.footprintMm)) {
    issues.push("Custom pallet data incomplete");
  }
  if (order.pallets.some((pallet) => pallet.heightMm === null)) {
    issues.push("Dimensions required");
  }
  if (order.pallets.some((pallet) => pallet.weightKg === null)) {
    issues.push("Weight required");
  }
  if (!order.destination) {
    issues.push("Destination required");
  }

  if (issues.length) return { status: "Incomplete", issues };
  return {
    status: order.readiness === "Ready" ? "Validated" : "Ready",
    issues: [],
  };
}

export const isPlannable = (order: CustomerOrder): boolean =>
  orderCompletion(order).status !== "Incomplete";
