import { useMemo, useState } from "react";

import type { PlacedPallet, Truck } from "../data/types";
import {
  deferralReason,
  loadSequenceCheck,
  packPlan,
  validatePlan,
  weightBalance,
  type ConstraintCheck,
} from "../engine/arrangement";
import type { PlanCandidate } from "../engine/optimizer";
import {
  manualConfirmations,
  scanStatusLine,
  verificationSummary,
  type ScanEvent,
} from "../engine/verification";
import TopView from "../twin/TopView";
import "./FinalVerification.css";

interface Props {
  plan: PlanCandidate;
  truck: Truck;
  planId: string;
  placed: PlacedPallet[];
  events: ScanEvent[];
  onBack: () => void;
}

/**
 * Screen 5 — the dispatch check.
 *
 * Every line here is derived from something that happened. The scan checks read
 * the loading log rather than the plan, so if a pallet was waved through on an
 * override this screen says so, and if one was never scanned at all it refuses
 * to release the truck. A dispatch note that prints "verified" regardless is
 * worse than no dispatch note.
 */
export default function FinalVerification({
  plan,
  truck,
  planId,
  placed,
  events,
  onBack,
}: Props) {
  const [tracingOrderId, setTracingOrderId] = useState<string | null>(null);
  const [dispatched, setDispatched] = useState(false);

  const summary = useMemo(() => verificationSummary(events, placed), [events, placed]);
  const overrides = useMemo(() => manualConfirmations(events), [events]);
  const pack = useMemo(() => packPlan(plan, truck), [plan, truck]);
  const balance = useMemo(() => weightBalance(placed, truck), [placed, truck]);

  const checks = useMemo<ConstraintCheck[]>(() => {
    const loading: ConstraintCheck[] = [
      {
        label: "Scan Verification",
        status: summary.complete ? "Passed" : "Failed",
        detail: scanStatusLine(summary),
        correction: summary.complete ? undefined : "Return to loading and scan the rest.",
      },
      {
        label: "Loading Sequence",
        status: summary.sequenceValid ? "Passed" : "Failed",
        detail: summary.sequenceValid
          ? `${summary.confirmed} pallets confirmed in plan order, nose to door`
          : "A pallet was confirmed out of sequence",
        correction: summary.sequenceValid ? undefined : "Re-run the loading pass from the start.",
      },
      {
        label: "Loading Errors",
        status: summary.outstanding === 0 ? "Passed" : "Failed",
        detail:
          summary.rejected === 0
            ? "No wrong pallets presented"
            : `${summary.rejected} wrong pallet${summary.rejected === 1 ? "" : "s"} rejected and corrected`,
        correction: summary.outstanding === 0 ? undefined : "Resolve the outstanding pallets.",
      },
      {
        label: "Manual Verification",
        status: summary.unauthorisedOverrides === 0 ? "Passed" : "Failed",
        detail:
          summary.manual === 0
            ? "No pallets bypassed the scanner"
            : `${summary.manual} confirmed manually, each with a supervisor and a reason`,
        correction:
          summary.unauthorisedOverrides === 0
            ? undefined
            : "An override was taken without a supervisor or a reason.",
      },
    ];

    return [...loading, ...validatePlan(plan, truck, placed), loadSequenceCheck(placed)];
  }, [summary, plan, truck, placed]);

  const failed = checks.filter((check) => check.status === "Failed");
  const passed = failed.length === 0;

  const tracing = plan.selected.find((order) => order.id === tracingOrderId) ?? null;
  const tracedPallets = tracing
    ? placed.filter((item) => item.order.id === tracing.id)
    : [];

  const floorPct = Math.round((pack.usedLengthMm / truck.innerLengthMm) * 100);

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Final Verification</h1>
          <p className="page__subtitle">
            {planId} · Truck {truck.id} · {truck.destination}
          </p>
        </div>
        <div className="page__actions">
          <button className="btn btn--secondary" onClick={onBack} disabled={dispatched}>
            Back to Loading
          </button>
          <button
            className="btn btn--primary btn--lg"
            onClick={() => setDispatched(true)}
            disabled={!passed || dispatched}
          >
            Confirm Dispatch
          </button>
        </div>
      </div>

      <section className="summary">
        <div className="figure">
          <div className="figure__label">Pallets Loaded</div>
          <div className="figure__value figure__value--coral">
            {summary.confirmed} / {summary.total}
          </div>
        </div>
        <div className="figure">
          <div className="figure__label">Complete Orders</div>
          <div className="figure__value">{plan.selected.length}</div>
        </div>
        <div className="figure">
          <div className="figure__label">Split Orders</div>
          <div className="figure__value" style={{ color: "var(--success)" }}>
            {plan.splitOrders}
          </div>
        </div>
        {/* Only shown when something was actually deferred — a zero here is
            noise next to the figure that matters, which is split orders. */}
        {plan.deferred.length > 0 && (
          <div className="figure">
            <div className="figure__label">Deferred Orders</div>
            <div className="figure__value" style={{ color: "var(--warning)" }}>
              {plan.deferred.length}
            </div>
          </div>
        )}
        <div className="figure">
          <div className="figure__label">Scanned</div>
          <div className="figure__value">{summary.scanned}</div>
        </div>
        <div className="figure">
          <div className="figure__label">Manually Verified</div>
          <div
            className="figure__value"
            style={{ color: summary.manual ? "var(--warning)" : undefined }}
          >
            {summary.manual}
          </div>
        </div>
        <div className="figure">
          <div className="figure__label">Outstanding</div>
          <div
            className="figure__value"
            style={{ color: summary.outstanding ? "var(--warning)" : "var(--success)" }}
          >
            {summary.outstanding}
          </div>
        </div>
        <div className="figure">
          <div className="figure__label">Weight</div>
          <div className="figure__value" style={{ fontSize: 19 }}>
            {plan.totalWeightKg.toLocaleString()}
            <span className="figure__hint"> / {truck.weightCapacityKg.toLocaleString()} kg</span>
          </div>
        </div>
        <div className="figure">
          <div className="figure__label">Floor Used</div>
          <div className="figure__value" style={{ fontSize: 19 }}>
            {(pack.usedLengthMm / 1000).toFixed(2)} m
            <span className="figure__hint"> / {floorPct}%</span>
          </div>
        </div>
      </section>

      {failed.length > 0 && (
        <div className="blocked">
          <span className="tag tag--warning">Dispatch blocked</span>
          <span>
            {failed.length} check{failed.length === 1 ? "" : "s"} to resolve before this truck can
            leave
          </span>
        </div>
      )}

      <div className="verify">
        <section className="card verify__twin">
          <div className="card__head">
            <span style={{ fontWeight: 600, fontSize: 14 }}>Final load</span>
            <span className="muted" style={{ fontSize: 12 }}>
              {tracing
                ? `Tracing ${tracing.palletCount} pallets of ${tracing.id}`
                : "Select an order to trace its pallets"}
            </span>
          </div>

          <div className="exec__canvas">
            <TopView
              truck={truck}
              placed={tracing ? tracedPallets : placed}
              selectedPalletId={null}
              showDimensions
            />
          </div>

          <div className="verify__orders">
            {plan.selected.map((order) => {
              const active = order.id === tracingOrderId;
              return (
                <button
                  key={order.id}
                  className={`verify__chip${active ? " verify__chip--active" : ""}`}
                  style={{ borderBottomColor: order.color }}
                  onClick={() => setTracingOrderId(active ? null : order.id)}
                >
                  <span className="legend__swatch" style={{ background: order.color }} />
                  {order.id}
                  <span className="verify__chipcount">{order.palletCount}</span>
                </button>
              );
            })}
          </div>

          {tracing && (
            <div className="verify__proof">
              <strong>{tracing.id}</strong>
              <span>
                {tracedPallets.length} of {tracing.palletCount} pallets ·{" "}
                {tracedPallets[0]?.pallet.id} … {tracedPallets.at(-1)?.pallet.id} at{" "}
                {tracedPallets[0]?.position.code} … {tracedPallets.at(-1)?.position.code}
              </span>
              <span className="tag tag--success">
                {tracedPallets.length === tracing.palletCount ? "Complete — no split" : "Incomplete"}
              </span>
            </div>
          )}
        </section>

        <aside className="verify__side">
          <div className="card">
            <div className="card__head">
              <span style={{ fontWeight: 600, fontSize: 14 }}>Verification</span>
              <span className={`tag ${passed ? "tag--success" : "tag--warning"}`}>
                {passed ? "Ready for Dispatch" : `${failed.length} to resolve`}
              </span>
            </div>

            <ul className="verify__checks">
              {checks.map((check) => {
                const ok = check.status === "Passed";
                return (
                  <li key={check.label} className={ok ? undefined : "check--failed"}>
                    <span className={`check__icon check__icon--${ok ? "pass" : "fail"}`}>
                      {ok ? "✓" : "!"}
                    </span>
                    <span className="check__body">
                      <span className="check__label">{check.label}</span>
                      <span className="check__detail">{check.detail}</span>
                      {!ok && check.correction && (
                        <span className="check__fix">{check.correction}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="verify__balance">
              <span>Weight distribution</span>
              <span className="verify__balancebar">
                <span
                  className="verify__balancefill"
                  style={{ width: `${balance.frontShare}%` }}
                />
              </span>
              <span className="verify__balancetext">
                <strong>{balance.frontShare}%</strong> front
              </span>
            </div>
          </div>

          {overrides.length > 0 && (
            <div className="card mt-16 overrides">
              <div className="card__head">
                <span style={{ fontWeight: 600, fontSize: 14 }}>Manual verifications</span>
                <span className="tag tag--warning">{overrides.length}</span>
              </div>
              <ul className="overrides__list">
                {overrides.map((event) => (
                  <li key={`${event.expectedId}-${event.at}`}>
                    <span className="overrides__id">{event.expectedId}</span>
                    <span className="overrides__meta">
                      {event.orderId} · {event.truckId}
                    </span>
                    <span className="overrides__reason">{event.reason}</span>
                    <span className="overrides__who">
                      {event.supervisor} ·{" "}
                      {new Date(event.at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {plan.deferred.map((order) => {
            const { reason, suggestion } = deferralReason(order, plan, truck);
            return (
              <div className="deferred mt-16" key={order.id}>
                <header className="deferred__head">
                  <span className="row gap-10">
                    <span className="row-marker" style={{ background: order.color }} />
                    <span className="deferred__id">{order.id}</span>
                  </span>
                  <span className="tag tag--warning">Deferred</span>
                </header>
                <div className="deferred__pallets">
                  <strong>{order.palletCount}</strong> pallets — kept together
                </div>
                <p className="deferred__reason">{reason}</p>
                <p className="deferred__suggestion">{suggestion}</p>
              </div>
            );
          })}
        </aside>
      </div>

      {dispatched && (
        <div className="dispatch" role="dialog" aria-modal="true">
          <div className="dispatch__box">
            <div className="dispatch__icon">✓</div>
            <h2 className="dispatch__title">Dispatch Confirmed</h2>
            <p className="dispatch__text">
              Truck {truck.id} is ready for {truck.destination}
            </p>

            <div className="dispatch__figures">
              <div>
                <span>
                  {summary.confirmed} / {summary.total}
                </span>
                Pallets
              </div>
              <div>
                <span>{plan.selected.length}</span>
                Complete Orders
              </div>
              <div>
                <span className="ok">{plan.splitOrders}</span>
                Split Orders
              </div>
              <div>
                <span>{summary.scanned}</span>
                Scanned
              </div>
            </div>

            <button className="btn btn--secondary" onClick={() => setDispatched(false)}>
              Back to Verification
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
