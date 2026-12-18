import { describe, expect, it } from "vitest";

import { arrangeLoad, validatePlan } from "../engine/arrangement";
import { FLOW_TRUCKS } from "./fleet";
import { DEFAULT_RULES } from "./rules";
import type { LoadUnit, PlacedStack, TruckFill } from "./space";
import { groupFleet } from "./twin";

// Made-up units only: no FLOW data in tests.
const unit = (id: string, over: Partial<LoadUnit> = {}): LoadUnit => ({
  id,
  orderNos: [`ORD-${id}`],
  tour: "HUB A",
  kind: "Short",
  canCarryLoad: true,
  lengthMm: 1200,
  widthMm: 1000,
  heightMm: 900,
  weightKg: 200,
  goodsVolumeM3: 0.5,
  ...over,
});

const lorry = FLOW_TRUCKS.find((t) => t.id === "Lorry")!;

const stacks: PlacedStack[] = [
  {
    bottom: unit("1"),
    top: unit("2", { weightKg: 80, tour: "HUB B", orderNos: ["ORD-2"] }),
    support: "sledge",
    supportWeightKg: 20,
    heightMm: 1950,
    xMm: 0,
    yMm: 200,
    alongMm: 1000,
    acrossMm: 1200,
    row: 1,
    stop: 2,
  },
  {
    bottom: unit("3", { heightMm: 1100, canCarryLoad: false }),
    top: unit("4"),
    support: "stacker",
    supportWeightKg: 40,
    heightMm: 2250,
    xMm: 0,
    yMm: 1400,
    alongMm: 1000,
    acrossMm: 1360,
    row: 1,
    stop: 1,
  },
  {
    bottom: unit("5", { orderNos: ["ORD-5", "ORD-6"], kind: "Loose" }),
    top: null,
    support: null,
    heightMm: 900,
    xMm: 1000,
    yMm: 700,
    alongMm: 1000,
    acrossMm: 1200,
    row: 2,
    stop: 1,
  },
];

const fill: TruckFill = {
  truck: lorry,
  stacks,
  rows: 2,
  usedLengthMm: 2000,
  weightKg: 1000,
  goodsVolumeM3: 2.5,
  floorUse: 0.2,
  volumeUse: 0.05,
};

describe("FLOW plan in the app's shape", () => {
  const { fleet, orders } = groupFleet({ tours: ["HUB A", "HUB B"], trucks: [fill], floorPlaces: 3, units: 5 });
  const load = fleet.loads[0];
  const placed = arrangeLoad(load.plan, load.truck);

  it("keeps the FLOW layout instead of re-packing it", () => {
    expect(placed).toHaveLength(5);
    expect(load.truck.id).toBe("L-01");
    expect(load.truck.stops).toEqual(["HUB B", "HUB A"]);
  });

  it("stands a pallet on a sledge on top of the pallet below", () => {
    const top = placed.find((p) => p.order.id === "ORD-2")!;
    expect(top.position.level).toBe(2);
    expect(top.position.support).toBe("sledge");
    expect(top.position.zMm).toBe(900 + DEFAULT_RULES.sledges.value.Short.heightMm);
  });

  it("stands a stacker's pallet on the beam, inside the posts", () => {
    const top = placed.find((p) => p.order.id === "ORD-4")!;
    expect(top.position.zMm).toBe(
      DEFAULT_RULES.stackerClearHeightMm.value + DEFAULT_RULES.stackerBeamHeightMm.value,
    );
    expect(top.position.acrossMm).toBe(1360 - 2 * DEFAULT_RULES.stackerPostMm.value);
  });

  it("loads the bottom of a stack before its top, nose first", () => {
    expect(placed.map((p) => p.order.id)).toEqual(["ORD-1", "ORD-2", "ORD-3", "ORD-4", "MIX-5"]);
    expect(placed.map((p) => p.loadingSequence)).toEqual([1, 2, 3, 4, 5]);
  });

  it("books a shared pallet under one order naming all of them", () => {
    const mix = orders.find((o) => o.id === "MIX-5")!;
    expect(mix.customer).toContain("ORD-5");
    expect(mix.customer).toContain("ORD-6");
  });

  it("passes the app's own fit, height, split and destination checks", () => {
    const checks = validatePlan(load.plan, load.truck, placed);
    for (const label of ["Dimensional Fit", "Height Clearance", "Split-Order Check", "Destination Compatibility"]) {
      expect(checks.find((c) => c.label === label)?.status).toBe("Passed");
    }
    expect(checks.find((c) => c.label === "Height Clearance")?.detail).toContain("2250");
  });
});
