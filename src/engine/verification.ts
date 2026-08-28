/**
 * Scan verification.
 *
 * The dock scans a pallet before it goes on the trailer. This module is the
 * record of what actually happened during that pass — not what the plan hoped
 * would happen.
 *
 * That distinction is the whole point. A final dashboard that prints "all
 * pallets scanned" because the plan said so is decoration. This one counts the
 * events, and if a pallet was waved through on a supervisor override it says
 * so, because somebody signing a dispatch note deserves to know.
 */

import type { PlacedPallet } from "../data/types";

export type ScanResult = "verified" | "manual" | "mismatch";

/**
 * Why a pallet was confirmed without a scan.
 *
 * A free-text box would be filled in with "ok" and tell nobody anything. A
 * fixed list means the same override can be counted across a month of loads.
 */
export type ManualReason =
  | "Damaged label"
  | "Barcode unreadable"
  | "Scanner unavailable"
  | "Other";

export const MANUAL_REASONS: ManualReason[] = [
  "Damaged label",
  "Barcode unreadable",
  "Scanner unavailable",
  "Other",
];

export interface ScanEvent {
  /** The pallet the plan expected at this step */
  expectedId: string;
  /** What was actually presented — differs from expectedId on a mismatch */
  scannedId: string;
  result: ScanResult;
  /** Loading sequence number this event belongs to, 1-based */
  sequence: number;
  at: number;
  /** Manual confirmations only — which order the pallet belonged to */
  orderId?: string;
  /** Manual confirmations only — the truck it was loaded onto */
  truckId?: string;
  /** Manual confirmations only — who authorised it */
  supervisor?: string;
  /** Manual confirmations only — why the scanner was bypassed */
  reason?: ManualReason;
}

/**
 * A manual confirmation is only accepted with a supervisor and a reason.
 *
 * Kept here rather than in the screen so the rule travels with the record: an
 * override that names nobody is not an override, it is a gap in the audit.
 */
export const isAuthorisedOverride = (event: ScanEvent): boolean =>
  event.result !== "manual" ||
  (Boolean(event.supervisor?.trim()) && Boolean(event.reason));

/** The override log, in the order the overrides were taken. */
export const manualConfirmations = (events: ScanEvent[]): ScanEvent[] =>
  events.filter((event) => event.result === "manual");

export interface VerificationSummary {
  /** Pallets confirmed by an actual scan */
  scanned: number;
  /** Pallets waved through on a supervisor override */
  manual: number;
  /** Pallets confirmed either way */
  confirmed: number;
  /** Pallets still to go */
  outstanding: number;
  total: number;
  /** Mis-scans that were presented and rejected */
  rejected: number;
  /** Manual confirmations taken without a supervisor or a reason */
  unauthorisedOverrides: number;
  /** Every confirmation landed on the pallet the plan asked for, in order */
  sequenceValid: boolean;
  complete: boolean;
}

/** Confirmations only — a rejected mis-scan is recorded but loads nothing. */
export const confirmations = (events: ScanEvent[]): ScanEvent[] =>
  events.filter((event) => event.result !== "mismatch");

export function verificationSummary(
  events: ScanEvent[],
  placed: PlacedPallet[],
): VerificationSummary {
  const confirmed = confirmations(events);
  const scanned = confirmed.filter((event) => event.result === "verified").length;
  const manual = confirmed.filter((event) => event.result === "manual").length;
  const rejected = events.length - confirmed.length;

  // every confirmation must match the pallet the plan wanted at that step
  const sequenceValid = confirmed.every(
    (event, index) =>
      placed[index] !== undefined &&
      placed[index].pallet.id === event.expectedId &&
      event.scannedId === event.expectedId,
  );

  return {
    scanned,
    manual,
    unauthorisedOverrides: confirmed.filter((event) => !isAuthorisedOverride(event)).length,
    confirmed: confirmed.length,
    outstanding: Math.max(0, placed.length - confirmed.length),
    total: placed.length,
    rejected,
    sequenceValid,
    complete: confirmed.length === placed.length && placed.length > 0,
  };
}

/** How the scan status reads on the dispatch dashboard. */
export function scanStatusLine(summary: VerificationSummary): string {
  if (!summary.complete) {
    return `${summary.outstanding} of ${summary.total} pallets still to scan`;
  }
  if (summary.manual > 0) {
    return `${summary.scanned} scanned, ${summary.manual} confirmed manually`;
  }
  return `All ${summary.total} pallets scanned`;
}
