/**
 * The working data set: ten ready customer orders for Hub JED-02, spread across
 * pallets, and the trucks available to carry them.
 *
 * Truck T-104 holds 70 pallet slots, and several different combinations of
 * these orders fill all 70 — which is what gives the priority tie-break
 * something to decide.
 *
 * Replace this module with a feed from the order system and nothing else
 * changes: everything downstream reads these types.
 */

import type { CustomerOrder, HandlingProfile, Pallet, Priority, Truck } from "./types";
import { handlingSummary } from "./types";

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
  "#4B5563", // slate
  "#C2410C", // burnt orange
];

const STANDARD: HandlingProfile = {
  fragile: false,
  stackable: true,
  temperature: null,
  ventilation: false,
  instructions: "No special handling required.",
};

interface OrderSeed {
  id: string;
  customer: string;
  palletCount: number;
  priority: Priority;
  deadline: string;
  handling: HandlingProfile;
  palletType: string;
  /** Weight range per pallet, kg */
  weight: [number, number];
  height: number;
}

const ORDER_SEEDS: OrderSeed[] = [
  {
    id: "ORD-1001",
    customer: "Al Noor Trading",
    palletCount: 18,
    priority: "High",
    deadline: "Today 14:00",
    handling: STANDARD,
    palletType: "Euro pallet",
    weight: [280, 340],
    height: 150,
  },
  {
    id: "ORD-1002",
    customer: "Gulf Materials Co.",
    palletCount: 15,
    priority: "High",
    deadline: "Today 15:30",
    handling: {
      fragile: true,
      stackable: false,
      temperature: null,
      ventilation: false,
      instructions: "Glassware — do not stack, keep upright.",
    },
    palletType: "Euro pallet",
    weight: [210, 265],
    height: 135,
  },
  {
    id: "ORD-1003",
    customer: "Red Sea Foods",
    palletCount: 12,
    priority: "High",
    deadline: "Today 16:00",
    handling: {
      fragile: false,
      stackable: true,
      temperature: "2-8 °C",
      ventilation: false,
      instructions: "Chilled goods — keep the reefer running during loading.",
    },
    palletType: "Insulated pallet",
    weight: [320, 400],
    height: 160,
  },
  {
    id: "ORD-1004",
    customer: "Najd Distribution",
    palletCount: 10,
    priority: "Medium",
    deadline: "Today 18:00",
    handling: STANDARD,
    palletType: "Euro pallet",
    weight: [250, 310],
    height: 145,
  },
  {
    id: "ORD-1005",
    customer: "Sidra Retail",
    palletCount: 8,
    priority: "Medium",
    deadline: "Today 18:30",
    handling: {
      fragile: false,
      stackable: true,
      temperature: null,
      ventilation: true,
      instructions: "Fresh produce — needs air flow, curtain sides only.",
    },
    palletType: "Mesh pallet",
    weight: [180, 230],
    height: 155,
  },
  {
    id: "ORD-1006",
    customer: "Yasmin Stores",
    palletCount: 7,
    priority: "Medium",
    deadline: "Today 19:00",
    handling: STANDARD,
    palletType: "Euro pallet",
    weight: [240, 300],
    height: 140,
  },
  {
    id: "ORD-1007",
    customer: "Waha Markets",
    palletCount: 5,
    priority: "Standard",
    deadline: "Tomorrow 09:00",
    handling: STANDARD,
    palletType: "Euro pallet",
    weight: [260, 320],
    height: 145,
  },
  {
    id: "ORD-1008",
    customer: "Horizon Supplies",
    palletCount: 22,
    priority: "Standard",
    deadline: "Tomorrow 11:00",
    handling: STANDARD,
    palletType: "Euro pallet",
    weight: [230, 290],
    height: 150,
  },
  {
    id: "ORD-1009",
    customer: "Diyar Group",
    palletCount: 14,
    priority: "Standard",
    deadline: "Tomorrow 13:00",
    handling: STANDARD,
    palletType: "Euro pallet",
    weight: [270, 330],
    height: 148,
  },
  {
    id: "ORD-1010",
    customer: "Rabie Logistics",
    palletCount: 9,
    priority: "Standard",
    deadline: "Tomorrow 15:00",
    handling: {
      fragile: false,
      stackable: false,
      temperature: null,
      ventilation: false,
      instructions: "Oversized crates — floor row only.",
    },
    palletType: "Custom pallet",
    weight: [300, 380],
    height: 175,
  },
];

/** Deterministic, so pallet weights stay identical between runs */
function seededValue(seed: number, min: number, max: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  const fraction = x - Math.floor(x);
  return Math.round(min + fraction * (max - min));
}

/**
 * Pallet IDs run continuously across orders in order sequence:
 * ORD-1001 -> PLT-001..018, ORD-1002 -> PLT-019..033, and so on.
 */
function buildOrders(): CustomerOrder[] {
  let palletNumber = 0;

  return ORDER_SEEDS.map((seed, orderIndex) => {
    const label = handlingSummary(seed.handling);
    const pallets: Pallet[] = [];

    for (let i = 1; i <= seed.palletCount; i += 1) {
      palletNumber += 1;
      pallets.push({
        id: `PLT-${String(palletNumber).padStart(3, "0")}`,
        orderId: seed.id,
        indexInOrder: i,
        weightKg: seededValue(palletNumber, seed.weight[0], seed.weight[1]),
        dimensions: { length: 120, width: 100, height: seed.height },
        stackable: seed.handling.stackable,
        handlingLabel: label,
      });
    }

    return {
      id: seed.id,
      customer: seed.customer,
      destination: "Hub JED-02",
      palletCount: seed.palletCount,
      priority: seed.priority,
      dispatchDeadline: seed.deadline,
      handling: seed.handling,
      readiness: "Ready" as const,
      palletType: seed.palletType,
      color: ORDER_COLORS[orderIndex % ORDER_COLORS.length],
      pallets,
    };
  });
}

export const ORDERS: CustomerOrder[] = buildOrders();

export const TRUCKS: Truck[] = [
  {
    id: "T-104",
    type: "Reefer curtainsider 13.6 m",
    palletCapacity: 70,
    weightCapacityKg: 24000,
    availability: "Available",
    destination: "Hub JED-02",
    refrigerated: true,
    ventilated: true,
  },
  {
    id: "T-108",
    type: "Box trailer 12.0 m",
    palletCapacity: 60,
    weightCapacityKg: 22000,
    availability: "Available",
    destination: "Hub JED-02",
    refrigerated: false,
    ventilated: false,
  },
  {
    id: "T-112",
    type: "Reefer curtainsider 13.6 m",
    palletCapacity: 70,
    weightCapacityKg: 24000,
    availability: "In Transit",
    destination: "Hub RUH-01",
    refrigerated: true,
    ventilated: true,
  },
];

export const HUB = "Hub JED-02";

export const findOrder = (id: string): CustomerOrder | undefined =>
  ORDERS.find((order) => order.id === id);
