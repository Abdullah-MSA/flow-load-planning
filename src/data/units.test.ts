import { describe, expect, it } from "vitest";

import { TRUCK } from "./dataset";
import { footprintBreaches, truckLimits } from "./limits";
import { PALLET_SPECS } from "./types";
import { cmToMm, cmToMmOrNull, formatCm, mmToCm, mmToCmOrNull } from "./units";

/**
 * The customer types centimetres; everything behind the screen is millimetres.
 * These check the seam, because a factor of ten in the wrong place is the kind
 * of bug that plans a load out of pallets the size of a matchbox.
 */
describe("centimetres in, millimetres out", () => {
  it("converts the way the shipping paperwork does", () => {
    expect(cmToMm(120)).toBe(1200);
    expect(cmToMm(80)).toBe(800);
    expect(cmToMm(1)).toBe(10);
    expect(cmToMm(0)).toBe(0);
  });

  it("keeps a standard pallet exactly standard through a round trip", () => {
    // an American pallet is 1219 mm, which is 121.9 cm — not a round number,
    // and it must survive being shown and read back
    expect(mmToCm(PALLET_SPECS.A.lengthMm)).toBe(121.9);
    expect(cmToMm(mmToCm(PALLET_SPECS.A.lengthMm))).toBe(PALLET_SPECS.A.lengthMm);
    expect(cmToMm(mmToCm(PALLET_SPECS.A.widthMm))).toBe(PALLET_SPECS.A.widthMm);
    expect(cmToMm(mmToCm(PALLET_SPECS.E.lengthMm))).toBe(PALLET_SPECS.E.lengthMm);
    expect(cmToMm(mmToCm(PALLET_SPECS.E.widthMm))).toBe(PALLET_SPECS.E.widthMm);
  });

  it("rounds to a whole millimetre rather than carrying float dust", () => {
    expect(cmToMm(121.9)).toBe(1219);
    expect(Number.isInteger(cmToMm(33.33))).toBe(true);
  });

  it("passes an empty field through untouched", () => {
    expect(cmToMmOrNull(null)).toBeNull();
    expect(mmToCmOrNull(null)).toBeNull();
    expect(cmToMmOrNull(120)).toBe(1200);
    expect(mmToCmOrNull(1200)).toBe(120);
  });

  it("writes a measurement the way a customer reads it", () => {
    expect(formatCm(1200)).toBe("120 cm");
    expect(formatCm(13600)).toBe("1360 cm");
  });
});

/**
 * The ceiling is the booked trailer's own inside, not a constant.
 */
describe("limits taken from the selected truck", () => {
  const limits = truckLimits(TRUCK);

  it("reads them straight off the trailer", () => {
    expect(limits.maxLengthMm).toBe(TRUCK.innerLengthMm);
    expect(limits.maxWidthMm).toBe(TRUCK.innerWidthMm);
    expect(limits.maxHeightMm).toBe(TRUCK.innerHeightMm);
  });

  it("moves with the trailer instead of staying put", () => {
    const smaller = { ...TRUCK, innerLengthMm: 7200, innerHeightMm: 2400 };
    expect(truckLimits(smaller).maxLengthMm).toBe(7200);
    expect(truckLimits(smaller).maxHeightMm).toBe(2400);
  });

  it("passes a standard pallet", () => {
    expect(footprintBreaches(PALLET_SPECS.E, 1450, limits)).toEqual([]);
    expect(footprintBreaches(PALLET_SPECS.A, 1600, limits)).toEqual([]);
  });

  it("names the height when a pallet is too tall for the trailer", () => {
    const [over] = footprintBreaches(PALLET_SPECS.E, TRUCK.innerHeightMm + 100, limits);
    expect(over.field).toBe("Height");
    expect(over.message).toContain("Height");
    expect(over.message).toContain("exceeds truck height");
    // stated in the customer's own unit
    expect(over.message).toContain("cm");
    expect(over.message).not.toContain("mm");
  });

  it("names the length when a pallet is longer than the floor", () => {
    const long = { lengthMm: TRUCK.innerLengthMm + 400, widthMm: 800 };
    const [over] = footprintBreaches(long, 1400, limits);
    expect(over.field).toBe("Length");
    expect(over.limitMm).toBe(TRUCK.innerLengthMm);
  });

  it("names the width only when neither side will fit across", () => {
    // 1200 x 800 in a 1000 mm trailer goes in turned sideways — not a breach
    const narrow = { ...TRUCK, innerWidthMm: 1000 };
    expect(footprintBreaches({ lengthMm: 1200, widthMm: 800 }, 1400, truckLimits(narrow)))
      .toEqual([]);

    // 1200 x 1100 will not, either way round
    const [over] = footprintBreaches(
      { lengthMm: 1200, widthMm: 1100 },
      1400,
      truckLimits(narrow),
    );
    expect(over.field).toBe("Width");
  });

  it("reports every dimension that is over, not just the first", () => {
    const huge = { lengthMm: 20000, widthMm: 9000 };
    const fields = footprintBreaches(huge, 9000, limits).map((item) => item.field);
    expect(fields).toContain("Length");
    expect(fields).toContain("Width");
    expect(fields).toContain("Height");
  });

  it("says nothing about a pallet with no dimensions yet", () => {
    expect(footprintBreaches(null, null, limits)).toEqual([]);
  });
});
