/**
 * Domain model.
 *
 * A customer order is spread across one or more pallets.
 * Every pallet belongs to exactly one order and occupies one slot in a truck.
 * Truck capacity is counted in pallets.
 */

export type Priority = "High" | "Medium" | "Standard";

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

export interface Pallet {
  /** PLT-024 */
  id: string;
  /** The order this pallet belongs to — ORD-1002 */
  orderId: string;
  /** Index of this pallet inside its own order, 1-based */
  indexInOrder: number;
  weightKg: number;
  /** L x W x H in cm */
  dimensions: { length: number; width: number; height: number };
  stackable: boolean;
  /** Short handling label inherited from the order */
  handlingLabel: string;
}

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
  palletType: string;
  /** One consistent colour for every pallet of this order, across all screens */
  color: string;
  pallets: Pallet[];
}

export interface Truck {
  /** T-104 */
  id: string;
  type: string;
  palletCapacity: number;
  weightCapacityKg: number;
  availability: "Available" | "In Transit" | "Maintenance";
  destination: string;
  /** Refrigeration unit on board */
  refrigerated: boolean;
  /** Curtain sides give the load air flow */
  ventilated: boolean;
}

/** A physical slot inside the truck: rows A and B, positions 1..35 from nose to door */
export interface Position {
  /** A4 */
  code: string;
  row: "A" | "B";
  /** 1 = nose of the trailer, 35 = door */
  index: number;
}

/** One pallet placed in one slot, with its loading and unloading order */
export interface PlacedPallet {
  pallet: Pallet;
  order: CustomerOrder;
  position: Position;
  loadingSequence: number;
  unloadingSequence: number;
}

export const orderTotalWeight = (order: CustomerOrder): number =>
  order.pallets.reduce((sum, pallet) => sum + pallet.weightKg, 0);

/** Can this truck carry the goods in this order? */
export const truckSuitsOrder = (truck: Truck, order: CustomerOrder): boolean =>
  (!order.handling.temperature || truck.refrigerated) &&
  (!order.handling.ventilation || truck.ventilated);
