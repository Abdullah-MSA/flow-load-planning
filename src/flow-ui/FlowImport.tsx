import { useState } from "react";
import readXlsxFile from "read-excel-file/browser";

import { normalizeFlowData } from "../flow/normalize";
import { OPTIMIZED, planDay, type DayPlan } from "../flow/plan";
import { readFlowSheets, type SheetGrid } from "../flow/workbook";
import "./FlowImport.css";

export interface FlowChoice {
  date: string;
  group: number;
}

interface Props {
  days: DayPlan[] | null;
  choice: FlowChoice | null;
  onLoad: (days: DayPlan[], fileNames: string[]) => void;
  onChoose: (choice: FlowChoice) => void;
  onClear: () => void;
}

/** Read FLOW's order workbooks in the browser and plan every day of them. */
export async function readFlowFiles(files: File[]): Promise<DayPlan[]> {
  const sheets: SheetGrid[] = [];
  for (const file of files) {
    const book = (await readXlsxFile(file)) as unknown as SheetGrid[];
    sheets.push(...book.map(({ sheet, data }) => ({ sheet, data })));
  }
  const data = normalizeFlowData(readFlowSheets(sheets));
  if (!data.orders.length) throw new Error("No Order Detail sheet found in these files.");
  const dates = [...new Set(data.orders.map((o) => o.dispatchDate ?? "?"))].sort();
  return dates.map((date) =>
    planDay(
      data.orders.filter((o) => (o.dispatchDate ?? "?") === date),
      date,
      OPTIMIZED,
    ),
  );
}

/**
 * The FLOW import bar on Orders & Pallets.
 *
 * Load the Excel export, pick a day and a route, and the staging floor, the
 * load plan and the twin all show that route's trucks. The files never leave
 * the browser.
 */
export default function FlowImport({ days, choice, onLoad, onChoose, onClear }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    try {
      const files = Array.from(list);
      onLoad(await readFlowFiles(files), files.map((f) => f.name));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const day = days?.find((d) => d.date === choice?.date) ?? null;

  return (
    <section className="flowimport card">
      <div className="flowimport__row">
        <strong className="flowimport__title">FLOW orders</strong>
        <label className="btn btn--secondary btn--sm flowimport__file">
          {busy ? "Reading…" : days ? "Load other files" : "Import FLOW Excel"}
          <input
            type="file"
            accept=".xlsx"
            multiple
            hidden
            onChange={(event) => {
              void load(event.target.files);
              event.target.value = "";
            }}
          />
        </label>

        {days && choice && (
          <>
            <label className="flowimport__field">
              Day
              <select
                value={choice.date}
                onChange={(event) => onChoose({ date: event.target.value, group: 0 })}
              >
                {days.map((d) => (
                  <option key={d.date} value={d.date}>
                    {d.date} · {d.truckCount} trucks
                  </option>
                ))}
              </select>
            </label>
            <label className="flowimport__field">
              Route
              <select
                value={choice.group}
                onChange={(event) => onChoose({ date: choice.date, group: Number(event.target.value) })}
              >
                {day?.groups.map((g, index) => (
                  <option key={g.tours.join("|")} value={index}>
                    {g.tours.join(" → ")} · {g.trucks.length} truck{g.trucks.length === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn--ghost btn--sm" onClick={onClear}>
              Back to sample orders
            </button>
          </>
        )}
      </div>
      {error && <p className="flowimport__error">{error}</p>}
      {!days && !error && (
        <p className="flowimport__hint">
          Load FLOW&apos;s order export to plan real orders: shared pallets for loose items,
          sledges and wooden stackers for a second pallet on top. The file is read in this
          browser only.
        </p>
      )}
    </section>
  );
}
