/**
 * How well each day's orders use the trucks, before and after the space rules.
 *
 *   npm run flow:space -- path/to/orders.xlsx [path/to/article-master.xlsx ...]
 *
 * "As declared": every order unit takes its own floor place, loose boxes too,
 * nothing stacked. "Optimised": loose boxes share pallets per stop, and pallets
 * of the same stop double-stack on a sledge where FLOW's rules and the roof
 * allow. Both use real footprints, so a 2.4 m piece covers 2.4 m of floor.
 * Keep FLOW's files outside the repository.
 */

import readExcelFile from "read-excel-file/node";
import { normalizeFlowData } from "../src/flow/normalize";
import { AS_DECLARED, OPTIMIZED, planDay, type DayPlan } from "../src/flow/plan";
import { readFlowSheets, type SheetGrid } from "../src/flow/workbook";

const files = process.argv.slice(2).filter((arg) => arg !== "--");
if (!files.length) {
  console.error("Usage: npm run flow:space -- <orders.xlsx> [article-master.xlsx ...]");
  process.exit(1);
}
const sheets: SheetGrid[] = [];
for (const file of files) {
  const book = (await readExcelFile(file)) as unknown as SheetGrid[];
  sheets.push(...book.map(({ sheet, data }) => ({ sheet, data })));
}
const { orders } = normalizeFlowData(readFlowSheets(sheets));
const dates = [...new Set(orders.map((o) => o.dispatchDate ?? "?"))].sort();

const pct = (x: number) => `${Math.round(x * 100)}%`;
const trucksText = (day: DayPlan) =>
  day.groups.map((g) => `${g.tours.join("+")}: ${g.trucks.map((t) => t.truck.name).join(", ")}`).join(" · ");

console.log(`| Day | Units | Places before | Places after | Trucks before | Trucks after |\n|---|---|---|---|---|---|`);
const before: DayPlan[] = [];
const after: DayPlan[] = [];
for (const date of dates) {
  const dayOrders = orders.filter((o) => (o.dispatchDate ?? "?") === date);
  const b = planDay(dayOrders, date, AS_DECLARED);
  const a = planDay(dayOrders, date, OPTIMIZED);
  before.push(b);
  after.push(a);
  console.log(`| ${date} | ${b.units} | ${b.floorPlaces} | ${a.floorPlaces} | ${b.truckCount} | ${a.truckCount} |`);
}
const sum = (days: DayPlan[], f: (d: DayPlan) => number) => days.reduce((s, d) => s + f(d), 0);
console.log(
  `| **Week** | ${sum(before, (d) => d.units)} | ${sum(before, (d) => d.floorPlaces)} | ${sum(after, (d) => d.floorPlaces)} | ${sum(before, (d) => d.truckCount)} | ${sum(after, (d) => d.truckCount)} |`,
);

for (const [label, days] of [["Before", before], ["After", after]] as const) {
  console.log(`\n## ${label}\n`);
  for (const day of days) {
    console.log(`- ${day.date}: ${trucksText(day)}`);
    for (const g of day.groups)
      for (const t of g.trucks)
        console.log(`  - ${t.truck.name} (${g.tours.join("+")}): ${t.stacks.length} places, ${t.rows} rows, ${t.usedLengthMm}/${t.truck.innerLengthMm} mm, floor ${pct(t.floorUse)}, volume ${pct(t.volumeUse)}, ${Math.round(t.weightKg)} kg`);
  }
}
