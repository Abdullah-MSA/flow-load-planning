import { useCallback, useEffect, useMemo, useState } from "react";

import { packPlan, planReadiness } from "../engine/arrangement";
import type { FleetPlan } from "../engine/fleet";
import type { PlanCandidate } from "../engine/optimizer";
import type { PlacedPallet, Truck } from "../data/types";
import DockScene, { type CameraPreset } from "../twin/DockScene";
import TopView from "../twin/TopView";
import "./LoadPlan.css";

interface Props {
  plan: PlanCandidate;
  truck: Truck;
  placed: PlacedPallet[];
  planId: string;
  /** Every trailer this shipment was spread over */
  fleet: FleetPlan;
  activeTruck: number;
  onSelectTruck: (index: number) => void;
  onBack: () => void;
  onStartLoading: () => void;
}

const PRESETS: Array<[CameraPreset, string]> = [
  ["iso", "Isometric"],
  ["side", "Side"],
  ["top", "Top"],
  ["dock", "Interior"],
];

const SPEEDS = [1, 2, 4];

/**
 * Screen 3 — the load plan and the Digital Twin.
 *
 * The twin on the left is the plan happening; the map on the right is the plan
 * written down. Clicking a pallet in either one selects it in the other,
 * because they are two views of one thing, not two screens sharing a page.
 */
export default function LoadPlan({
  plan,
  truck,
  placed,
  planId,
  fleet,
  activeTruck,
  onSelectTruck,
  onBack,
  onStartLoading,
}: Props) {
  const total = placed.length;

  const [view, setView] = useState<"twin" | "plan">("twin");
  const [step, setStep] = useState(total);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [preset, setPreset] = useState<CameraPreset>("iso");
  // Opens revealed. The trailer now has curtains and a roof, so a cutaway of 0
  // is a sealed box — correct, but not what this screen is for on arrival.
  const [cutaway, setCutaway] = useState(1);
  const [showDims, setShowDims] = useState(true);
  const [selectedPalletId, setSelectedPalletId] = useState<string | null>(null);
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const pack = useMemo(() => packPlan(plan, truck), [plan, truck]);
  const readiness = useMemo(
    () => planReadiness(plan, truck, placed),
    [plan, truck, placed],
  );
  const selected = useMemo(
    () => placed.find((item) => item.pallet.id === selectedPalletId) ?? null,
    [placed, selectedPalletId],
  );

  /**
   * Orders missing from this trailer because a different one is carrying them.
   *
   * `plan.deferred` is everything this truck did not take, which since the
   * shipment can span two trailers now includes orders that are perfectly well
   * loaded — on the other one.
   */
  const carriedElsewhere = useMemo(
    () =>
      plan.deferred
        .map((order) => {
          const carrier = fleet.loads.find(
            (load) =>
              load.truck.id !== truck.id &&
              load.plan.selected.some((selected) => selected.id === order.id),
          );
          return carrier ? { order, truckId: carrier.truck.id } : null;
        })
        .filter((item): item is { order: (typeof plan.deferred)[number]; truckId: string } =>
          item !== null,
        ),
    [plan.deferred, fleet.loads, truck.id],
  );

  const rows = useMemo(() => {
    const grouped = new Map<number, PlacedPallet[]>();
    for (const item of placed) {
      const list = grouped.get(item.position.row) ?? [];
      list.push(item);
      grouped.set(item.position.row, list);
    }
    return [...grouped.entries()].sort((a, b) => a[0] - b[0]);
  }, [placed]);

  const handleStepComplete = useCallback(() => {
    setStep((previous) => Math.min(total, previous + 1));
  }, [total]);

  useEffect(() => {
    if (step >= total) setPlaying(false);
  }, [step, total]);

  const replay = () => {
    setSelectedPalletId(null);
    setStep(0);
    setPlaying(true);
  };

  const togglePlay = () => {
    if (step >= total) {
      replay();
      return;
    }
    setPlaying((on) => !on);
  };

  const nudge = (delta: number) => {
    setPlaying(false);
    setStep((previous) => Math.max(0, Math.min(total, previous + delta)));
  };

  /** Selecting a pallet reveals it, so it is never hidden behind the playhead */
  const selectPallet = (palletId: string | null) => {
    setSelectedPalletId(palletId);
    if (!palletId) return;
    const item = placed.find((p) => p.pallet.id === palletId);
    if (item && item.loadingSequence > step) {
      setPlaying(false);
      setStep(total);
    }
  };

  return (
    <main className="page page--wide">
      <div className="page__head">
        <div>
          <h1 className="page__title">AI Load Plan</h1>
          <p className="page__subtitle">
            {planId} · Truck {truck.id} · {truck.destination}
          </p>

          {/* Only when the shipment needed a second trailer. One truck needs no
              switch, and an empty switch is furniture. */}
          {fleet.loads.length > 1 && (
            <div className="viewswitch mt-8" role="group" aria-label="Truck">
              {fleet.loads.map((load, index) => (
                <button
                  key={load.truck.id}
                  className={`viewswitch__btn${index === activeTruck ? " is-active" : ""}`}
                  onClick={() => onSelectTruck(index)}
                >
                  Truck {load.truck.id}
                  <em className="viewswitch__count">{load.plan.loadedPallets}</em>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="page__actions">
          <span className={`tag ${readiness.validated ? "tag--success" : "tag--warning"}`}>
            {readiness.validated
              ? "Plan Validated"
              : `${readiness.failed.length} check${readiness.failed.length === 1 ? "" : "s"} to resolve`}
          </span>
          <button className="btn btn--secondary" onClick={onBack}>
            Back to Orders
          </button>
          <button
            className="btn btn--primary btn--lg"
            onClick={onStartLoading}
            disabled={!readiness.validated}
          >
            Start Physical Loading
          </button>
        </div>
      </div>

      <div className="plan">
        {/* ------------------------------------------------------- the twin */}
        <section className="plan__stage card">
          <header className="plan__bar">
            <div className="viewswitch" role="tablist" aria-label="View">
              <button
                role="tab"
                aria-selected={view === "twin"}
                className={`viewswitch__btn${view === "twin" ? " is-active" : ""}`}
                onClick={() => setView("twin")}
              >
                3D Twin
              </button>
              <button
                role="tab"
                aria-selected={view === "plan"}
                className={`viewswitch__btn${view === "plan" ? " is-active" : ""}`}
                onClick={() => setView("plan")}
              >
                Plan View
              </button>
            </div>

            {view === "twin" && (
              <div className="viewswitch" role="group" aria-label="Camera angle">
                {PRESETS.map(([option, label]) => (
                  <button
                    key={option}
                    className={`viewswitch__btn${preset === option ? " is-active" : ""}`}
                    onClick={() => setPreset(option)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="plan__barright">
              {view === "twin" && (
                <>
                  <label className="plan__slider">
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
                  <label className="plan__toggle">
                    <input
                      type="checkbox"
                      checked={showDims}
                      onChange={(event) => setShowDims(event.target.checked)}
                    />
                    Dimensions
                  </label>
                </>
              )}
            </div>
          </header>

          <div className="plan__canvas">
            {view === "twin" ? (
              <DockScene
                truck={truck}
                placed={placed}
                step={step}
                playing={playing}
                cycleSeconds={1.9 / speed}
                selectedPalletId={selectedPalletId}
                highlightOrderId={openOrderId}
                showDimensions={showDims}
                cutaway={cutaway}
                preset={preset}
                onSelect={selectPallet}
                onStepComplete={handleStepComplete}
              />
            ) : (
              <div className="plan__topview">
                <TopView
                  truck={truck}
                  placed={placed}
                  visibleUpTo={step}
                  selectedPalletId={selectedPalletId}
                  highlightOrderId={openOrderId}
                  showDimensions
                  onSelect={selectPallet}
                />
              </div>
            )}
          </div>

          {/* --------------------------------------------------- playback */}
          <footer className="playback">
            <div className="playback__controls">
              <button
                className="playback__btn"
                onClick={() => nudge(-1)}
                disabled={step === 0}
                title="Previous pallet"
              >
                ‹
              </button>
              <button className="btn btn--primary btn--sm" onClick={togglePlay}>
                {playing ? "Pause" : step >= total ? "Replay" : "Play"}
              </button>
              <button
                className="playback__btn"
                onClick={() => nudge(1)}
                disabled={step >= total}
                title="Next pallet"
              >
                ›
              </button>
              <button className="btn btn--secondary btn--sm" onClick={replay}>
                Restart
              </button>
            </div>

            <div className="playback__track">
              <span className="playback__fill" style={{ width: `${(step / total) * 100}%` }} />
            </div>

            <div className="playback__count">
              <strong>{step}</strong> / {total} loaded
            </div>

            <div className="viewswitch" role="group" aria-label="Speed">
              {SPEEDS.map((option) => (
                <button
                  key={option}
                  className={`viewswitch__btn${speed === option ? " is-active" : ""}`}
                  onClick={() => setSpeed(option)}
                >
                  {option}×
                </button>
              ))}
            </div>
          </footer>
        </section>

        {/* --------------------------------------------------- the load map */}
        <aside className="plan__side">
          {/* The whole point of the engine is that no order is cut in half, so
              Split Orders is a headline figure and Deferred only appears when
              there is something deferred to talk about. */}
          <div className="loadstats">
            <div>
              <span className="loadstats__value coral">{total}</span>
              <span className="loadstats__label">Pallets</span>
            </div>
            <div>
              <span className="loadstats__value">{pack.rowCount ?? pack.rows.length}</span>
              <span className="loadstats__label">Rows</span>
            </div>
            <div>
              <span className="loadstats__value">{plan.selected.length}</span>
              <span className="loadstats__label">Complete Orders</span>
            </div>
            <div>
              <span className={`loadstats__value${plan.splitOrders ? " warn" : " ok"}`}>
                {plan.splitOrders}
              </span>
              <span className="loadstats__label">Split Orders</span>
            </div>
          </div>

          <div className="loadstats__note">
            <span>
              {total} pallets · {pack.rowCount ?? pack.rows.length} rows ·{" "}
              {(pack.usedLengthMm / 1000).toFixed(2)} m of{" "}
              {(truck.innerLengthMm / 1000).toFixed(2)} m
            </span>
            {plan.deferred.length > 0 && (
              <span className="tag tag--warning">
                {plan.deferred.length} deferred
              </span>
            )}
          </div>

          {!readiness.validated && (
            <ul className="planblocks">
              {readiness.failed.map((check) => (
                <li key={check.label}>
                  <strong>{check.label}</strong>
                  <span>{check.detail}</span>
                </li>
              ))}
            </ul>
          )}

          {selected ? (
            <div className="card palletcard">
              <div className="palletcard__strip" style={{ background: selected.order.color }} />
              <div className="card__body">
                <div className="palletcard__head">
                  <div>
                    <div className="palletcard__id">{selected.pallet.id}</div>
                    <div className="palletcard__order">{selected.order.id}</div>
                  </div>
                  <button
                    className="btn btn--ghost btn--sm"
                    onClick={() => setSelectedPalletId(null)}
                  >
                    Close
                  </button>
                </div>

                <dl className="palletcard__facts">
                  <div>
                    <dt>Position</dt>
                    <dd className="coral">{selected.position.code}</dd>
                  </div>
                  <div>
                    <dt>Type</dt>
                    <dd>{selected.pallet.type}</dd>
                  </div>
                  <div>
                    <dt>Footprint</dt>
                    <dd>
                      {selected.pallet.footprintMm.lengthMm} × {selected.pallet.footprintMm.widthMm} mm
                    </dd>
                  </div>
                  <div>
                    <dt>Height</dt>
                    <dd>{selected.pallet.heightMm} mm</dd>
                  </div>
                  <div>
                    <dt>Weight</dt>
                    <dd>{selected.pallet.weightKg} kg</dd>
                  </div>
                  <div>
                    <dt>Destination</dt>
                    <dd>{selected.order.destination}</dd>
                  </div>
                  <div>
                    <dt>Load step</dt>
                    <dd>
                      {selected.loadingSequence} of {total}
                    </dd>
                  </div>
                  <div>
                    <dt>Unload step</dt>
                    <dd>
                      {selected.unloadingSequence} of {total}
                    </dd>
                  </div>
                </dl>

                <div className="palletcard__status">
                  <span
                    className={`tag ${
                      selected.loadingSequence <= step ? "tag--success" : "tag--neutral"
                    }`}
                  >
                    {selected.loadingSequence <= step ? "On board" : "Waiting"}
                  </span>
                  <span className="muted">{selected.pallet.handlingLabel}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="card__body">
                <p className="muted" style={{ fontSize: 13 }}>
                  Select a pallet in the twin or the map to see its details.
                </p>
              </div>
            </div>
          )}

          <div className="card loadmap">
            <div className="card__head">
              <span style={{ fontWeight: 600, fontSize: 14 }}>Load map</span>
              <span className="muted" style={{ fontSize: 12 }}>
                Nose to door
              </span>
            </div>

            <div className="loadmap__rows">
              {rows.map(([rowIndex, items]) => (
                <div className="maprow" key={rowIndex}>
                  <span className="maprow__label">R{rowIndex}</span>
                  <div className="maprow__cells">
                    {items.map((item) => {
                      const loaded = item.loadingSequence <= step;
                      return (
                        <button
                          key={item.pallet.id}
                          className={`mapcell${loaded ? " is-loaded" : ""}${
                            item.pallet.id === selectedPalletId ? " is-selected" : ""
                          }${item.order.id === openOrderId ? " is-inorder" : ""}`}
                          style={{ borderBottomColor: item.order.color }}
                          onClick={() => selectPallet(item.pallet.id)}
                          title={`${item.pallet.id} · ${item.order.id} · ${item.position.code}`}
                        >
                          {item.pallet.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <ul className="legend">
              {plan.selected.map((order) => {
                const open = order.id === openOrderId;
                return (
                  <li
                    key={order.id}
                    className={`legend__clickable${open ? " is-open" : ""}`}
                    onClick={() => setOpenOrderId(open ? null : order.id)}
                  >
                    <span className="legend__swatch" style={{ background: order.color }} />
                    <span className="legend__id">{order.id}</span>
                    <span className="legend__customer">Complete</span>
                    <span className="legend__count">{order.palletCount}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Orders this trailer turned down that another one took. Not a
              problem to solve — just where the rest of the shipment went. */}
          {carriedElsewhere.map(({ order, truckId }) => (
            <div className="deferred" key={order.id}>
              <header className="deferred__head">
                <span className="row gap-10">
                  <span className="row-marker" style={{ background: order.color }} />
                  <span className="deferred__id">{order.id}</span>
                </span>
                <span className="tag tag--navy">Truck {truckId}</span>
              </header>
              <div className="deferred__pallets">
                <strong>{order.palletCount}</strong> pallets — kept together
              </div>
              <p className="deferred__reason">
                Moved whole to the second trailer rather than split across two.
              </p>
            </div>
          ))}

          {/* Orders on no trailer at all, each with the reason of its own that
              kept it off — never simply that a truck filled up. */}
          {fleet.unassigned.map(({ order, reason }) => (
            <div className="deferred" key={order.id}>
              <header className="deferred__head">
                <span className="row gap-10">
                  <span className="row-marker" style={{ background: order.color }} />
                  <span className="deferred__id">{order.id}</span>
                </span>
                <span className="tag tag--warning">Not loaded</span>
              </header>
              <div className="deferred__pallets">
                <strong>{order.palletCount}</strong> pallets — kept together
              </div>
              <p className="deferred__reason">{reason}</p>
              <p className="deferred__suggestion">
                Resolve this before the shipment can travel complete.
              </p>
            </div>
          ))}
        </aside>
      </div>
    </main>
  );
}
