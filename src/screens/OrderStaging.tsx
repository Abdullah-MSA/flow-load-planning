import { useMemo, useState, type ReactNode } from "react";

import type { Submission } from "../data/submission";
import type { CustomerOrder, Truck } from "../data/types";
import {
  handlingTags,
  isMeasured,
  orderCompletion,
  orderTypeSummary,
} from "../data/types";
import StagingView from "../twin/StagingView";
import "./OrderStaging.css";

interface Props {
  orders: CustomerOrder[];
  truck: Truck;
  /** The customer's handover, when there has been one */
  submission: Submission | null;
  onGenerate: () => void;
  /** The FLOW import bar, when the shell offers one */
  importBar?: ReactNode;
  /** Where the orders came from, when not from a customer handover */
  sourceLabel?: string;
}

/**
 * Operations, step 1 — the shipment before anything has been planned.
 *
 * Everything that is going to travel, standing on the warehouse floor at the
 * size it really is. No truck, no positions, no sequence: those are answers,
 * and this screen is the question.
 *
 * The list on the right carries only what a marshaller needs at a glance —
 * which order, how many pallets, where it is going, whether its data is good.
 * Pallet IDs and handling open on a click, because twenty-seven chips laid out
 * at once is a wall, not a list.
 */
export default function OrderStaging({ orders, truck, submission, onGenerate, importBar, sourceLabel }: Props) {
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  const [selectedPalletId, setSelectedPalletId] = useState<string | null>(null);

  const pallets = useMemo(() => orders.flatMap((order) => order.pallets), [orders]);
  const totalPallets = pallets.length;
  const totalWeight = pallets.reduce((sum, pallet) => sum + (pallet.weightKg ?? 0), 0);

  const selected = useMemo(() => {
    for (const order of orders) {
      const pallet = order.pallets.find((item) => item.id === selectedPalletId);
      if (pallet) return { pallet, order };
    }
    return null;
  }, [orders, selectedPalletId]);

  /** Selecting a pallet anywhere marks its order in the list, and the reverse. */
  const ownerOrderId = selected?.order.id ?? null;
  const highlightOrderId = openOrderId ?? ownerOrderId;

  const selectPallet = (palletId: string | null) => {
    setSelectedPalletId(palletId);
    if (palletId) setOpenOrderId(null);
  };

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Orders &amp; Pallets</h1>
          <p className="page__subtitle">
            {orders.length} orders · {totalPallets} pallets staged for {truck.destination}
          </p>
        </div>
        <div className="page__actions">
          <span className={`tag ${submission || sourceLabel ? "tag--success" : "tag--warning"}`}>
            {sourceLabel
              ? sourceLabel
              : submission
              ? `${submission.reference} · ${submission.orderCount} orders received`
              : "Awaiting customer submission"}
          </span>
        </div>
      </div>

      {importBar}

      <div className="staging">
        <section className="staging__stage card">
          <header className="staging__bar">
            <span className="staging__title">Staging area</span>
            <span className="staging__hint">
              Drag to rotate · scroll to zoom · click a pallet
            </span>
          </header>

          <div className="staging__canvas">
            <StagingView
              orders={orders}
              selectedPalletId={selectedPalletId}
              highlightOrderId={highlightOrderId}
              onSelect={selectPallet}
            />
          </div>

          {selected && (
            <footer className="staging__selected">
              <span className="row-marker" style={{ background: selected.order.color }} />
              <span className="staging__selectedid">{selected.pallet.id}</span>
              <dl className="staging__facts">
                <div>
                  <dt>Order</dt>
                  <dd>{selected.order.id}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{selected.pallet.type}</dd>
                </div>
                <div>
                  <dt>Footprint</dt>
                  <dd>
                    {isMeasured(selected.pallet)
                      ? `${selected.pallet.footprintMm.lengthMm} × ${selected.pallet.footprintMm.widthMm} mm`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Height</dt>
                  <dd>{selected.pallet.heightMm ?? "—"} mm</dd>
                </div>
                <div>
                  <dt>Weight</dt>
                  <dd>{selected.pallet.weightKg ?? "—"} kg</dd>
                </div>
              </dl>
              <button className="btn btn--ghost btn--sm" onClick={() => selectPallet(null)}>
                Close
              </button>
            </footer>
          )}
        </section>

        <aside className="staging__side">
          <div className="card staging__list">
            <div className="card__head">
              <span style={{ fontWeight: 600, fontSize: 14 }}>Orders</span>
              <span className="muted" style={{ fontSize: 12 }}>
                {totalWeight.toLocaleString()} kg
              </span>
            </div>

            <ul className="orderlist">
              {orders.map((order) => {
                const open = order.id === openOrderId;
                const owns = order.id === ownerOrderId;
                const status = orderCompletion(order).status;
                const ok = status !== "Incomplete";

                return (
                  <li key={order.id} className={owns ? "is-owner" : undefined}>
                    <button
                      className={`orderlist__row${open ? " is-open" : ""}`}
                      onClick={() => {
                        setOpenOrderId(open ? null : order.id);
                        setSelectedPalletId(null);
                      }}
                      aria-expanded={open}
                    >
                      <span className="row-marker" style={{ background: order.color }} />
                      <span className="orderlist__id">{order.id}</span>
                      <span className="orderlist__summary">
                        {order.palletCount} pallets · {orderTypeSummary(order) || "—"}
                      </span>
                      <span className={`tag ${ok ? "tag--success" : "tag--warning"}`}>
                        {ok ? "Validated" : "Incomplete"}
                      </span>
                      <span className={`ordercard__chev${open ? " is-open" : ""}`}>›</span>
                    </button>

                    {(open || owns) && (
                      <div className="orderlist__ids">
                        {order.pallets.map((pallet) => (
                          <button
                            key={pallet.id}
                            className={`palletchip${
                              pallet.id === selectedPalletId ? " is-selected" : ""
                            }`}
                            onClick={() => selectPallet(pallet.id)}
                          >
                            {pallet.id}
                          </button>
                        ))}
                      </div>
                    )}

                    {open && (
                      <dl className="orderlist__detail">
                        <div>
                          <dt>Destination</dt>
                          <dd>{order.destination}</dd>
                        </div>
                        <div>
                          <dt>Pallet types</dt>
                          <dd>{orderTypeSummary(order) || "—"}</dd>
                        </div>
                        <div>
                          <dt>Deadline</dt>
                          <dd>{order.dispatchDeadline}</dd>
                        </div>
                        <div>
                          <dt>Priority</dt>
                          <dd>{order.priority}</dd>
                        </div>
                        <div className="orderlist__handling">
                          <dt>Handling</dt>
                          <dd>
                            {handlingTags(order.handling).map((tag) => (
                              <span className="tag tag--neutral" key={tag}>
                                {tag}
                              </span>
                            ))}
                          </dd>
                        </div>
                      </dl>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <button className="btn btn--primary btn--lg staging__generate" onClick={onGenerate}>
            Generate AI Load Plan
          </button>
        </aside>
      </div>
    </main>
  );
}
