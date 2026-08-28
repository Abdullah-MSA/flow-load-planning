/**
 * The working data set.
 *
 * One customer account — Al Saif Steel Transport — with five orders waiting to move to
 * Hub JED-02, and the trailer booked to carry them. The orders deliberately mix
 * American, Euro and custom pallets, because a real shipment does: a company
 * ships on whatever its suppliers palletised the goods on.
 *
 * One order arrives incomplete, which is the normal state of shipping paperwork
 * and the reason the shipment screen exists. ORD-1005 — the custom pallets —
 * has no measurements at all: a C pallet is whatever the customer built, so
 * nothing can be looked up for it. It cannot be planned until they supply them.
 *
 * Replace this module with a feed from the order system and nothing else
 * changes: everything downstream reads these types.
 */

import type { CustomerOrder, HandlingProfile, Pallet, PalletType, Priority, Truck } from "./types";
import { handlingSummary, standardFootprint } from "./types";

/** One distinct colour per order, reused on every screen */
const ORDER_COLORS = [
  "#F43F46", // coral
  "#174A7E", // navy
  "#0E9F6E", // green
  "#B45309", // amber
  "#7C3AED", // violet
  "#0891B2", // teal
  "#BE185D", // magenta
  "#4D7C0F", // olive
];

export const HUB = "Hub JED-02";

/** The signed-in account: the person, their company, and the customer number. */
export const ACCOUNT = {
  contact: "Abdullah Saif",
  company: "Al Saif Steel Transport",
  activity: "Steel and iron transportation",
  id: "ACC-4471",
};

/** Initials for the account avatar — "AS" for Al Saif Steel Transport. */
export const accountInitials = (company: string): string =>
  company
    .split(/\s+/)
    .filter((word) => /^[A-Za-z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");

const STANDARD: HandlingProfile = {
  fragile: false,
  stackable: true,
  temperature: null,
  ventilation: false,
  instructions: "No special handling required.",
};

interface OrderSeed {
  id: string;
  /** Pallets in the order they were palletised, by type */
  composition: Array<{ type: PalletType; count: number }>;
  priority: Priority;
  deadline: string;
  handling: HandlingProfile;
  /** Loaded height in millimetres, or null when the customer has not declared it */
  heightMm: number | null;
  /** Declared weight per pallet in kg, or null when undeclared */
  weightKg: number | null;
}

const ORDER_SEEDS: OrderSeed[] = [
  {
    id: "ORD-1001",
    composition: [{ type: "E", count: 9 }],
    priority: "High",
    deadline: "Today 14:00",
    handling: STANDARD,
    heightMm: 1450,
    weightKg: 720,
  },
  {
    id: "ORD-1002",
    composition: [{ type: "E", count: 6 }],
    priority: "High",
    deadline: "Today 15:30",
    handling: {
      fragile: true,
      stackable: false,
      temperature: null,
      ventilation: false,
      instructions: "Glassware — do not stack, keep upright.",
    },
    heightMm: 1350,
    weightKg: 560,
  },
  {
    id: "ORD-1003",
    composition: [{ type: "A", count: 4 }],
    priority: "High",
    deadline: "Today 16:00",
    handling: {
      fragile: false,
      stackable: true,
      temperature: "2-8 °C",
      ventilation: false,
      instructions: "Chilled goods — keep the reefer running during loading.",
    },
    heightMm: 1600,
    weightKg: 880,
  },
  {
    id: "ORD-1004",
    composition: [{ type: "A", count: 6 }],
    priority: "Medium",
    deadline: "Today 18:00",
    handling: {
      fragile: false,
      stackable: true,
      temperature: null,
      ventilation: true,
      instructions: "Fresh produce — needs air flow, curtain sides only.",
    },
    heightMm: 1500,
    weightKg: 640,
  },
  {
    id: "ORD-1005",
    composition: [{ type: "C", count: 2 }],
    priority: "Medium",
    deadline: "Today 18:30",
    handling: {
      fragile: false,
      stackable: false,
      temperature: null,
      ventilation: false,
      instructions: "Oversized crates — floor row only, no stacking.",
    },
    heightMm: null, // custom pallets arrive with nothing declared
    weightKg: null,
  },
];

/**
 * Pallet numbers run continuously across the whole shipment, and the type
 * letter rides in front of the number: E01 … E15, A16 … A25, C26, C27.
 *
 * The number alone identifies the pallet, so a scanner never has to know what
 * kind of pallet it is looking at — and the letter still tells a loader at a
 * glance whether it is about to eat 800 mm or 1 016 mm of floor.
 */
function buildOrders(): CustomerOrder[] {
  let palletNumber = 0;

  return ORDER_SEEDS.map((seed, orderIndex) => {
    const label = handlingSummary(seed.handling);
    const pallets: Pallet[] = [];
    let indexInOrder = 0;

    for (const run of seed.composition) {
      for (let i = 0; i < run.count; i += 1) {
        palletNumber += 1;
        indexInOrder += 1;
        pallets.push({
          id: `${run.type}${String(palletNumber).padStart(2, "0")}`,
          orderId: seed.id,
          type: run.type,
          indexInOrder,
          footprintMm: standardFootprint(run.type),
          heightMm: seed.heightMm,
          weightKg: seed.weightKg,
          stackable: seed.handling.stackable,
          handlingLabel: label,
        });
      }
    }

    return {
      id: seed.id,
      customer: ACCOUNT.company,
      destination: HUB,
      palletCount: pallets.length,
      priority: seed.priority,
      dispatchDeadline: seed.deadline,
      handling: seed.handling,
      readiness: "Ready" as const,
      color: ORDER_COLORS[orderIndex % ORDER_COLORS.length],
      pallets,
    };
  });
}

export const ORDERS: CustomerOrder[] = buildOrders();

/** A standard single-deck semi-trailer: 13.60 x 2.48 x 2.70 m of load space. */
export const TRUCKS: Truck[] = [
  {
    id: "T-04",
    type: "Reefer curtainsider 13.6 m",
    innerLengthMm: 13600,
    innerWidthMm: 2480,
    innerHeightMm: 2700,
    weightCapacityKg: 24000,
    availability: "Available",
    destination: HUB,
    refrigerated: true,
    ventilated: true,
  },
  {
    id: "T-08",
    type: "Box trailer 13.6 m",
    innerLengthMm: 13600,
    innerWidthMm: 2480,
    innerHeightMm: 2700,
    weightCapacityKg: 24000,
    availability: "Available",
    destination: "Hub RUH-01",
    refrigerated: false,
    ventilated: false,
  },
];

/** The trailer this account's shipment is booked onto. */
export const TRUCK = TRUCKS[0];

/** Load plans are named after the truck they are built for. */
export const planIdFor = (truckId: string): string => `LP-1${truckId.replace(/\D/g, "")}`;

/**
 * Pallets staged in the same yard that belong to somebody else's load.
 *
 * They exist so a mis-scan on the dock can be answered properly. Telling a
 * loader "wrong pallet" is not useful; telling them the pallet in their forks
 * belongs to plan LP-108 on truck T-08 sends it back to the right lane.
 */
export interface ForeignPallet {
  palletId: string;
  orderId: string;
  planId: string;
  truckId: string;
  destination: string;
}

export const FOREIGN_PALLETS: ForeignPallet[] = [
  { palletId: "A31", orderId: "ORD-2140", planId: "LP-108", truckId: "T-08", destination: "Hub RUH-01" },
  { palletId: "A32", orderId: "ORD-2140", planId: "LP-108", truckId: "T-08", destination: "Hub RUH-01" },
  { palletId: "E33", orderId: "ORD-2141", planId: "LP-108", truckId: "T-08", destination: "Hub RUH-01" },
  { palletId: "E34", orderId: "ORD-2141", planId: "LP-108", truckId: "T-08", destination: "Hub RUH-01" },
  { palletId: "C35", orderId: "ORD-2142", planId: "LP-108", truckId: "T-08", destination: "Hub RUH-01" },
];

export const findForeignPallet = (id: string): ForeignPallet | undefined =>
  FOREIGN_PALLETS.find((pallet) => pallet.palletId.toUpperCase() === id.trim().toUpperCase());

export const findOrder = (orders: CustomerOrder[], id: string): CustomerOrder | undefined =>
  orders.find((order) => order.id === id);

/**
 * Dock supervisors who can authorise a manual confirmation.
 *
 * A PIN that is checked against a list is a control; a PIN box that accepts
 * anything is a formality with a keypad drawn on it. The list is short because
 * a shift has a handful of people who can sign for a bypassed scan.
 */
export interface Supervisor {
  id: string;
  name: string;
  pin: string;
}

export const SUPERVISORS: Supervisor[] = [
  { id: "SUP-207", name: "R. Haddad", pin: "4417" },
  { id: "SUP-311", name: "N. Otaibi", pin: "2290" },
];

export const findSupervisor = (pin: string): Supervisor | undefined =>
  SUPERVISORS.find((supervisor) => supervisor.pin === pin.trim());
