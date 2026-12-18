/**
 * Made-up orders only. FLOW's real files never go in the repository.
 */
import { describe, expect, it } from "vitest";
import { classifyCargo, measureLine, minimumPallets, normalizeFlowData, parseUnitType } from "./normalize";
import type { FlowWorkbook, RawArticle, RawOrderLine } from "./types";
import { articleKey, readFlowSheets } from "./workbook";

const line = (over: Partial<RawOrderLine>): RawOrderLine => ({
  orderNo: "T-1",
  dispatchDate: "2026-01-05",
  tour: "HUB A",
  palletType: "Wood-short",
  palletQty: 1,
  lineNo: 1,
  articleNo: "100",
  articleName: "Test box",
  qty: 1,
  lengthMm: 600,
  widthMm: 400,
  heightMm: 300,
  unitWeightKg: 10,
  ...over,
});

const article = (over: Partial<RawArticle>): RawArticle => ({
  articleNo: "100",
  name: "Test",
  lengthMm: 0,
  widthMm: 0,
  heightMm: 0,
  diameterMm: 0,
  weightKg: 1,
  productArea: null,
  ...over,
});

const book = (over: Partial<FlowWorkbook>): FlowWorkbook => ({ lines: [], pallets: [], articles: [], ...over });

describe("parseUnitType", () => {
  it("reads deck and size", () => {
    expect(parseUnitType("Wood-short")).toEqual({ kind: "Short", deck: "Wood" });
    expect(parseUnitType("Paper-long")).toEqual({ kind: "Long", deck: "Paper" });
    expect(parseUnitType("Box")).toEqual({ kind: "Box", deck: null });
    expect(parseUnitType("Crate")).toBeNull();
  });
});

describe("measureLine", () => {
  it("keeps complete dimensions, longest side first", () => {
    expect(measureLine(line({ lengthMm: 400, widthMm: 900 }), undefined)).toMatchObject({ lengthMm: 900, widthMm: 400, source: "declared" });
  });

  it("closes a rolled mattress from its diameter", () => {
    const m = measureLine(line({ lengthMm: 1480, widthMm: 0, heightMm: 0 }), article({ diameterMm: 310 }));
    expect(m).toEqual({ lengthMm: 1480, widthMm: 310, heightMm: 310, source: "cylinder" });
  });

  it("stands an upright bin on its diameter", () => {
    const m = measureLine(line({ lengthMm: 0, widthMm: 0, heightMm: 275 }), article({ diameterMm: 277 }));
    expect(m).toEqual({ lengthMm: 277, widthMm: 277, heightMm: 275, source: "cylinder" });
  });

  it("gives up honestly when nothing measures the piece", () => {
    expect(measureLine(line({ widthMm: 0 }), undefined).source).toBe("missing");
  });
});

describe("classifyCargo", () => {
  it("follows the size thresholds", () => {
    expect(classifyCargo({ lengthMm: 2010, widthMm: 600, heightMm: 60, unitWeightKg: 30 })).toBe("Long");
    expect(classifyCargo({ lengthMm: 1000, widthMm: 800, heightMm: 100, unitWeightKg: 20 })).toBe("Bulky");
    expect(classifyCargo({ lengthMm: 500, widthMm: 400, heightMm: 300, unitWeightKg: 45 })).toBe("Bulky");
    expect(classifyCargo({ lengthMm: 300, widthMm: 200, heightMm: 100, unitWeightKg: 1 })).toBe("Small");
    expect(classifyCargo({ lengthMm: 600, widthMm: 400, heightMm: 300, unitWeightKg: 8 })).toBe("Carton");
  });
});

describe("minimumPallets", () => {
  it("counts by volume", () => {
    // short envelope: 1.2 x 1.0 x 1.65 m x 0.75 = 1.485 m³
    expect(minimumPallets("Short", 1.4, 100)).toBe(1);
    expect(minimumPallets("Short", 3.0, 100)).toBe(3);
  });
  it("counts by weight", () => {
    expect(minimumPallets("Short", 0.2, 2500)).toBe(3);
  });
});

describe("normalizeFlowData", () => {
  it("adds up one clean order", () => {
    const result = normalizeFlowData(book({ lines: [line({ qty: 2 }), line({ lineNo: 2, articleNo: "101", qty: 1, unitWeightKg: 5 })] }));
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0]).toMatchObject({ kind: "Short", deck: "Wood", weightKg: 25, declaredUnits: 1, minimumUnits: 1 });
    expect(result.orders[0].volumeM3).toBeCloseTo(0.216, 4);
    expect(result.issues).toEqual([]);
  });

  it("reports a deck conflict and plans as paper", () => {
    const result = normalizeFlowData(
      book({ lines: [line({})], pallets: [{ orderNo: "T-1", tour: "HUB A", palletType: "Paper-short", qty: 1 }] }),
    );
    expect(result.orders[0].deck).toBe("Paper");
    expect(result.issues.map((i) => i.code)).toEqual(["deck-conflict"]);
  });

  it("merges a known destination alias without a warning", () => {
    const result = normalizeFlowData(
      book({
        lines: [line({ tour: "JEDDAH HUB" })],
        pallets: [{ orderNo: "T-1", tour: "HB102_JED | Flow", palletType: "Wood-short", qty: 1 }],
      }),
    );
    expect(result.orders[0].tour).toBe("JEDDAH HUB");
    expect(result.issues[0]).toMatchObject({ code: "tour-alias", severity: "info" });
  });

  it("flags too few pallets and pieces longer than the pallet", () => {
    const result = normalizeFlowData(
      book({ lines: [line({ palletQty: 1, lengthMm: 2400, widthMm: 900, heightMm: 600, qty: 4, unitWeightKg: 60 })] }),
    );
    const codes = result.issues.map((i) => i.code);
    expect(codes).toContain("too-few-pallets");
    expect(codes).toContain("piece-longer-than-pallet");
    expect(result.orders[0].minimumUnits).toBeGreaterThan(1);
  });

  it("reports orders that exist only on the pallet sheet", () => {
    const result = normalizeFlowData(book({ pallets: [{ orderNo: "T-9", tour: "HUB B", palletType: "Box", qty: 1 }] }));
    expect(result.orders).toEqual([]);
    expect(result.issues[0]).toMatchObject({ code: "order-without-lines", severity: "error" });
  });

  it("fills round articles from the master and says so", () => {
    const result = normalizeFlowData(
      book({ lines: [line({ widthMm: 0, heightMm: 0, lengthMm: 1400 })], articles: [article({ diameterMm: 300 })] }),
    );
    expect(result.orders[0].lines[0].source).toBe("cylinder");
    expect(result.summary.issueCounts["dimensions-filled-from-diameter"]).toBe(1);
  });
});

describe("readFlowSheets", () => {
  it("finds tables under title rows and normalises article numbers", () => {
    const sheets = [
      {
        sheet: "Order Detail",
        data: [
          ["Order Detail – title"],
          [],
          [
            "Order Seq", "Order #", "Dispatch Date", "Tour", "Pallet Type", "Pallet Qty", "Line #", "Article #",
            "Article Name", "Article Qty", "Length (mm)", "Width (mm)", "Height (mm)", "Unit Gross Wt (kg)",
          ],
          [1, "T-1", new Date("2026-01-05T00:00:00Z"), "HUB A", "Wood-short", 1, 1, "00100", "Test", 2, 600, 400, 300, 10],
        ],
      },
      { sheet: "Aritcles Dimention", data: [["Item No", "Item Name", "Article Length", "Article Width", "Article Height"], [100, "Test", 600, 400, 300]] },
      { sheet: "Notes", data: [["anything"]] },
    ];
    const workbook = readFlowSheets(sheets);
    expect(workbook.lines[0]).toMatchObject({ orderNo: "T-1", articleNo: "100", dispatchDate: "2026-01-05", qty: 2 });
    expect(workbook.articles[0].articleNo).toBe("100");
    expect(articleKey("611642.0")).toBe("611642");
  });
});
