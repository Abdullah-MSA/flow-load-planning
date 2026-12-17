/**
 * FLOW's trucks, and the floor positions each one offers.
 *
 * FLOW quotes capacity as pallet counts: Lorry 14 short / 9 long, 40 ft
 * container 20 / 15, Dyna 6 / 5. Those counts are exactly what a tight grid
 * gives when every pallet faces the same way and the better of the two
 * orientations is chosen — e.g. a Lorry takes short pallets 1000 mm along the
 * truck and two abreast (2 x 1200 = 2400 mm), seven rows deep. Reproducing
 * them from the geometry, rather than typing them in, means a new truck or
 * pallet size gets a correct capacity without anyone counting by hand.
 */

import { DEFAULT_RULES, type FlowRules } from "./rules";

export interface FlowTruck {
  id: "Container40" | "Lorry" | "Dyna";
  name: string;
  nameAr: string;
  innerLengthMm: number;
  innerWidthMm: number;
  innerHeightMm: number;
  maxPayloadKg: number;
  /** Capacities as FLOW states them, for checking the geometry against */
  statedCapacity: { Short: number; Long: number };
  /** Orders per trip FLOW aims for */
  targetOrders: number;
}

export const FLOW_TRUCKS: FlowTruck[] = [
  {
    id: "Container40",
    name: "40 ft Container",
    nameAr: "كونتينر 40 قدم",
    innerLengthMm: 12032,
    innerWidthMm: 2352,
    innerHeightMm: 2393,
    maxPayloadKg: 26500,
    statedCapacity: { Short: 20, Long: 15 },
    targetOrders: 27,
  },
  {
    id: "Lorry",
    name: "Lorry",
    nameAr: "لوري",
    innerLengthMm: 7200,
    innerWidthMm: 2400,
    innerHeightMm: 2400,
    maxPayloadKg: 10000,
    statedCapacity: { Short: 14, Long: 9 },
    targetOrders: 13,
  },
  {
    id: "Dyna",
    name: "Dyna",
    nameAr: "دينا",
    innerLengthMm: 4300,
    innerWidthMm: 2050,
    innerHeightMm: 2000,
    maxPayloadKg: 4000,
    statedCapacity: { Short: 6, Long: 5 },
    targetOrders: 7,
  },
];

export interface FloorGrid {
  /** Pallet side laid along the truck */
  alongMm: number;
  /** Pallet side laid across the truck */
  acrossMm: number;
  rows: number;
  perRow: number;
  positions: number;
}

/** The tight grid with the most positions for one pallet size on one truck floor. */
export function floorGrid(truck: FlowTruck, kind: "Short" | "Long", rules: FlowRules = DEFAULT_RULES): FloorGrid {
  const { lengthMm, widthMm } = rules.pallets[kind].value;
  const options: FloorGrid[] = [
    [lengthMm, widthMm],
    [widthMm, lengthMm],
  ].map(([alongMm, acrossMm]) => {
    const rows = Math.floor(truck.innerLengthMm / alongMm);
    const perRow = Math.floor(truck.innerWidthMm / acrossMm);
    return { alongMm, acrossMm, rows, perRow, positions: rows * perRow };
  });
  return options.reduce((best, option) => (option.positions > best.positions ? option : best));
}
