/**
 * Check FLOW's Excel files before planning with them.
 *
 *   npm run flow:report -- path/to/orders.xlsx [path/to/article-master.xlsx ...]
 *
 * Prints what the files hold, every correction made, and every doubt left.
 * Keep FLOW's files outside the repository (e.g. a local data/ folder that
 * .gitignore excludes): they are company data.
 */

import readExcelFile from "read-excel-file/node";
import { normalizeFlowData } from "../src/flow/normalize";
import { readFlowSheets, type SheetGrid } from "../src/flow/workbook";
import type { IssueCode } from "../src/flow/types";

const files = process.argv.slice(2).filter((arg) => arg !== "--");
if (!files.length) {
  console.error("Usage: npm run flow:report -- <orders.xlsx> [article-master.xlsx ...]");
  process.exit(1);
}

const sheets: SheetGrid[] = [];
for (const file of files) {
  const book = (await readExcelFile(file)) as unknown as { sheet: string; data: unknown[][] }[];
  sheets.push(...book.map(({ sheet, data }) => ({ sheet, data })));
}

const { orders, issues, summary } = normalizeFlowData(readFlowSheets(sheets));

const LABELS: Record<IssueCode, string> = {
  "dimensions-filled-from-diameter": "Round articles measured from their diameter",
  "dimensions-missing": "Lines with no usable dimensions",
  "deck-conflict": "Wood/Paper differs between sheets",
  "kind-conflict": "Pallet kind differs between sheets",
  "tour-alias": "Destination named differently between sheets",
  "order-without-lines": "Orders with no article lines",
  "too-few-pallets": "Orders with fewer pallets than their goods need",
  "piece-longer-than-pallet": "Orders with a piece longer than the pallet allows",
  "unknown-pallet-type": "Unknown pallet type",
};

console.log(`# FLOW data check\n`);
console.log(`Orders ${summary.orders} · lines ${summary.lines} · units ${summary.declaredUnits} · ${summary.volumeM3} m³ · ${summary.weightKg} kg\n`);

const byDay = new Map<string, { orders: number; units: number; kg: number; m3: number }>();
for (const o of orders) {
  const day = byDay.get(o.dispatchDate ?? "?") ?? { orders: 0, units: 0, kg: 0, m3: 0 };
  day.orders++;
  day.units += o.minimumUnits;
  day.kg += o.weightKg;
  day.m3 += o.volumeM3;
  byDay.set(o.dispatchDate ?? "?", day);
}
console.log(`| Day | Orders | Units (after correction) | kg | m³ |\n|---|---|---|---|---|`);
for (const [day, d] of [...byDay].sort()) console.log(`| ${day} | ${d.orders} | ${d.units} | ${Math.round(d.kg)} | ${d.m3.toFixed(1)} |`);

console.log(`\n## Issues\n`);
console.log(`| Issue | Count | Severity |\n|---|---|---|`);
for (const [code, count] of Object.entries(summary.issueCounts)) {
  const severity = issues.find((i) => i.code === code)?.severity;
  console.log(`| ${LABELS[code as IssueCode]} | ${count} | ${severity} |`);
}

for (const severity of ["error", "warning"] as const) {
  const list = issues.filter((i) => i.severity === severity);
  if (!list.length) continue;
  console.log(`\n## ${severity === "error" ? "Errors (not planned)" : "Warnings (planned, check by hand)"}\n`);
  for (const i of list) console.log(`- ${i.orderNo}${i.articleNo ? ` / ${i.articleNo}` : ""}: ${i.message}`);
}
