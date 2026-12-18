import { useMemo, useState } from "react";
import readXlsxFile from "read-excel-file/browser";

import { normalizeFlowData } from "../flow/normalize";
import { AS_DECLARED, OPTIMIZED, planDay, type DayPlan, type SpaceOptions } from "../flow/plan";
import type { DataIssue, NormalizedFlowData } from "../flow/types";
import { readFlowSheets, type SheetGrid } from "../flow/workbook";
import TruckView3D, { STOP_COLORS } from "./TruckView3D";
import "./FlowPlanner.css";

const TOUR_AR: Record<string, string> = {
  "JED_AZIZ STORE": "العزيزية جدة",
  "JEDDAH HUB": "جدة هب",
  "NAQEL HUB": "ناقل هب",
  "MAKKAH HUB": "مكة هب",
  "TAIF HUB": "الطائف هب",
  "MED_AZIZ STORE": "العزيزية المدينة",
  "MED HUB": "المدينة هب",
  "KHAMIS HUB": "خميس هب",
  "JIZAN HUB": "جيزان هب",
};
const tourName = (t: string) => TOUR_AR[t] ?? t;

const ISSUE_AR: Record<DataIssue["code"], string> = {
  "dimensions-filled-from-diameter": "قطع دائرية انقاست من قطرها",
  "dimensions-missing": "أسطر بدون مقاسات",
  "deck-conflict": "Wood/Paper مختلف بين الورقتين",
  "kind-conflict": "نوع الطبلية مختلف بين الورقتين",
  "tour-alias": "اسم الوجهة مختلف بين الورقتين",
  "order-without-lines": "طلبات بدون أسطر أصناف",
  "too-few-pallets": "طلبات طبلياتها أقل من بضاعتها",
  "piece-longer-than-pallet": "طلبات فيها قطعة أطول من الطبلية",
  "unknown-pallet-type": "نوع طبلية غير معروف",
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Try the FLOW planner on FLOW's own Excel files.
 *
 * Everything happens in the browser: the files are read here and never sent
 * anywhere, which is the only acceptable way to handle company order data in
 * a page that is deployed publicly.
 */
export default function FlowPlanner() {
  const [data, setData] = useState<NormalizedFlowData | null>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [options, setOptions] = useState<SpaceOptions>(OPTIMIZED);
  const [selected, setSelected] = useState<[number, number]>([0, 0]);
  const [showIssues, setShowIssues] = useState(false);

  const load = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      const sheets: SheetGrid[] = [];
      for (const file of Array.from(files)) {
        const book = (await readXlsxFile(file)) as unknown as SheetGrid[];
        sheets.push(...book.map(({ sheet, data }) => ({ sheet, data })));
      }
      const result = normalizeFlowData(readFlowSheets(sheets));
      if (!result.orders.length) throw new Error("ما لقيت ورقة Order Detail في الملفات.");
      setData(result);
      setFileNames(Array.from(files).map((f) => f.name));
      const dates = [...new Set(result.orders.map((o) => o.dispatchDate ?? "?"))].sort();
      setDate(dates[0]);
      setSelected([0, 0]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setData(null);
    } finally {
      setBusy(false);
    }
  };

  const dates = useMemo(() => (data ? [...new Set(data.orders.map((o) => o.dispatchDate ?? "?"))].sort() : []), [data]);

  const week = useMemo(() => {
    if (!data) return [];
    return dates.map((d) => {
      const orders = data.orders.filter((o) => (o.dispatchDate ?? "?") === d);
      return { date: d, before: planDay(orders, d, AS_DECLARED), after: planDay(orders, d, options) };
    });
  }, [data, dates, options]);

  const day: DayPlan | null = week.find((w) => w.date === date)?.after ?? null;
  const [gi, ti] = selected;
  const group = day?.groups[gi] ?? day?.groups[0] ?? null;
  const fill = group?.trucks[ti] ?? group?.trucks[0] ?? null;

  const total = (f: (w: (typeof week)[number]) => number) => week.reduce((s, w) => s + f(w), 0);

  return (
    <main className="flowplanner" dir="rtl" lang="ar">
      <header className="flowplanner__head">
        <a href="#" className="flowplanner__back">← رجوع</a>
        <h1>تخطيط التحميل من ملف FLOW</h1>
        <p>ارفع ملف الطلبات (وملف الأصناف القديم لو عندك، عشان مقاسات القطع الدائرية). الملفات تنقرا في متصفحك بس وما ترتفع لأي مكان.</p>
        <label className="flowplanner__upload">
          <input type="file" accept=".xlsx" multiple onChange={(e) => load(e.target.files)} />
          <span>{busy ? "أقرأ الملفات..." : "اختر ملفات الإكسل"}</span>
        </label>
        {fileNames.length > 0 && <p className="flowplanner__files">{fileNames.join(" · ")}</p>}
        {error && <p className="flowplanner__error">{error}</p>}
      </header>

      {data && (
        <>
          <section className="flowcard">
            <h2>الملف</h2>
            <div className="flowstats">
              <span><b>{data.summary.orders}</b> طلب</span>
              <span><b>{data.summary.lines}</b> سطر</span>
              <span><b>{data.summary.declaredUnits}</b> وحدة</span>
              <span><b>{data.summary.volumeM3}</b> م³</span>
              <span><b>{Math.round(data.summary.weightKg).toLocaleString("en")}</b> كجم</span>
              <button className="flowlink" onClick={() => setShowIssues((v) => !v)}>
                {data.issues.length} ملاحظة على البيانات {showIssues ? "▲" : "▼"}
              </button>
            </div>
            {showIssues && (
              <div className="flowissues">
                {Object.entries(data.summary.issueCounts).map(([code, n]) => (
                  <details key={code}>
                    <summary>{ISSUE_AR[code as DataIssue["code"]]}: {n}</summary>
                    <ul>
                      {data.issues.filter((i) => i.code === code).slice(0, 60).map((i, k) => (
                        <li key={k} dir="ltr">{i.orderNo}{i.articleNo ? ` / ${i.articleNo}` : ""}: {i.message}</li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            )}
          </section>

          <section className="flowcard">
            <h2>الأسبوع: قبل وبعد</h2>
            <div className="flowoptions">
              <label><input type="checkbox" checked={options.shareLoose} onChange={(e) => setOptions({ ...options, shareLoose: e.target.checked })} /> جمع الكراتين على طبلية مشتركة</label>
              <label><input type="checkbox" checked={options.stack} onChange={(e) => setOptions({ ...options, stack: e.target.checked })} /> الرص بالسليدج والحامل</label>
            </div>
            <table className="flowtable">
              <thead>
                <tr><th>اليوم</th><th>وحدات</th><th>مواقع قبل</th><th>مواقع بعد</th><th>شاحنات قبل</th><th>شاحنات بعد</th></tr>
              </thead>
              <tbody>
                {week.map((w) => (
                  <tr key={w.date} className={w.date === date ? "is-active" : ""} onClick={() => { setDate(w.date); setSelected([0, 0]); }}>
                    <td>{w.date}</td><td>{w.before.units}</td><td>{w.before.floorPlaces}</td><td>{w.after.floorPlaces}</td><td>{w.before.truckCount}</td><td>{w.after.truckCount}</td>
                  </tr>
                ))}
                <tr className="is-total">
                  <td>المجموع</td><td>{total((w) => w.before.units)}</td><td>{total((w) => w.before.floorPlaces)}</td><td>{total((w) => w.after.floorPlaces)}</td><td>{total((w) => w.before.truckCount)}</td><td>{total((w) => w.after.truckCount)}</td>
                </tr>
              </tbody>
            </table>
            <p className="flownote">"قبل" = كل وحدة بموقع وبدون رص. هذا نموذج، مو عدد الشاحنات اللي طلعت فعلاً. اضغط على يوم عشان تشوف شاحناته.</p>
          </section>

          {day && (
            <section className="flowcard">
              <h2>شاحنات يوم {day.date}</h2>
              <div className="flowtrucks">
                {day.groups.map((g, gIndex) =>
                  g.trucks.map((t, tIndex) => (
                    <button
                      key={`${gIndex}-${tIndex}`}
                      className={`flowtruck ${group === g && fill === t ? "is-active" : ""}`}
                      onClick={() => setSelected([gIndex, tIndex])}
                    >
                      <b>{t.truck.nameAr}</b>
                      <span>{g.tours.map(tourName).join(" ← ")}</span>
                      <span>{t.stacks.length} موقع · {pct(t.floorUse)} أرضية</span>
                    </button>
                  )),
                )}
              </div>

              {fill && group && (
                <>
                  <TruckView3D fill={fill} />
                  <div className="flowstats">
                    <span><b>{fill.truck.nameAr}</b></span>
                    <span>{fill.stacks.length} موقع أرضية</span>
                    <span>{fill.stacks.filter((s) => s.support === "sledge").length} سليدج</span>
                    <span>{fill.stacks.filter((s) => s.support === "stacker").length} حامل</span>
                    <span>الطول {(fill.usedLengthMm / 1000).toFixed(1)} من {(fill.truck.innerLengthMm / 1000).toFixed(1)} م</span>
                    <span>الأرضية {pct(fill.floorUse)}</span>
                    <span>الحجم {pct(fill.volumeUse)}</span>
                    <span>{Math.round(fill.weightKg).toLocaleString("en")} من {fill.truck.maxPayloadKg.toLocaleString("en")} كجم</span>
                  </div>
                  <div className="flowlegend">
                    {group.tours.map((t, i) => (
                      <span key={t}><i style={{ background: STOP_COLORS[i % STOP_COLORS.length] }} />المحطة {i + 1}: {tourName(t)}{i === 0 ? " (تنزل أول، عند الباب)" : ""}</span>
                    ))}
                    <span><i style={{ background: "#e07a2e" }} />سليدج</span>
                    <span><i style={{ background: "#6b4423" }} />حامل خشبي</span>
                    <span><i style={{ background: "#c9a46b" }} />خشب الطبلية</span>
                  </div>
                  <h3>ورقة التحميل</h3>
                  <table className="flowtable">
                    <thead>
                      <tr><th>الصف</th><th>المحطة</th><th>تحت</th><th>الرص</th><th>فوق</th><th>الارتفاع</th></tr>
                    </thead>
                    <tbody>
                      {[...fill.stacks].sort((a, b) => a.row - b.row || a.yMm - b.yMm).map((s, k) => (
                        <tr key={k}>
                          <td>{s.row}</td>
                          <td>{tourName(group.tours[s.stop - 1])}</td>
                          <td dir="ltr">{s.bottom.orderNos.join(", ")}{s.bottom.orderNos.length > 1 ? " (مشتركة)" : ""}</td>
                          <td>{s.support === "sledge" ? "سليدج" : s.support === "stacker" ? "حامل" : "—"}</td>
                          <td dir="ltr">{s.top ? s.top.orderNos.join(", ") : "—"}</td>
                          <td>{(s.heightMm / 1000).toFixed(2)} م</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="flownote">الصف 1 عند الكابينة. ارتفاع كل طبلية محسوب من حجم بضاعتها. مقاسات السليدج والحامل وحدودها افتراضية لين تأكدها FLOW.</p>
                </>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
