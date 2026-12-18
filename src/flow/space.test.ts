/**
 * Made-up orders only. FLOW's real files never go in the repository.
 */
import { describe, expect, it } from "vitest";
import { FLOW_TRUCKS } from "./fleet";
import { DEFAULT_RULES } from "./rules";
import { AS_DECLARED, OPTIMIZED, planDay } from "./plan";
import { fillTruck, shareLooseUnits, stackUnits, unitsForOrder, type FloorStack, type LoadUnit } from "./space";
import type { FlowLine, FlowOrder } from "./types";

const lorry = FLOW_TRUCKS.find((t) => t.id === "Lorry")!;
const container = FLOW_TRUCKS.find((t) => t.id === "Container40")!;

const pallet = (over: Partial<LoadUnit> = {}): LoadUnit => ({
  id: "P",
  orderNos: ["O"],
  tour: "HUB A",
  kind: "Short",
  canCarryLoad: true,
  lengthMm: 1200,
  widthMm: 1000,
  heightMm: 600,
  weightKg: 100,
  goodsVolumeM3: 0.3,
  ...over,
});
const alone = (u: LoadUnit): FloorStack => ({ bottom: u, top: null, support: null, heightMm: u.heightMm });
const many = (n: number, over: Partial<LoadUnit> = {}) => Array.from({ length: n }, (_, i) => pallet({ id: `P${i}`, ...over }));

const flowLine = (over: Partial<FlowLine> = {}): FlowLine => ({
  orderNo: "O",
  articleNo: "1",
  articleName: "Box",
  qty: 1,
  lengthMm: 600,
  widthMm: 400,
  heightMm: 300,
  unitWeightKg: 10,
  source: "declared",
  cargoType: "Carton",
  ...over,
});
const order = (over: Partial<FlowOrder> = {}): FlowOrder => ({
  orderNo: "O",
  dispatchDate: "2026-01-05",
  tour: "HUB A",
  kind: "Short",
  deck: "Wood",
  declaredUnits: 1,
  minimumUnits: 1,
  lines: [flowLine()],
  weightKg: 10,
  volumeM3: 0.072,
  longestPieceMm: 600,
  ...over,
});

describe("fillTruck", () => {
  it("takes exactly FLOW's 14 short pallets in a Lorry, and not 15", () => {
    expect(fillTruck([many(14).map(alone)], lorry)?.stacks).toHaveLength(14);
    expect(fillTruck([many(15).map(alone)], lorry)).toBeNull();
  });

  it("takes exactly 9 long pallets in a Lorry and 15 in a container", () => {
    const long = { kind: "Long" as const, lengthMm: 2000, widthMm: 800 };
    expect(fillTruck([many(9, long).map(alone)], lorry)).not.toBeNull();
    expect(fillTruck([many(10, long).map(alone)], lorry)).toBeNull();
    expect(fillTruck([many(15, long).map(alone)], container)).not.toBeNull();
  });

  it("counts the real floor a long piece covers", () => {
    // A 2.4 m piece on a short pallet covers 2.4 m of floor, not one 1 m grid place.
    expect(fillTruck([many(14, { lengthMm: 2400 }).map(alone)], lorry)).toBeNull();
  });

  it("puts the last stop at the nose", () => {
    const fill = fillTruck([[alone(pallet({ id: "first-off" }))], [alone(pallet({ id: "last-off" }))]], lorry)!;
    const nose = fill.stacks.reduce((a, b) => (a.xMm <= b.xMm ? a : b));
    expect(nose.bottom.id).toBe("last-off");
  });

  it("refuses more than the payload", () => {
    expect(fillTruck([many(4, { weightKg: 2600 }).map(alone)], lorry)).toBeNull();
  });
});

describe("stackUnits", () => {
  it("puts two low pallets on one floor place, the heavier underneath", () => {
    const [stack] = stackUnits([pallet({ id: "light", weightKg: 50 }), pallet({ id: "heavy", weightKg: 200 })], lorry.innerHeightMm);
    expect(stack.bottom.id).toBe("heavy");
    expect(stack.top?.id).toBe("light");
  });

  it("never lays a sledge on a paper deck, but a stacker may stand over one", () => {
    const [stack] = stackUnits([pallet({ canCarryLoad: false }), pallet({ canCarryLoad: false })], lorry.innerHeightMm);
    expect(stack.support).toBe("stacker");
    const noStacker = { ...DEFAULT_RULES, stackerAvailable: { ...DEFAULT_RULES.stackerAvailable, value: false } };
    const stacks = stackUnits([pallet({ canCarryLoad: false }), pallet({ canCarryLoad: false })], lorry.innerHeightMm, noStacker);
    expect(stacks.every((s) => s.top === null)).toBe(true);
  });

  it("prefers a sledge, and uses a stacker when the upper pallet is too heavy for the goods below", () => {
    const [light] = stackUnits([pallet({ weightKg: 300 }), pallet({ weightKg: 80 })], lorry.innerHeightMm);
    expect(light.support).toBe("sledge");
    const [heavy] = stackUnits([pallet({ weightKg: 300 }), pallet({ weightKg: 250 })], lorry.innerHeightMm);
    expect(heavy.support).toBe("stacker");
  });

  it("keeps the pair under the roof", () => {
    const stacks = stackUnits([pallet({ heightMm: 1200 }), pallet({ heightMm: 1100 })], lorry.innerHeightMm);
    expect(stacks).toHaveLength(2);
  });

  it("never lets a longer pallet ride on a shorter one", () => {
    const [stack] = stackUnits([pallet({ lengthMm: 2400, weightKg: 50 }), pallet({ weightKg: 200 })], lorry.innerHeightMm);
    expect(stack.bottom.lengthMm).toBe(2400);
    expect(stack.support).toBe("stacker"); // the sledge would need the heavier one below
  });
});

describe("fixed support sizes", () => {
  it("does not let an upper pallet stick out past the sledge", () => {
    // Upper pallet carries a 1.5 m piece; the short sledge is 1.2 m, so only a stacker can take it.
    const [stack] = stackUnits([pallet({ lengthMm: 2400, weightKg: 300 }), pallet({ lengthMm: 1500, weightKg: 60 })], lorry.innerHeightMm);
    expect(stack.support).toBe("stacker");
  });

  it("only puts a pallet under a stacker if it clears the beam", () => {
    const stacks = stackUnits([pallet({ heightMm: 1300, canCarryLoad: false }), pallet({ heightMm: 300, canCarryLoad: false })], lorry.innerHeightMm);
    expect(stacks.every((s) => s.top === null)).toBe(true);
  });

  it("counts the sledge's own weight against the payload", () => {
    const [stack] = stackUnits([pallet({ weightKg: 200 }), pallet({ weightKg: 80 })], lorry.innerHeightMm);
    expect(stack.support).toBe("sledge");
    expect(fillTruck([[stack]], lorry)!.weightKg).toBe(200 + 80 + DEFAULT_RULES.sledges.value.Short.weightKg);
  });
});

describe("stacker posts", () => {
  const stackerPair = (i: number): FloorStack => ({
    bottom: pallet({ id: `B${i}` }),
    top: pallet({ id: `T${i}` }),
    support: "stacker",
    heightMm: 1350,
  });

  it("leave no room for two stacker pairs abreast in a Lorry", () => {
    // Two short pallets abreast fill the Lorry's 2400 mm exactly; posts need more.
    const fill = fillTruck([[stackerPair(1), stackerPair(2)]], lorry)!;
    expect(fill.rows).toBe(2);
  });

  it("fit two abreast in the container's spare width", () => {
    const fill = fillTruck([[stackerPair(1), stackerPair(2)]], container)!;
    expect(fill.rows).toBe(1);
  });
});

describe("row placement", () => {
  it("centres a part-filled row across the truck", () => {
    const fill = fillTruck([[alone(pallet())]], lorry)!;
    const [only] = fill.stacks;
    expect(only.yMm).toBe((lorry.innerWidthMm - only.acrossMm) / 2);
  });
});

describe("loose orders", () => {
  it("gathers a stop's small boxes onto one shared pallet", () => {
    const loose = Array.from({ length: 8 }, (_, i) =>
      unitsForOrder(order({ orderNo: `B${i}`, kind: "Box", deck: null, lines: [flowLine({ orderNo: `B${i}` })] }))[0],
    );
    const shared = shareLooseUnits(loose);
    expect(shared).toHaveLength(1);
    expect(shared[0].orderNos).toHaveLength(8);
  });
});

describe("planDay", () => {
  it("needs fewer floor places once loose boxes share and low pallets stack", () => {
    const orders = [
      ...Array.from({ length: 10 }, (_, i) => order({ orderNo: `S${i}` })),
      ...Array.from({ length: 6 }, (_, i) => order({ orderNo: `B${i}`, kind: "Box", deck: null })),
    ];
    const before = planDay(orders, "2026-01-05", AS_DECLARED);
    const after = planDay(orders, "2026-01-05", OPTIMIZED);
    expect(before.floorPlaces).toBe(16);
    expect(after.floorPlaces).toBeLessThan(before.floorPlaces);
    expect(after.truckCount).toBeLessThanOrEqual(before.truckCount);
  });
});
