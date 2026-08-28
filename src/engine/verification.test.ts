import { describe, expect, it } from "vitest";

import { TRUCK } from "../data/dataset";
import { arrangeLoad } from "./arrangement";
import { completedOrders } from "./fixtures";
import { bestPlan } from "./optimizer";
import type { ScanEvent } from "./verification";
import { scanStatusLine, verificationSummary } from "./verification";

const plan = bestPlan(completedOrders(), TRUCK)!;
const placed = arrangeLoad(plan, TRUCK);

const scan = (index: number, result: ScanEvent["result"], scannedId?: string): ScanEvent => ({
  expectedId: placed[index].pallet.id,
  scannedId: scannedId ?? placed[index].pallet.id,
  result,
  sequence: index + 1,
  at: index,
});

const scanAll = (result: ScanEvent["result"] = "verified") =>
  placed.map((_, index) => scan(index, result));

describe("counting what actually happened", () => {
  it("starts with everything outstanding", () => {
    const summary = verificationSummary([], placed);
    expect(summary.confirmed).toBe(0);
    expect(summary.outstanding).toBe(27);
    expect(summary.complete).toBe(false);
  });

  it("counts a completed pass", () => {
    const summary = verificationSummary(scanAll(), placed);
    expect(summary.scanned).toBe(27);
    expect(summary.manual).toBe(0);
    expect(summary.outstanding).toBe(0);
    expect(summary.complete).toBe(true);
    expect(summary.sequenceValid).toBe(true);
  });

  it("does not let a mis-scan load anything", () => {
    const events = [scan(0, "mismatch", "A31"), scan(0, "verified")];
    const summary = verificationSummary(events, placed);
    expect(summary.rejected).toBe(1);
    expect(summary.confirmed).toBe(1);
    expect(summary.outstanding).toBe(26);
  });

  it("keeps a manual override separate from a scan", () => {
    const events = [scan(0, "manual"), ...placed.slice(1).map((_, i) => scan(i + 1, "verified"))];
    const summary = verificationSummary(events, placed);
    expect(summary.scanned).toBe(26);
    expect(summary.manual).toBe(1);
    expect(summary.complete).toBe(true);
  });
});

describe("what the dispatch note says", () => {
  it("reports the outstanding count while loading", () => {
    expect(scanStatusLine(verificationSummary([scan(0, "verified")], placed))).toBe(
      "26 of 27 pallets still to scan",
    );
  });

  it("says plainly when everything was scanned", () => {
    expect(scanStatusLine(verificationSummary(scanAll(), placed))).toBe(
      "All 27 pallets scanned",
    );
  });

  it("admits when pallets were waved through", () => {
    const events = [scan(0, "manual"), ...placed.slice(1).map((_, i) => scan(i + 1, "verified"))];
    expect(scanStatusLine(verificationSummary(events, placed))).toBe(
      "26 scanned, 1 confirmed manually",
    );
  });
});
