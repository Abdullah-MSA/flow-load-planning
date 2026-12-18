/**
 * Every number the FLOW planner relies on that is a business or legal choice,
 * not geometry, lives here — so FLOW can change one without a developer
 * hunting through the engine.
 *
 * Each value says where it came from. "flow" values come from FLOW's own
 * sheets. "assumed" values are placeholders that FLOW must confirm before the
 * plan is used for real. "regulation" values come from public statements by
 * Saudi authorities, reported in the press; the primary text was not
 * available, so FLOW's safety team must confirm them too.
 */

export type RuleSource = "flow" | "assumed" | "regulation";

export interface Rule<T> {
  value: T;
  source: RuleSource;
  note: string;
}

export interface PalletSpec {
  lengthMm: number;
  widthMm: number;
  emptyWeightKg: number;
}

export interface SupportSpec {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  weightKg: number;
}

export interface FlowRules {
  pallets: Record<"Short" | "Long", Rule<PalletSpec>>;
  /** Highest a loaded pallet may stand, deck included */
  maxPalletHeightMm: Rule<number>;
  /** Height of an empty pallet deck */
  palletDeckHeightMm: Rule<number>;
  /** Heaviest a loaded pallet may be */
  maxPalletWeightKg: Rule<number>;
  /** Share of a pallet's volume envelope goods can realistically fill */
  palletFillRatio: Rule<number>;
  /** How far a piece may stick out past each end of its pallet */
  maxOverhangPerEndMm: Rule<number>;
  /** Pieces this long or longer are cargo type "Long" */
  longPieceMm: Rule<number>;
  /** Pieces with this base area (m²) or weight (kg) are "Bulky" */
  bulkyBaseAreaM2: Rule<number>;
  bulkyWeightKg: Rule<number>;
  /** Pieces within these sizes are "Small" */
  smallPieceMaxMm: Rule<[number, number, number]>;
  /** Legal limits that apply to every truck regardless of its own rating */
  legalVehicleWidthMm: Rule<number>;
  legalVehicleHeightMm: Rule<number>;
  overloadFineSarPer100Kg: Rule<number>;
  /** Driving time limits for one driver */
  maxDailyDrivingMin: Rule<number>;
  breakAfterDrivingMin: Rule<number>;
  breakLengthMin: Rule<number>;
  /** A middle sledge pallet: laid on the lower pallet's goods, which then carry the upper pallet */
  sledgeAvailable: Rule<boolean>;
  /** The sledge itself, one size per pallet kind: it only goes on a pallet at least its size */
  sledges: Rule<Record<"Short" | "Long", SupportSpec>>;
  /** Heaviest upper pallet a sledge may carry */
  sledgeMaxTopWeightKg: Rule<number>;
  /** A wooden stacker: a frame whose posts stand on the floor beside the lower pallet and carry the upper one */
  stackerAvailable: Rule<boolean>;
  /** Thickness of one stacker post; a post stands on each side across the truck, outside the pallet */
  stackerPostMm: Rule<number>;
  /** Height of the stacker's top beam */
  stackerBeamHeightMm: Rule<number>;
  /** Fixed clear height under the beam: the lower pallet must be no taller */
  stackerClearHeightMm: Rule<number>;
  stackerWeightKg: Rule<number>;
  /** Heaviest upper pallet a stacker carries */
  stackerMaxTopWeightKg: Rule<number>;
  /** Space kept under the roof for the forklift to lift and withdraw */
  roofClearanceMm: Rule<number>;
  /** Boxes and loose pieces: gathered on a shared pallet per stop, or laid on the floor one by one */
  looseHandling: Rule<"shared-pallet" | "floor">;
  /** Destinations one truck may serve together, in unloading order (first listed = unloaded first) */
  routeGroups: Rule<string[][]>;
  /** Names that mean the same destination: alias -> canonical name */
  tourAliases: Rule<Record<string, string>>;
}

export const DEFAULT_RULES: FlowRules = {
  pallets: {
    Short: {
      value: { lengthMm: 1200, widthMm: 1000, emptyWeightKg: 30 },
      source: "flow",
      note: "Pallet Specs sheet",
    },
    Long: {
      value: { lengthMm: 2000, widthMm: 800, emptyWeightKg: 35 },
      source: "flow",
      note: "Pallet Specs sheet",
    },
  },
  maxPalletHeightMm: {
    value: 1800,
    source: "assumed",
    note: "Not in FLOW's sheets yet. Must leave forklift clearance under the lowest truck roof (Dyna, 2000 mm).",
  },
  palletDeckHeightMm: {
    value: 150,
    source: "assumed",
    note: "Typical wooden deck. Not in FLOW's sheets.",
  },
  maxPalletWeightKg: {
    value: 1000,
    source: "assumed",
    note: "Not in FLOW's sheets yet.",
  },
  palletFillRatio: {
    value: 0.75,
    source: "assumed",
    note: "Mixed IKEA flat-packs rarely fill more than three quarters of the envelope.",
  },
  maxOverhangPerEndMm: {
    value: 0,
    source: "assumed",
    note: "Unknown. 69 of 124 short-pallet orders in the Dec 8-14 sample hold a piece longer than the pallet, so FLOW must answer this.",
  },
  longPieceMm: {
    value: 1800,
    source: "assumed",
    note: "FLOW's rules name the cargo types but do not define them by size.",
  },
  bulkyBaseAreaM2: { value: 0.6, source: "assumed", note: "As above." },
  bulkyWeightKg: { value: 40, source: "assumed", note: "As above." },
  smallPieceMaxMm: { value: [400, 300, 250], source: "assumed", note: "As above." },
  legalVehicleWidthMm: {
    value: 2600,
    source: "regulation",
    note: "Roads General Authority statement, reported by SPA/WAS (2024-2025). Nothing may stick out past the body.",
  },
  legalVehicleHeightMm: {
    value: 4800,
    source: "regulation",
    note: "Roads General Authority statement, reported by SPA/WAS (2024-2025).",
  },
  overloadFineSarPer100Kg: {
    value: 200,
    source: "regulation",
    note: "Roads General Authority, capped at SAR 100,000; enforced at weigh stations via the Efaa platform.",
  },
  maxDailyDrivingMin: {
    value: 9 * 60,
    source: "regulation",
    note: "Transport General Authority driver hours as reported (Okaz, Mar 2025): 9 h/day, 10 h twice a week, 56 h/week.",
  },
  breakAfterDrivingMin: { value: 270, source: "regulation", note: "45 min break after 4.5 h driving (TGA, as reported)." },
  breakLengthMin: { value: 45, source: "regulation", note: "As above." },
  sledgeAvailable: {
    value: true,
    source: "assumed",
    note: "FLOW's rules allow double stacking only with a middle sledge or wooden stacker. How many they have is not known yet.",
  },
  sledges: {
    value: {
      Short: { lengthMm: 1200, widthMm: 1000, heightMm: 150, weightKg: 20 },
      Long: { lengthMm: 2000, widthMm: 800, heightMm: 150, weightKg: 25 },
    },
    source: "assumed",
    note: "Sized like FLOW's pallets so a sledge covers the pallet below exactly; deck-high; lighter than an empty pallet (no bottom boards). FLOW to confirm.",
  },
  sledgeMaxTopWeightKg: {
    value: 100,
    source: "assumed",
    note: "FLOW's guide lays the sledge on the lower pallet's small top layer, so those cartons carry the upper pallet. Half the sample's pallets weigh under 43 kg.",
  },
  stackerAvailable: { value: true, source: "assumed", note: "As for the sledge." },
  stackerPostMm: {
    value: 80,
    source: "assumed",
    note: "FLOW's guide draws the posts on the floor outside the pallet. Real size unknown.",
  },
  stackerBeamHeightMm: { value: 150, source: "assumed", note: "Not in FLOW's sheets." },
  stackerClearHeightMm: {
    value: 1200,
    source: "assumed",
    note: "A stacker's posts have a fixed length, so only pallets lower than this fit under it. FLOW to confirm.",
  },
  stackerWeightKg: { value: 40, source: "assumed", note: "Not in FLOW's sheets." },
  stackerMaxTopWeightKg: { value: 500, source: "assumed", note: "Not in FLOW's sheets." },
  roofClearanceMm: { value: 100, source: "assumed", note: "Forklift clearance under the roof." },
  looseHandling: {
    value: "shared-pallet",
    source: "assumed",
    note: "FLOW has not said whether Box and Piece orders ride on a shared pallet or on the floor.",
  },
  routeGroups: {
    value: [
      ["JED_AZIZ STORE", "JEDDAH HUB", "NAQEL HUB"],
      ["MAKKAH HUB", "TAIF HUB"],
      ["MED_AZIZ STORE", "MED HUB"],
      ["KHAMIS HUB", "JIZAN HUB"],
    ],
    source: "assumed",
    note: "Grouped by corridor from Jeddah. FLOW's real routes and drop order are still open.",
  },
  tourAliases: {
    value: { "HB102_JED | Flow": "JEDDAH HUB" },
    source: "assumed",
    note: "The two sheets name 41 Jeddah orders differently. Assumed the same hub until FLOW confirms.",
  },
};
