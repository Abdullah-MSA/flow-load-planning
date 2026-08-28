import { describe, expect, it } from "vitest";

import { TRUCK } from "../data/dataset";
import type { MeasuredPallet, Truck } from "../data/types";
import { PALLET_SPECS } from "../data/types";
import {
  LATERAL_CLEARANCE_MM,
  ROW_CLEARANCE_MM,
  bestLayout,
  groupPallets,
  maxPalletsOfType,
  orientationsFor,
  packRows,
  palletsAcross,
  positionsFor,
} from "./geometry";

const trailer: Truck = TRUCK;

const pallet = (
  id: string,
  type: MeasuredPallet["type"],
  lengthMm: number,
  widthMm: number,
  heightMm = 1500,
  weightKg = 500,
): MeasuredPallet => ({
  id,
  orderId: "ORD-TEST",
  type,
  indexInOrder: 1,
  footprintMm: { lengthMm, widthMm },
  heightMm,
  weightKg,
  stackable: true,
  handlingLabel: "Standard",
});

const euro = (id: string) => pallet(id, "E", PALLET_SPECS.E.lengthMm, PALLET_SPECS.E.widthMm);
const gma = (id: string) => pallet(id, "A", PALLET_SPECS.A.lengthMm, PALLET_SPECS.A.widthMm);

const many = (
  n: number,
  make: (id: string) => MeasuredPallet,
  orderId = "ORD-TEST",
) => Array.from({ length: n }, (_, i) => ({ ...make(`X${i + 1}`), orderId }));

describe("standard trailer capacities", () => {
  it("holds 33 Euro pallets loaded Euro-only", () => {
    expect(maxPalletsOfType("E", trailer)).toBe(33);
  });

  it("holds 26 American pallets loaded American-only", () => {
    expect(maxPalletsOfType("A", trailer)).toBe(26);
  });

  it("derives capacity from the trailer, not from a stored number", () => {
    const shortTrailer: Truck = { ...trailer, innerLengthMm: 7200 };
    expect(maxPalletsOfType("E", shortTrailer)).toBe(16); // 2 across x 8 rows beats 3 across x 5
  });
});

describe("across the width", () => {
  it("fits three Euro pallets on their 800 mm face", () => {
    expect(palletsAcross(800, trailer.innerWidthMm)).toBe(3);
  });

  it("fits two Euro pallets on their 1200 mm face", () => {
    expect(palletsAcross(1200, trailer.innerWidthMm)).toBe(2);
  });

  it("fits two American pallets on their 1219 mm face, with 12 mm to spare", () => {
    expect(palletsAcross(1219, trailer.innerWidthMm)).toBe(2);
    expect(2 * 1219 + LATERAL_CLEARANCE_MM).toBeLessThanOrEqual(trailer.innerWidthMm);
  });

  it("refuses a pallet wider than the trailer", () => {
    expect(palletsAcross(2600, trailer.innerWidthMm)).toBe(0);
  });
});

describe("orientation is chosen against the actual count", () => {
  it("turns four Euro pallets two across, because that is 800 mm shorter", () => {
    const layout = bestLayout(4, PALLET_SPECS.E, trailer.innerWidthMm)!;
    expect(layout.across).toBe(2);
    expect(layout.rows).toBe(2);
    expect(layout.depthMm).toBe(2 * (1200 - 400 + ROW_CLEARANCE_MM)); // 2 x 830
  });

  it("turns six Euro pallets three across", () => {
    const layout = bestLayout(6, PALLET_SPECS.E, trailer.innerWidthMm)!;
    expect(layout.across).toBe(3);
    expect(layout.rows).toBe(2);
    expect(layout.depthMm).toBe(2460);
  });

  it("turns nine Euro pallets three across, in three full rows", () => {
    const layout = bestLayout(9, PALLET_SPECS.E, trailer.innerWidthMm)!;
    expect(layout.across).toBe(3);
    expect(layout.rows).toBe(3);
    expect(layout.depthMm).toBe(3690);
  });

  it("leads American pallets with their long side, two across", () => {
    const layout = bestLayout(4, PALLET_SPECS.A, trailer.innerWidthMm)!;
    expect(layout.orientation.acrossMm).toBe(1219);
    expect(layout.across).toBe(2);
    expect(layout.depthMm).toBe(2092);
  });

  it("offers one orientation for a square footprint", () => {
    expect(orientationsFor({ lengthMm: 1100, widthMm: 1100 })).toHaveLength(1);
  });

  it("cannot lay down a pallet that does not fit the width", () => {
    expect(bestLayout(1, { lengthMm: 3000, widthMm: 2900 }, trailer.innerWidthMm)).toBeNull();
  });
});

describe("grouping", () => {
  it("splits an order into runs that can share a row", () => {
    const groups = groupPallets("ORD-1", [euro("E01"), euro("E02"), gma("A03")]);
    expect(groups.map((g) => g.type)).toEqual(["E", "A"]);
    expect(groups[0].pallets).toHaveLength(2);
  });

  it("keeps one run when the footprint never changes", () => {
    expect(groupPallets("ORD-1", many(9, euro))).toHaveLength(1);
  });
});

describe("packing", () => {
  it("packs 33 Euro pallets into 11 rows and reports the floor used", () => {
    const result = packRows(groupPallets("ORD-1", many(33, euro)), trailer);
    expect(result.fits).toBe(true);
    expect(result.rows).toHaveLength(11);
    expect(result.usedLengthMm).toBe(13530);
  });

  it("refuses a 34th Euro pallet", () => {
    const result = packRows(groupPallets("ORD-1", many(34, euro)), trailer);
    expect(result.fits).toBe(false);
    expect(result.reason).toContain("floor");
  });

  it("packs 26 American pallets into 13 rows", () => {
    const result = packRows(groupPallets("ORD-1", many(26, gma)), trailer);
    expect(result.fits).toBe(true);
    expect(result.rows).toHaveLength(13);
    expect(result.usedLengthMm).toBe(13598);
  });

  it("rejects a pallet that will not clear the roof", () => {
    const tall = pallet("C01", "C", 1200, 1000, 2900);
    const result = packRows(groupPallets("ORD-1", [tall]), trailer);
    expect(result.fits).toBe(false);
    expect(result.reason).toContain("roof");
  });

  it("never mixes two orders into one row", () => {
    const groups = [
      ...groupPallets("ORD-1", many(2, euro, "ORD-1")),
      ...groupPallets("ORD-2", many(2, euro, "ORD-2")),
    ];
    const result = packRows(groups, trailer);
    for (const row of result.rows) {
      const orderIds = new Set(row.pallets.map((p) => p.orderId));
      expect(orderIds.size).toBe(1);
      expect(row.orderId).toBe([...orderIds][0]);
    }
  });
});

describe("positions", () => {
  it("numbers rows from the headboard and columns from the near side", () => {
    const result = packRows(groupPallets("ORD-1", many(6, euro)), trailer);
    const first = positionsFor(result.rows[0]);
    expect(first.map((p) => p.code)).toEqual(["R1-C1", "R1-C2", "R1-C3"]);

    const second = positionsFor(result.rows[1]);
    expect(second[0].code).toBe("R2-C1");
    expect(second[0].xCenterMm).toBeGreaterThan(first[0].xCenterMm);
  });

  it("centres a row across the trailer", () => {
    const result = packRows(groupPallets("ORD-1", many(3, euro)), trailer);
    const row = positionsFor(result.rows[0]);
    const centres = row.map((p) => p.yCenterMm);
    expect(centres[1]).toBeCloseTo(0, 6);
    expect(centres[0]).toBeCloseTo(-centres[2], 6);
  });

  it("keeps every pallet inside the trailer width", () => {
    const result = packRows(groupPallets("ORD-1", many(33, euro)), trailer);
    for (const row of result.rows) {
      for (const position of positionsFor(row)) {
        const edge = Math.abs(position.yCenterMm) + position.acrossMm / 2;
        expect(edge).toBeLessThanOrEqual(trailer.innerWidthMm / 2);
      }
    }
  });
});
