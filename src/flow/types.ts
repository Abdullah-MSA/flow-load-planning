/**
 * FLOW's own data, as it arrives in their Excel exports.
 *
 * The rest of the app plans with a small, clean domain model (src/data/types).
 * FLOW's files are not clean: one order is spread over three sheets that do
 * not always agree, some articles are measured as cylinders, and pallet types
 * have names like "Wood-short" or "Paper-long". This folder turns those files
 * into records the planner can trust, and says out loud everything it had to
 * correct or could not.
 *
 * Millimetres and kilograms throughout, as in the source files.
 */

/** The pallet and loose-unit kinds that appear in FLOW's order sheets. */
export type FlowUnitKind = "Short" | "Long" | "Box" | "Piece" | "Sledge";

/** What a pallet deck is made of. Paper decks carry less and are never stacked on. */
export type DeckMaterial = "Wood" | "Paper" | null;

/** Cargo types from FLOW's loading rules sheet. */
export type CargoType = "Bulky" | "Long" | "Oversized" | "Carton" | "Small";

/** One row of the "Order Detail" sheet: one article line of one order. */
export interface RawOrderLine {
  orderNo: string;
  dispatchDate: string | null;
  tour: string;
  palletType: string;
  palletQty: number;
  lineNo: number;
  articleNo: string;
  articleName: string;
  qty: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  unitWeightKg: number;
}

/** One row of the "Orders& Pallets" sheet. */
export interface RawOrderPallets {
  orderNo: string;
  tour: string;
  palletType: string;
  qty: number;
}

/** One row of an article master ("Aritcles Dimention" or "Items Dimensions"). */
export interface RawArticle {
  articleNo: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  /** Only the older master carries this; round articles have it instead of width and height */
  diameterMm: number;
  weightKg: number;
  /** IKEA product area, e.g. "0511 Mattresses", when the master has it */
  productArea: string | null;
}

export interface FlowWorkbook {
  lines: RawOrderLine[];
  pallets: RawOrderPallets[];
  articles: RawArticle[];
}

/** How a line's measurements were obtained. */
export type DimensionSource = "declared" | "cylinder" | "missing";

/** An article line with measurements the planner can use, or marked unusable. */
export interface FlowLine {
  orderNo: string;
  articleNo: string;
  articleName: string;
  qty: number;
  /** Bounding box of one piece, longest side first. Zero only when source is "missing". */
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  unitWeightKg: number;
  source: DimensionSource;
  cargoType: CargoType | null;
}

export interface FlowOrder {
  orderNo: string;
  dispatchDate: string | null;
  /** Destination after aliases are merged */
  tour: string;
  kind: FlowUnitKind;
  deck: DeckMaterial;
  /** Pallets (or loose units) the order sheet says the order uses */
  declaredUnits: number;
  /** The fewest pallets the goods can physically need, from volume and weight */
  minimumUnits: number;
  lines: FlowLine[];
  weightKg: number;
  volumeM3: number;
  /** Longest single piece in the order */
  longestPieceMm: number;
}

export type IssueCode =
  | "dimensions-filled-from-diameter"
  | "dimensions-missing"
  | "deck-conflict"
  | "kind-conflict"
  | "tour-alias"
  | "order-without-lines"
  | "too-few-pallets"
  | "piece-longer-than-pallet"
  | "unknown-pallet-type";

export interface DataIssue {
  code: IssueCode;
  orderNo: string;
  /** Article number, when the issue is about one line */
  articleNo?: string;
  message: string;
  /** "error" blocks planning the order; "warning" is planned but needs a human look */
  severity: "error" | "warning" | "info";
}

export interface DataSummary {
  orders: number;
  lines: number;
  declaredUnits: number;
  weightKg: number;
  volumeM3: number;
  issueCounts: Partial<Record<IssueCode, number>>;
}

export interface NormalizedFlowData {
  orders: FlowOrder[];
  issues: DataIssue[];
  summary: DataSummary;
}
