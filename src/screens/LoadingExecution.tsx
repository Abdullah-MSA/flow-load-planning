import { useMemo, useState } from "react";

import type { CustomerOrder, PlacedPallet, Truck } from "../data/types";
import type { PlanCandidate } from "../engine/optimizer";
import TopView from "../twin/TopView";
import "./LoadingExecution.css";

interface Props {
  plan: PlanCandidate;
  truck: Truck;
  placed: PlacedPallet[];
  /** How many complete orders are already on board */
  loadedOrders: number;
  onLoadedOrdersChange: (count: number) => void;
  onReviewFinalLoad: () => void;
  onBack: () => void;
}

type Feedback =
  | { kind: "success"; orderId: string; pallets: number }
  | { kind: "mismatch"; expected: string; scannedPallet: string; scannedOrder: string }
  | null;

/**
 * Loading is driven one complete order at a time: the team stages the whole
 * order, scans it once, and all of its pallets go on board together. That is
 * what keeping an order intact looks like on the dock.
 */
export default function LoadingExecution({
  plan,
  truck,
  placed,
  loadedOrders,
  onLoadedOrdersChange,
  onReviewFinalLoad,
  onBack,
}: Props) {
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [confirming, setConfirming] = useState(false);

  const orders = plan.selected; // already in loading sequence
  const totalOrders = orders.length;
  const totalPallets = placed.length;
  const complete = loadedOrders >= totalOrders;
  const current: CustomerOrder | null = orders[loadedOrders] ?? null;

  /** Pallets of the orders already loaded */
  const loadedPallets = useMemo(
    () => orders.slice(0, loadedOrders).reduce((sum, order) => sum + order.palletCount, 0),
    [orders, loadedOrders],
  );

  const currentPallets = useMemo(
    () => (current ? placed.filter((item) => item.order.id === current.id) : []),
    [placed, current],
  );

  const justCompleted = loadedOrders > 0 ? orders[loadedOrders - 1] : null;

  const advance = () => {
    setFeedback(null);
    onLoadedOrdersChange(loadedOrders + 1);
  };

  const scanCorrect = () => {
    if (!current) return;
    setFeedback({ kind: "success", orderId: current.id, pallets: current.palletCount });
    window.setTimeout(advance, 650);
  };

  /** Demonstration: a pallet belonging to a different order is presented */
  const scanWrong = () => {
    if (!current) return;
    const decoy = placed.find((item) => item.order.id !== current.id);
    if (!decoy) return;
    setFeedback({
      kind: "mismatch",
      expected: current.id,
      scannedPallet: decoy.pallet.id,
      scannedOrder: decoy.order.id,
    });
  };

  const jumpTo = (index: number) => {
    setFeedback(null);
    onLoadedOrdersChange(Math.max(0, Math.min(totalOrders, index)));
  };

  const progress = Math.round((loadedPallets / totalPallets) * 100);
  const firstPosition = currentPallets[0]?.position.code;
  const lastPosition = currentPallets.at(-1)?.position.code;

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Loading Execution</h1>
          <p className="page__subtitle">
            Truck {truck.id} · {truck.destination} ·{" "}
            <span className={complete ? "exec__state exec__state--done" : "exec__state"}>
              {complete ? "Loading Complete" : "Loading in Progress"}
            </span>
          </p>
        </div>
        <div className="page__actions">
          <button className="btn btn--secondary" onClick={onBack}>
            Back to Digital Twin
          </button>
          <button
            className="btn btn--primary btn--lg"
            onClick={onReviewFinalLoad}
            disabled={!complete}
          >
            Review Final Load
          </button>
        </div>
      </div>

      <div className="exec">
        <section className="exec__twin card">
          <header className="exec__twinbar">
            <span className="exec__twintitle">Digital Twin — live</span>
            <div className="exec__progress">
              <span className="exec__progressbar">
                <span className="exec__progressfill" style={{ width: `${progress}%` }} />
              </span>
              <span className="exec__progresstext">
                <strong>{loadedPallets}</strong> of {totalPallets} pallets ·{" "}
                {totalPallets - loadedPallets} remaining
              </span>
            </div>
          </header>

          <div className="exec__canvas">
            <TopView
              truck={truck}
              placed={placed}
              visibleUpTo={loadedPallets}
              highlightOrderId={current?.id ?? null}
              showDimensions
            />
          </div>

          <footer className="exec__seq">
            <div className="twin__sequence-head">
              <span>Loading Sequence — one complete order per step</span>
              <span className="muted">Select any step to jump to it</span>
            </div>
            <div className="orderseq">
              {orders.map((order, index) => {
                const done = index < loadedOrders;
                const isCurrent = index === loadedOrders;
                return (
                  <button
                    key={order.id}
                    className={`orderstep${done ? " orderstep--done" : ""}${
                      isCurrent ? " orderstep--current" : ""
                    }`}
                    style={{ borderBottomColor: order.color }}
                    onClick={() => jumpTo(index)}
                  >
                    <span className="orderstep__n">{index + 1}</span>
                    <span className="orderstep__id">{order.id}</span>
                    <span className="orderstep__pallets">{order.palletCount} pallets</span>
                  </button>
                );
              })}
            </div>
          </footer>
        </section>

        <aside className="exec__side">
          {complete ? (
            <div className="card task task--done">
              <div className="card__body">
                <div className="task__doneicon">✓</div>
                <h2 className="task__donetitle">All {totalPallets} pallets loaded</h2>
                <p className="task__donetext">
                  {totalOrders} complete customer orders are on board with no splits.
                </p>
                <button className="btn btn--primary btn--lg" onClick={onReviewFinalLoad}>
                  Review Final Load
                </button>
              </div>
            </div>
          ) : (
            current && (
              <div className="card task">
                <div className="task__strip" style={{ background: current.color }} />
                <div className="card__body">
                  <div className="task__step">
                    Step {loadedOrders + 1} of {totalOrders}
                  </div>
                  <div className="task__pallet">{current.id}</div>
                  <div className="task__order">{current.customer}</div>

                  <div className="task__position">
                    Load all <strong>{current.palletCount} pallets</strong>
                    <span className="task__range">
                      positions {firstPosition} — {lastPosition}
                    </span>
                  </div>

                  <dl className="task__facts">
                    <div>
                      <dt>Pallets</dt>
                      <dd>{current.palletCount}</dd>
                    </div>
                    <div>
                      <dt>Weight</dt>
                      <dd>
                        {currentPallets
                          .reduce((sum, item) => sum + item.pallet.weightKg, 0)
                          .toLocaleString()}{" "}
                        kg
                      </dd>
                    </div>
                    <div>
                      <dt>Handling</dt>
                      <dd>{currentPallets[0]?.pallet.handlingLabel}</dd>
                    </div>
                  </dl>

                  <div className="task__ids">
                    <span className="details__label">Pallet IDs in this order</span>
                    <div className="task__chips">
                      {currentPallets.map((item) => (
                        <span
                          key={item.pallet.id}
                          className="task__chip"
                          title={`${item.position.code} · ${item.pallet.weightKg} kg`}
                        >
                          {item.pallet.id}
                          <b>{item.position.code}</b>
                        </span>
                      ))}
                    </div>
                  </div>

                  {feedback?.kind === "success" && (
                    <div className="feedback feedback--ok">
                      {feedback.orderId} verified — {feedback.pallets} pallets loaded
                    </div>
                  )}

                  {feedback?.kind === "mismatch" && (
                    <div className="feedback feedback--warn">
                      <strong>Pallet from another order</strong>
                      <div className="feedback__rows">
                        <span>Expected</span>
                        <b>{feedback.expected}</b>
                        <span>Scanned</span>
                        <b>
                          {feedback.scannedPallet} ({feedback.scannedOrder})
                        </b>
                      </div>
                      <button
                        className="btn btn--secondary btn--sm mt-8"
                        onClick={() => setFeedback(null)}
                      >
                        Try Again
                      </button>
                    </div>
                  )}

                  <div className="task__actions">
                    <button className="btn btn--primary btn--lg" onClick={scanCorrect}>
                      Scan Order
                    </button>
                    <button className="btn btn--secondary" onClick={() => setConfirming(true)}>
                      Confirm Manually
                    </button>
                  </div>

                  <button className="task__demo" onClick={scanWrong}>
                    Demo: scan a pallet from another order
                  </button>
                </div>
              </div>
            )
          )}

          {justCompleted && !complete && (
            <div className="order-complete">
              <span className="tag tag--success">{justCompleted.id} Complete</span>
              <span className="muted">all {justCompleted.palletCount} pallets on board</span>
            </div>
          )}

          <div className="card mt-16">
            <div className="card__head">
              <span style={{ fontWeight: 600, fontSize: 14 }}>Orders</span>
              <span className="muted" style={{ fontSize: 12 }}>
                {loadedOrders} of {totalOrders} complete
              </span>
            </div>
            <ul className="legend">
              {orders.map((order, index) => {
                const done = index < loadedOrders;
                return (
                  <li key={order.id}>
                    <span className="legend__swatch" style={{ background: order.color }} />
                    <span className="legend__id">{order.id}</span>
                    <span className="legend__customer">
                      {done ? "Complete" : `${order.palletCount} pallets waiting`}
                    </span>
                    <span
                      className={done ? "legend__count legend__count--done" : "legend__count"}
                    >
                      {done ? "✓" : order.palletCount}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>

      {confirming && current && (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="modal__box">
            <h3 className="modal__title">Confirm manually</h3>
            <p className="modal__text">
              Confirm that all <strong>{current.palletCount} pallets</strong> of order{" "}
              <strong>{current.id}</strong> are placed at positions{" "}
              <strong>
                {firstPosition} — {lastPosition}
              </strong>{" "}
              without scanning.
            </p>
            <div className="modal__actions">
              <button className="btn btn--secondary" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button
                className="btn btn--primary"
                onClick={() => {
                  setConfirming(false);
                  advance();
                }}
              >
                Confirm Loaded
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
