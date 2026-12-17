import { describe, expect, it } from "vitest";
import { FLOW_TRUCKS, floorGrid } from "./fleet";
import { DEFAULT_RULES } from "./rules";

describe("FLOW truck floor grids", () => {
  for (const truck of FLOW_TRUCKS) {
    for (const kind of ["Short", "Long"] as const) {
      it(`${truck.name} takes ${truck.statedCapacity[kind]} ${kind} pallets, as FLOW states`, () => {
        expect(floorGrid(truck, kind).positions).toBe(truck.statedCapacity[kind]);
      });
    }
  }

  it("lays short pallets 1000 mm along a Lorry, two abreast", () => {
    const lorry = FLOW_TRUCKS.find((t) => t.id === "Lorry")!;
    expect(floorGrid(lorry, "Short")).toMatchObject({ alongMm: 1000, acrossMm: 1200, rows: 7, perRow: 2 });
  });

  it("keeps every truck inside the legal vehicle width", () => {
    for (const truck of FLOW_TRUCKS) expect(truck.innerWidthMm).toBeLessThanOrEqual(DEFAULT_RULES.legalVehicleWidthMm.value);
  });
});
