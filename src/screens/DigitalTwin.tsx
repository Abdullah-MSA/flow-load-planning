import { useEffect, useMemo, useRef, useState } from "react";

import type { PlacedPallet, Truck } from "../data/types";
import { axleLoads, validatePlan } from "../engine/arrangement";
import type { PlanCandidate } from "../engine/optimizer";
import ThreeView, { type CameraPreset } from "../twin/ThreeView";
import TopView from "../twin/TopView";
import "./DigitalTwin.css";

interface Props {
  plan: PlanCandidate;
  truck: Truck;
  placed: PlacedPallet[];
  onStartLoading: () => void;
  onBack: () => void;
}

const SIMULATION_MS = 9000;

export default function DigitalTwin({ plan, truck, placed, onStartLoading, onBack }: Props) {
  const [view, setView] = useState<"top" | "3d">("top");
  const [colorBy, setColorBy] = useState<"order" | "weight">("order");
  const [preset, setPreset] = useState<CameraPreset>("iso");
  const [explode, setExplode] = useState(0);
  const [showDims, setShowDims] = useState(true);
  const [cutaway, setCutaway] = useState(0);
  const [measureMode, setMeasureMode] = useState(false);
  const [measured, setMeasured] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [simulationStep, setSimulationStep] = useState<number | null>(null);
  const timerRef = useRef<number>();

  const total = placed.length;
  const checks = useMemo(
    () => validatePlan(plan, truck, placed),
    [plan, truck, placed],
  );
  const allValidated = checks.every((check) => check.status === "Passed");
  const axles = useMemo(() => axleLoads(placed, truck), [placed, truck]);
  const selected = placed.find((item) => item.pallet.id === selectedId) ?? null;
  const running = simulationStep !== null;

  useEffect(() => () => window.clearInterval(timerRef.current), []);

  const runSimulation = () => {
    window.clearInterval(timerRef.current);
    setSelectedId(null);
    setSimulationStep(0);

    const tick = SIMULATION_MS / total;
    let step = 0;
    timerRef.current = window.setInterval(() => {
      step += 1;
      setSimulationStep(step);
      if (step >= total) {
        window.clearInterval(timerRef.current);
        window.setTimeout(() => setSimulationStep(null), 600);
      }
    }, tick);
  };

  const stopSimulation = () => {
    window.clearInterval(timerRef.current);
    setSimulationStep(null);
  };

  const visibleUpTo = running ? simulationStep! : Number.MAX_SAFE_INTEGER;

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Digital Twin</h1>
          <p className="page__subtitle">Virtual Load Simulation for Truck {truck.id}</p>
        </div>
        <div className="page__actions">
          <button className="btn btn--secondary" onClick={onBack}>
            Back to AI Plan
          </button>
          <button className="btn btn--primary btn--lg" onClick={onStartLoading}>
            Start Physical Loading
          </button>
        </div>
      </div>

      <div className="twin">
        <section className="twin__stage">
          <header className="twin__bar">
            <div className="viewswitch" role="tablist" aria-label="Truck view">
              <button
                role="tab"
                aria-selected={view === "top"}
                className={`viewswitch__btn${view === "top" ? " is-active" : ""}`}
                onClick={() => setView("top")}
              >
                Top View
              </button>
              <button
                role="tab"
                aria-selected={view === "3d"}
                className={`viewswitch__btn${view === "3d" ? " is-active" : ""}`}
                onClick={() => setView("3d")}
              >
                3D View
              </button>
            </div>

            <div className="twin__status">
              <span>
                <strong className="coral">
                  {running ? simulationStep : total} / {truck.palletCapacity}
                </strong>{" "}
                Pallets
              </span>
              <span>
                <strong>{plan.selected.length}</strong> Complete Orders
              </span>
              <span>
                <strong className="ok">{plan.splitOrders}</strong> Split Orders
              </span>
              {allValidated && <span className="tag tag--success">All Constraints Validated</span>}
            </div>

            <div className="row gap-10">
              {view === "top" && (
                <div className="viewswitch" role="group" aria-label="Colour pallets by">
                  <button
                    className={`viewswitch__btn${colorBy === "order" ? " is-active" : ""}`}
                    onClick={() => setColorBy("order")}
                  >
                    By order
                  </button>
                  <button
                    className={`viewswitch__btn${colorBy === "weight" ? " is-active" : ""}`}
                    onClick={() => setColorBy("weight")}
                  >
                    By weight
                  </button>
                </div>
              )}
              <button
                className={`btn btn--sm ${running ? "btn--secondary" : "btn--primary"}`}
                onClick={running ? stopSimulation : runSimulation}
              >
                {running ? "Stop Simulation" : "Run Loading Simulation"}
              </button>
            </div>
          </header>

          <div className="twin__canvas">
            {view === "top" ? (
              <TopView
                truck={truck}
                placed={placed}
                visibleUpTo={visibleUpTo}
                selectedPalletId={selectedId}
                colorBy={colorBy}
                showDimensions
                onSelect={setSelectedId}
              />
            ) : (
              <ThreeView
                truck={truck}
                placed={placed}
                visibleUpTo={visibleUpTo}
                selectedPalletId={selectedId}
                showDimensions={showDims}
                explode={explode}
                cutaway={cutaway}
                measureMode={measureMode}
                onMeasure={setMeasured}
                preset={preset}
                onSelect={setSelectedId}
              />
            )}
            {view === "3d" && (
              <>
                <div className="twin__tools">
                  <div className="viewswitch" role="group" aria-label="Camera angle">
                    {(["iso", "side", "rear", "top"] as CameraPreset[]).map((option) => (
                      <button
                        key={option}
                        className={`viewswitch__btn${preset === option ? " is-active" : ""}`}
                        onClick={() => setPreset(option)}
                      >
                        {option === "iso" ? "Isometric" : option[0].toUpperCase() + option.slice(1)}
                      </button>
                    ))}
                  </div>

                  <label className="twin__slider">
                    Exploded view
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={explode}
                      onChange={(event) => setExplode(Number(event.target.value))}
                    />
                  </label>

                  <label className="twin__slider">
                    Cutaway
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={cutaway}
                      onChange={(event) => setCutaway(Number(event.target.value))}
                    />
                  </label>

                  <label className="twin__toggle">
                    <input
                      type="checkbox"
                      checked={showDims}
                      onChange={(event) => setShowDims(event.target.checked)}
                    />
                    Dimensions
                  </label>

                  <button
                    className={`btn btn--sm ${measureMode ? "btn--primary" : "btn--secondary"}`}
                    onClick={() => setMeasureMode((on) => !on)}
                  >
                    {measureMode ? "Measuring…" : "Measure"}
                  </button>

                  {measureMode && (
                    <span className="twin__measure">
                      {measured === null
                        ? "Click two pallets"
                        : `${measured.toFixed(2)} m apart`}
                    </span>
                  )}
                </div>
                <p className="twin__hint">
                  Drag to rotate · scroll to zoom · click a pallet. Orders are told apart by
                  the shipping label and the coloured tape band, as on the dock.
                </p>
              </>
            )}
          </div>

          <div className="axles">
            <div className="axles__title">
              Axle load
              <span className={`tag ${axles.withinLimits ? "tag--success" : "tag--warning"}`}>
                {axles.withinLimits ? "Within limits" : "Over limit"}
              </span>
            </div>
            <div className="axles__bars">
              <div className="axle">
                <div className="axle__head">
                  <span>Fifth wheel</span>
                  <b>{axles.kingpinKg.toLocaleString()} kg</b>
                </div>
                <div className="axle__track">
                  <span
                    className="axle__fill"
                    style={{
                      width: `${Math.min(100, (axles.kingpinKg / axles.kingpinLimitKg) * 100)}%`,
                    }}
                  />
                </div>
                <div className="axle__limit">limit {axles.kingpinLimitKg.toLocaleString()} kg</div>
              </div>
              <div className="axle">
                <div className="axle__head">
                  <span>Rear bogie</span>
                  <b>{axles.bogieKg.toLocaleString()} kg</b>
                </div>
                <div className="axle__track">
                  <span
                    className="axle__fill"
                    style={{
                      width: `${Math.min(100, (axles.bogieKg / axles.bogieLimitKg) * 100)}%`,
                    }}
                  />
                </div>
                <div className="axle__limit">limit {axles.bogieLimitKg.toLocaleString()} kg</div>
              </div>
            </div>
          </div>

          <footer className="twin__sequence">
            <div className="twin__sequence-head">
              <span>Loading Sequence</span>
              <span className="muted">
                Nose to door — the last pallet in is the first one out
              </span>
            </div>
            <div className="seq">
              {placed.map((item) => (
                <button
                  key={item.pallet.id}
                  className={`seq__step${
                    item.pallet.id === selectedId ? " seq__step--active" : ""
                  }${running && item.loadingSequence > simulationStep! ? " seq__step--pending" : ""}`}
                  style={{ borderColor: item.order.color }}
                  onClick={() => setSelectedId(item.pallet.id)}
                  title={`${item.pallet.id} · ${item.order.id} · ${item.position.code}`}
                >
                  {item.loadingSequence}
                </button>
              ))}
            </div>
          </footer>
        </section>

        <aside className="twin__side">
          {selected ? (
            <div className="card palletcard">
              <div
                className="palletcard__strip"
                style={{ background: selected.order.color }}
              />
              <div className="card__body">
                <div className="palletcard__head">
                  <div>
                    <div className="palletcard__id">{selected.pallet.id}</div>
                    <div className="palletcard__order">{selected.order.id}</div>
                  </div>
                  <button className="btn btn--ghost btn--sm" onClick={() => setSelectedId(null)}>
                    Close
                  </button>
                </div>

                <dl className="palletcard__facts">
                  <div>
                    <dt>Position</dt>
                    <dd className="coral">{selected.position.code}</dd>
                  </div>
                  <div>
                    <dt>Weight</dt>
                    <dd>{selected.pallet.weightKg} kg</dd>
                  </div>
                  <div>
                    <dt>Dimensions</dt>
                    <dd>
                      {selected.pallet.dimensions.length} × {selected.pallet.dimensions.width} ×{" "}
                      {selected.pallet.dimensions.height} cm
                    </dd>
                  </div>
                  <div>
                    <dt>Handling</dt>
                    <dd>{selected.pallet.handlingLabel}</dd>
                  </div>
                  <div>
                    <dt>Loading sequence</dt>
                    <dd>
                      {selected.loadingSequence} of {total}
                    </dd>
                  </div>
                  <div>
                    <dt>Unloading sequence</dt>
                    <dd>
                      {selected.unloadingSequence} of {total}
                    </dd>
                  </div>
                </dl>

                <div className="palletcard__customer">
                  {selected.order.customer} · pallet {selected.pallet.indexInOrder} of{" "}
                  {selected.order.palletCount}
                </div>
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="card__body">
                <p className="muted" style={{ fontSize: 13 }}>
                  Select a pallet in the truck or a step in the loading sequence to see its
                  details.
                </p>
              </div>
            </div>
          )}

          <div className="card mt-16">
            <div className="card__head">
              <span style={{ fontWeight: 600, fontSize: 14 }}>Orders on board</span>
              <span className="muted" style={{ fontSize: 12 }}>
                {plan.loadedPallets} pallets
              </span>
            </div>
            <ul className="legend">
              {plan.selected.map((order) => (
                <li key={order.id}>
                  <span className="legend__swatch" style={{ background: order.color }} />
                  <span className="legend__id">{order.id}</span>
                  <span className="legend__customer">{order.customer}</span>
                  <span className="legend__count">{order.palletCount}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
