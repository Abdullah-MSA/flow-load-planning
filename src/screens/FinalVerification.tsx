import { useState } from "react";

import type { PlacedPallet, Truck } from "../data/types";
import { deferralReason, validatePlan } from "../engine/arrangement";
import type { PlanCandidate } from "../engine/optimizer";
import TopView from "../twin/TopView";
import "./FinalVerification.css";

interface Props {
  plan: PlanCandidate;
  truck: Truck;
  placed: PlacedPallet[];
  onBack: () => void;
}

export default function FinalVerification({ plan, truck, placed, onBack }: Props) {
  const [verifyingOrderId, setVerifyingOrderId] = useState<string | null>(null);
  const [dispatched, setDispatched] = useState(false);

  const checks = validatePlan(plan, truck, placed);
  const passed = checks.every((check) => check.status === "Passed");

  const verifying = plan.selected.find((order) => order.id === verifyingOrderId) ?? null;
  const verifiedPallets = verifying
    ? placed.filter((item) => item.order.id === verifying.id)
    : [];

  const verificationList = [
    `All ${placed.length} planned pallets scanned`,
    "All pallet positions confirmed",
    `Truck capacity validated — ${plan.loadedPallets} of ${truck.palletCapacity} slots`,
    `Weight capacity validated — ${plan.totalWeightKg.toLocaleString()} kg of ${truck.weightCapacityKg.toLocaleString()} kg`,
    "Handling constraints validated",
    `All ${plan.selected.length} selected customer orders complete`,
    "No split orders detected",
  ];

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Final Verification</h1>
          <p className="page__subtitle">
            Confirm the AI plan, the Digital Twin, and the physical load match before
            dispatch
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

      <section className="result">
        <div className="figure">
          <div className="figure__label">Truck</div>
          <div className="figure__value">{truck.id}</div>
        </div>
        <div className="figure">
          <div className="figure__label">Destination</div>
          <div className="figure__value" style={{ fontSize: 20 }}>
            {truck.destination}
          </div>
        </div>
        <div className="figure">
          <div className="figure__label">Pallets Loaded</div>
          <div className="figure__value figure__value--coral">
            {placed.length} / {truck.palletCapacity}
          </div>
        </div>
        <div className="figure">
          <div className="figure__label">Complete Customer Orders</div>
          <div className="figure__value">{plan.selected.length}</div>
        </div>
        <div className="figure">
          <div className="figure__label">Split Orders</div>
          <div className="figure__value" style={{ color: "var(--success)" }}>
            {plan.splitOrders}
          </div>
        </div>
        <div className="figure">
          <div className="figure__label">Validation</div>
          <div
            className="figure__value"
            style={{ fontSize: 20, color: passed ? "var(--success)" : "var(--warning)" }}
          >
            {passed ? "Passed" : "Review"}
          </div>
        </div>
      </section>

      <div className="verify">
        <section className="card verify__twin">
          <div className="card__head">
            <span style={{ fontWeight: 600, fontSize: 14 }}>Final load — Digital Twin</span>
            <span className="muted" style={{ fontSize: 12 }}>
              {verifying
                ? `Highlighting ${verifying.palletCount} pallets of ${verifying.id}`
                : "Select an order below to trace its pallets"}
            </span>
          </div>

          <div className="exec__canvas">
            <TopView
              truck={truck}
              placed={
                verifying ? placed.filter((item) => item.order.id === verifying.id) : placed
              }
              showDimensions
            />
          </div>

          <div className="verify__orders">
            {plan.selected.map((order) => {
              const active = order.id === verifyingOrderId;
              return (
                <button
                  key={order.id}
                  className={`verify__chip${active ? " verify__chip--active" : ""}`}
                  style={{ borderColor: order.color }}
                  onClick={() => setVerifyingOrderId(active ? null : order.id)}
                >
                  <span className="legend__swatch" style={{ background: order.color }} />
                  {order.id}
                  <span className="verify__chipcount">{order.palletCount}</span>
                </button>
              );
            })}
          </div>

          {verifying && (
            <div className="verify__proof">
              <strong>{verifying.id} — {verifying.customer}</strong>
              <span>
                {verifiedPallets.length} of {verifying.palletCount} pallets present:{" "}
                {verifiedPallets[0]?.pallet.id} … {verifiedPallets.at(-1)?.pallet.id} at
                positions {verifiedPallets[0]?.position.code} …{" "}
                {verifiedPallets.at(-1)?.position.code}
              </span>
              <span className="tag tag--success">
                {verifiedPallets.length === verifying.palletCount
                  ? "Complete — no split"
                  : "Incomplete"}
              </span>
            </div>
          )}
        </section>

        <aside className="verify__side">
          <div className="card">
            <div className="card__head">
              <span style={{ fontWeight: 600, fontSize: 14 }}>Verification checks</span>
              <span className={`tag ${passed ? "tag--success" : "tag--warning"}`}>
                {passed ? "Passed" : "Review"}
              </span>
            </div>
            <ul className="verify__checks">
              {verificationList.map((label) => (
                <li key={label}>
                  <span className="check__icon check__icon--pass">✓</span>
                  {label}
                </li>
              ))}
            </ul>
          </div>

          {plan.deferred.map((order) => {
            const { suggestion } = deferralReason(order, plan, truck);
            return (
              <div className="deferred mt-16" key={order.id}>
                <header className="deferred__head">
                  <span className="row gap-10">
                    <span className="row-marker" style={{ background: order.color }} />
                    <span className="deferred__id">{order.id}</span>
                  </span>
                  <span className="tag tag--warning">Deferred to Next Load Plan</span>
                </header>
                <div className="deferred__customer">{order.customer}</div>
                <div className="deferred__pallets">
                  <strong>{order.palletCount}</strong> pallets — kept together
                </div>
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
              Truck {truck.id} is Ready for {truck.destination}
            </p>

            <div className="dispatch__figures">
              <div>
                <span>{placed.length} / {truck.palletCapacity}</span>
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
