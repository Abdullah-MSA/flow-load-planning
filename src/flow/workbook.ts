/**
 * Reading FLOW's Excel sheets into raw rows.
 *
 * Works on the plain cell grid any xlsx reader produces (`read-excel-file`
 * returns `{ sheet, data }[]` in the browser and in Node alike), so the same
 * code serves an upload screen and the command-line report.
 *
 * Sheets are found by their column headers, not their names or positions:
 * FLOW's exports carry title rows above the header and the sheet names are
 * typed by hand ("Aritcles Dimention").
 */

import type { FlowWorkbook, RawArticle, RawOrderLine, RawOrderPallets } from "./types";

export interface SheetGrid {
  sheet: string;
  data: unknown[][];
}

const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value).trim());

const num = (value: unknown): number => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(text(value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Article numbers appear as 611642, "00611642" or 611642.0 depending on the sheet. */
export const articleKey = (value: unknown): string => text(value).replace(/\.0+$/, "").replace(/^0+(?=\d)/, "");

const dateText = (value: unknown): string | null => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = text(value);
  return raw ? raw.slice(0, 10) : null;
};

const normalizeHeader = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, " ");

/** Locate the header row that holds every one of `required`, and map header -> column. */
function findTable(grid: SheetGrid, required: string[]): { start: number; col: (name: string) => number } | null {
  const wanted = required.map((h) => h.toLowerCase());
  for (let r = 0; r < Math.min(grid.data.length, 15); r++) {
    const headers = (grid.data[r] ?? []).map(normalizeHeader);
    if (wanted.every((h) => headers.includes(h))) {
      return { start: r + 1, col: (name) => headers.indexOf(name.toLowerCase()) };
    }
  }
  return null;
}

function readLines(grid: SheetGrid): RawOrderLine[] {
  const table = findTable(grid, ["Order #", "Article #", "Pallet Type", "Length (mm)"]);
  if (!table) return [];
  const c = table.col;
  return grid.data
    .slice(table.start)
    .filter((row) => text(row[c("Order #")]) !== "")
    .map((row) => ({
      orderNo: text(row[c("Order #")]),
      dispatchDate: dateText(row[c("Dispatch Date")]),
      tour: text(row[c("Tour")]),
      palletType: text(row[c("Pallet Type")]),
      palletQty: num(row[c("Pallet Qty")]),
      lineNo: num(row[c("Line #")]),
      articleNo: articleKey(row[c("Article #")]),
      articleName: text(row[c("Article Name")]),
      qty: num(row[c("Article Qty")]),
      lengthMm: num(row[c("Length (mm)")]),
      widthMm: num(row[c("Width (mm)")]),
      heightMm: num(row[c("Height (mm)")]),
      unitWeightKg: num(row[c("Unit Gross Wt (kg)")]),
    }));
}

function readPallets(grid: SheetGrid): RawOrderPallets[] {
  const table = findTable(grid, ["Order #", "PALLETS-TYPES", "Q"]);
  if (!table) return [];
  const c = table.col;
  return grid.data
    .slice(table.start)
    .filter((row) => text(row[c("Order #")]) !== "")
    .map((row) => ({
      orderNo: text(row[c("Order #")]),
      tour: text(row[c("Tour")]),
      palletType: text(row[c("PALLETS-TYPES")]),
      qty: num(row[c("Q")]),
    }));
}

function readArticles(grid: SheetGrid): RawArticle[] {
  const table = findTable(grid, ["Item No", "Article Length", "Article Width", "Article Height"]);
  if (!table) return [];
  const c = table.col;
  const at = (row: unknown[], name: string) => (c(name) >= 0 ? row[c(name)] : undefined);
  return grid.data
    .slice(table.start)
    .filter((row) => text(row[c("Item No")]) !== "")
    .map((row) => ({
      articleNo: articleKey(row[c("Item No")]),
      name: text(row[c("Item Name")]),
      lengthMm: num(row[c("Article Length")]),
      widthMm: num(row[c("Article Width")]),
      heightMm: num(row[c("Article Height")]),
      diameterMm: num(at(row, "Article Diameter")),
      weightKg: num(at(row, "Article Weight Gross")),
      productArea: text(at(row, "PA")) || null,
    }));
}

/** Read every sheet of one or more FLOW workbooks; unrecognised sheets are ignored. */
export function readFlowSheets(sheets: SheetGrid[]): FlowWorkbook {
  return {
    lines: sheets.flatMap(readLines),
    pallets: sheets.flatMap(readPallets),
    articles: sheets.flatMap(readArticles),
  };
}
