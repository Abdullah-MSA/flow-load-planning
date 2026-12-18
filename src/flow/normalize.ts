/**
 * Turning FLOW's three order sheets into one set of orders the planner can use.
 *
 * Nothing here is silent. Every correction (a round article measured by its
 * diameter, two destination names that mean one hub) and every doubt (an order
 * whose goods cannot fit on the pallets it was given) is written into
 * `issues`, so the planner's output can always be traced back to the file.
 */

import { DEFAULT_RULES, type FlowRules } from "./rules";
import type {
  CargoType,
  DataIssue,
  DataSummary,
  DeckMaterial,
  DimensionSource,
  FlowLine,
  FlowOrder,
  FlowUnitKind,
  FlowWorkbook,
  IssueCode,
  NormalizedFlowData,
  RawArticle,
  RawOrderLine,
} from "./types";

/** "Wood-short" -> Short on wood; "Box" -> a loose box. Null for names we do not know. */
export function parseUnitType(name: string): { kind: FlowUnitKind; deck: DeckMaterial } | null {
  const key = name.trim().toLowerCase();
  const pallet = /^(wood|paper)\s*-\s*(short|long)$/.exec(key);
  if (pallet) {
    return {
      deck: pallet[1] === "wood" ? "Wood" : "Paper",
      kind: pallet[2] === "short" ? "Short" : "Long",
    };
  }
  if (key === "box") return { kind: "Box", deck: null };
  if (key === "piece") return { kind: "Piece", deck: null };
  if (key === "sledge") return { kind: "Sledge", deck: null };
  return null;
}

/** Index the article master by number, keeping the row most useful for measuring. */
function indexArticles(articles: RawArticle[]): Map<string, RawArticle> {
  const index = new Map<string, RawArticle>();
  for (const article of articles) {
    const current = index.get(article.articleNo);
    if (!current || (current.diameterMm <= 0 && article.diameterMm > 0)) {
      index.set(article.articleNo, article);
    }
  }
  return index;
}

interface Measured {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  source: DimensionSource;
}

/**
 * The bounding box of one piece.
 *
 * FLOW's order sheet leaves width and height at zero for round articles —
 * rolled mattresses, rugs, waste bins — and gives only their length or height.
 * The older article master has their diameter, which closes the box: a roll
 * lies as length x diameter x diameter, an upright bin stands as diameter x
 * diameter x height.
 */
export function measureLine(line: RawOrderLine, article: RawArticle | undefined): Measured {
  const { lengthMm, widthMm, heightMm } = line;
  if (lengthMm > 0 && widthMm > 0 && heightMm > 0) {
    return {
      lengthMm: Math.max(lengthMm, widthMm),
      widthMm: Math.min(lengthMm, widthMm),
      heightMm,
      source: "declared",
    };
  }
  const diameter = article?.diameterMm ?? 0;
  if (diameter > 0) {
    const length = lengthMm > 0 ? lengthMm : (article?.lengthMm ?? 0);
    const height = heightMm > 0 ? heightMm : (article?.heightMm ?? 0);
    if (length > 0) {
      return { lengthMm: Math.max(length, diameter), widthMm: Math.min(length, diameter), heightMm: diameter, source: "cylinder" };
    }
    if (height > 0) {
      return { lengthMm: diameter, widthMm: diameter, heightMm: height, source: "cylinder" };
    }
    return { lengthMm: diameter, widthMm: diameter, heightMm: diameter, source: "cylinder" };
  }
  return { lengthMm: 0, widthMm: 0, heightMm: 0, source: "missing" };
}

/** FLOW's cargo types, decided by size until FLOW labels articles themselves. */
export function classifyCargo(
  piece: { lengthMm: number; widthMm: number; heightMm: number; unitWeightKg: number },
  rules: FlowRules = DEFAULT_RULES,
): CargoType | null {
  const { lengthMm, widthMm, heightMm, unitWeightKg } = piece;
  if (lengthMm <= 0) return null;
  if (lengthMm >= rules.longPieceMm.value) return "Long";
  const baseM2 = (lengthMm * widthMm) / 1e6;
  if (baseM2 >= rules.bulkyBaseAreaM2.value || unitWeightKg >= rules.bulkyWeightKg.value) return "Bulky";
  const [maxL, maxW, maxH] = rules.smallPieceMaxMm.value;
  if (lengthMm <= maxL && widthMm <= maxW && heightMm <= maxH) return "Small";
  return "Carton";
}

/** The fewest pallets of this kind that can carry this much, by volume and by weight. */
export function minimumPallets(
  kind: "Short" | "Long",
  volumeM3: number,
  weightKg: number,
  rules: FlowRules = DEFAULT_RULES,
): number {
  const spec = rules.pallets[kind].value;
  const usableHeightMm = rules.maxPalletHeightMm.value - rules.palletDeckHeightMm.value;
  const perPalletM3 = ((spec.lengthMm * spec.widthMm * usableHeightMm) / 1e9) * rules.palletFillRatio.value;
  const byVolume = Math.ceil(volumeM3 / perPalletM3 - 1e-9);
  const byWeight = Math.ceil(weightKg / rules.maxPalletWeightKg.value - 1e-9);
  return Math.max(1, byVolume, byWeight);
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

export function normalizeFlowData(workbook: FlowWorkbook, rules: FlowRules = DEFAULT_RULES): NormalizedFlowData {
  const issues: DataIssue[] = [];
  const issue = (code: IssueCode, severity: DataIssue["severity"], orderNo: string, message: string, articleNo?: string) =>
    issues.push({ code, severity, orderNo, message, ...(articleNo ? { articleNo } : {}) });

  const aliases = rules.tourAliases.value;
  const canonicalTour = (tour: string) => aliases[tour.trim()] ?? tour.trim();
  const articles = indexArticles(workbook.articles);
  const palletRows = new Map(workbook.pallets.map((row) => [row.orderNo, row]));

  const linesByOrder = new Map<string, RawOrderLine[]>();
  for (const line of workbook.lines) {
    const list = linesByOrder.get(line.orderNo) ?? [];
    list.push(line);
    linesByOrder.set(line.orderNo, list);
  }

  const orders: FlowOrder[] = [];
  for (const [orderNo, rawLines] of linesByOrder) {
    const first = rawLines[0];
    const parsed = parseUnitType(first.palletType);
    if (!parsed) {
      issue("unknown-pallet-type", "error", orderNo, `Unknown pallet type "${first.palletType}".`);
      continue;
    }
    let { kind, deck } = parsed;

    const lines: FlowLine[] = rawLines.map((raw) => {
      const measured = measureLine(raw, articles.get(raw.articleNo));
      if (measured.source === "cylinder") {
        issue(
          "dimensions-filled-from-diameter",
          "info",
          orderNo,
          `${raw.articleName}: width/height were 0, measured as a ${measured.lengthMm}x${measured.widthMm}x${measured.heightMm} mm box from its diameter.`,
          raw.articleNo,
        );
      } else if (measured.source === "missing") {
        issue("dimensions-missing", "error", orderNo, `${raw.articleName}: no usable dimensions in the order or the article master.`, raw.articleNo);
      }
      return {
        orderNo,
        articleNo: raw.articleNo,
        articleName: raw.articleName,
        qty: raw.qty,
        ...measured,
        unitWeightKg: raw.unitWeightKg,
        cargoType: classifyCargo({ ...measured, unitWeightKg: raw.unitWeightKg }, rules),
      };
    });

    // The pallet sheet is a second opinion on the same order.
    const other = palletRows.get(orderNo);
    if (other) {
      const otherType = parseUnitType(other.palletType);
      if (otherType && otherType.kind !== kind) {
        issue("kind-conflict", "warning", orderNo, `Order Detail says ${first.palletType}, Orders & Pallets says ${other.palletType}. Using ${first.palletType}.`);
      }
      if (otherType && otherType.deck && deck && otherType.deck !== deck) {
        issue(
          "deck-conflict",
          "warning",
          orderNo,
          `Order Detail says ${deck}, Orders & Pallets says ${otherType.deck}. Planning as Paper, which may not be stacked on, until FLOW confirms.`,
        );
        deck = "Paper";
      }
      if (other.tour.trim() !== first.tour.trim()) {
        const same = canonicalTour(other.tour) === canonicalTour(first.tour);
        issue(
          "tour-alias",
          same ? "info" : "warning",
          orderNo,
          same
            ? `"${other.tour}" and "${first.tour}" treated as the same destination.`
            : `Destination differs between sheets: "${first.tour}" vs "${other.tour}".`,
        );
      }
    }

    const weightKg = lines.reduce((sum, l) => sum + l.unitWeightKg * l.qty, 0);
    const volumeM3 = lines.reduce((sum, l) => sum + (l.lengthMm * l.widthMm * l.heightMm * l.qty) / 1e9, 0);
    const longestPieceMm = Math.max(0, ...lines.map((l) => l.lengthMm));
    const declaredUnits = first.palletQty;
    let minimumUnits = declaredUnits;

    if (kind === "Short" || kind === "Long") {
      minimumUnits = Math.max(declaredUnits, minimumPallets(kind, volumeM3, weightKg, rules));
      if (minimumUnits > declaredUnits) {
        issue(
          "too-few-pallets",
          "warning",
          orderNo,
          `${round(volumeM3, 2)} m³ and ${Math.round(weightKg)} kg need at least ${minimumUnits} ${kind} pallets, the order lists ${declaredUnits}.`,
        );
      }
      const limit = rules.pallets[kind].value.lengthMm + 2 * rules.maxOverhangPerEndMm.value;
      const tooLong = lines.filter((l) => l.lengthMm > limit);
      if (tooLong.length) {
        issue(
          "piece-longer-than-pallet",
          "warning",
          orderNo,
          `${tooLong.length} line(s) longer than the ${kind} pallet allows (${limit} mm), longest ${longestPieceMm} mm.`,
        );
      }
    }

    orders.push({
      orderNo,
      dispatchDate: first.dispatchDate,
      tour: canonicalTour(first.tour),
      kind,
      deck,
      declaredUnits,
      minimumUnits,
      lines,
      weightKg: round(weightKg, 3),
      volumeM3: round(volumeM3, 4),
      longestPieceMm,
    });
  }

  for (const row of workbook.pallets) {
    if (!linesByOrder.has(row.orderNo)) {
      issue("order-without-lines", "error", row.orderNo, `In Orders & Pallets (${row.qty} x ${row.palletType}, ${row.tour}) but has no article lines.`);
    }
  }

  const issueCounts: DataSummary["issueCounts"] = {};
  for (const { code } of issues) issueCounts[code] = (issueCounts[code] ?? 0) + 1;

  return {
    orders,
    issues,
    summary: {
      orders: orders.length,
      lines: orders.reduce((sum, o) => sum + o.lines.length, 0),
      declaredUnits: orders.reduce((sum, o) => sum + o.declaredUnits, 0),
      weightKg: round(orders.reduce((sum, o) => sum + o.weightKg, 0), 1),
      volumeM3: round(orders.reduce((sum, o) => sum + o.volumeM3, 0), 2),
      issueCounts,
    },
  };
}
