import type { CustomerOrder, Truck } from "../data/types";
import { deferralReason, validatePlan, type ConstraintCheck } from "../engine/arrangement";
import type { PlacedPallet } from "../data/types";
import type { PlanCandidate } from "../engine/optimizer";
import "./AiLoadPlan.css";

interface Props {
  plan: PlanCandidate;
  truck: Truck;
  placed: PlacedPallet[];
  /** True while the planner is looking at the alternative combination */
  showingAlternative: boolean;
  alternativeAvailable: boolean;
  onRegenerate: () => void;
  onRestoreBest: () => void;
  onReviewTwin: () => void;
}

function OrderBar({
  order,
  capacity,
}: {
  order: CustomerOrder;
  capacity: number;
}) {
  return (
    <li className="selected-order">
      <span className="selected-order__marker" style={{ background: order.color }} />
      <span className="selected-order__id">{order.id}</span>
      <span className="selected-order__customer">{order.customer}</span>
      <span className="selected-order__bar">
        <span
          className="selected-order__fill"
          style={{
            width: `${(order.palletCount / capacity) * 100}%`,
            background: order.color,
          }}
        />
      </span>
      <span className="selected-order__pallets">
        {order.palletCount} <span>pallets</span>
      </span>
    </li>
  );
}

function CheckRow({ check }: { check: ConstraintCheck }) {
  const passed = check.status === "Passed";
  return (
    <li className="check">
      <span className={`check__icon check__icon--${passed ? "pass" : "fail"}`}>
        {passed ? "✓" : "!"}
      </span>
      <span className="check__label">{check.label}</span>
      <span className="check__detail">{check.detail}</span>
      <span className={`tag ${passed ? "tag--success" : "tag--warning"}`}>{check.status}</span>
    </li>
  );
}

export default function AiLoadPlan({
  plan,
  truck,
  placed,
  showingAlternative,
  alternativeAvailable,
  onRegenerate,
  onRestoreBest,
  onReviewTwin,
}: Props) {
  const checks = validatePlan(plan, truck, placed);
  const allPassed = checks.every((check) => check.status === "Passed");
  const deferred = plan.deferred;

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">AI Load Plan</h1>
          <p className="page__subtitle">
            Recommended Complete-Order Combination for {truck.id}
          </p>
        </div>
        <div className="page__actions">
          {showingAlternative ? (
            <button className="btn btn--secondary" onClick={onRestoreBest}>
              Back to Recommended
            </button>
          ) : (
            <button
              className="btn btn--secondary"
              onClick={onRegenerate}
              disabled={!alternativeAvailable}
            >
              Regenerate Plan
            </button>
          )}
          <button className="btn btn--primary btn--lg" onClick={onReviewTwin}>
            Review Digital Twin
          </button>
        </div>
      </div>

      {showingAlternative && (
        <div className="notice notice--warning">
          <strong>Alternative combination.</strong> Same truck, a different set of
          complete orders. The recommended plan scores higher on order priority and
          dispatch deadline.
        </div>
      )}

      <section className="recommendation">
        <header className="recommendation__head">
          <div>
            <div className="recommendation__eyebrow">Recommended combination</div>
            <h2 className="recommendation__title">
              {plan.selected.length} complete customer orders fill{" "}
              <strong>{plan.loadedPallets}</strong> of {truck.palletCapacity} pallet slots
            </h2>
          </div>
          <span className={`tag ${allPassed ? "tag--success" : "tag--warning"}`}>
            {allPassed ? "All Constraints Passed" : "Review Required"}
          </span>
        </header>

        <div className="recommendation__figures">
          <div className="figure">
            <div className="figure__label">Selected Truck</div>
            <div className="figure__value">{truck.id}</div>
            <div className="figure__hint">{truck.type}</div>
          </div>
          <div className="figure">
            <div className="figure__label">Destination</div>
            <div className="figure__value" style={{ fontSize: 20 }}>
              {truck.destination}
            </div>
            <div className="figure__hint">Single hub, no mixing</div>
          </div>
          <div className="figure">
            <div className="figure__label">Total Pallets</div>
            <div className="figure__value figure__value--coral">
              {plan.loadedPallets} / {truck.palletCapacity}
            </div>
            <div className="figure__hint">{plan.remainingPallets} slots free</div>
          </div>
          <div className="figure">
            <div className="figure__label">Capacity Utilization</div>
            <div className="figure__value figure__value--coral">{plan.utilization}%</div>
            <div className="figure__hint">
              {plan.totalWeightKg.toLocaleString()} kg of{" "}
              {truck.weightCapacityKg.toLocaleString()} kg
            </div>
          </div>
          <div className="figure">
            <div className="figure__label">Complete Orders</div>
            <div className="figure__value">{plan.selected.length}</div>
            <div className="figure__hint">Every order fully on board</div>
          </div>
          <div className="figure">
            <div className="figure__label">Split Orders</div>
            <div className="figure__value" style={{ color: "var(--success)" }}>
              {plan.splitOrders}
            </div>
            <div className="figure__hint">No order divided</div>
          </div>
        </div>
      </section>

      <div className="plan-columns">
        <section>
          <h2 className="section-title">
            Selected Complete Orders
            <span className="section-title__count">
              {plan.loadedPallets} pallets in total
            </span>
          </h2>
          <div className="card">
            <ul className="selected-orders">
              {plan.selected.map((order) => (
                <OrderBar key={order.id} order={order} capacity={truck.palletCapacity} />
              ))}
              <li className="selected-order selected-order--total">
                <span className="selected-order__marker selected-order__marker--empty" />
                <span className="selected-order__id">Total</span>
                <span className="selected-order__customer" />
                <span className="selected-order__bar" />
                <span className="selected-order__pallets">
                  {plan.loadedPallets} / {truck.palletCapacity}
                </span>
              </li>
            </ul>
          </div>

          <h2 className="section-title mt-24">Why This Plan?</h2>
          <div className="card">
            <ul className="reasons">
              <li>
                <span className="reasons__num">1</span>
                <div>
                  <strong>Same destination hub</strong>
                  <p>All selected orders are routed to {truck.destination}.</p>
                </div>
              </li>
              <li>
                <span className="reasons__num">2</span>
                <div>
                  <strong>Complete customer orders only</strong>
                  <p>
                    Every order contributes all of its pallets — no order is divided
                    between trucks.
                  </p>
                </div>
              </li>
              <li>
                <span className="reasons__num">3</span>
                <div>
                  <strong>Best valid truck-capacity match</strong>
                  <p>
                    No other combination of complete orders fills more of the{" "}
                    {truck.palletCapacity} pallet slots.
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </section>

        <section>
          <h2 className="section-title">
            Deferred to Next Load Plan
            <span className="section-title__count">
              {deferred.length} order{deferred.length === 1 ? "" : "s"}
            </span>
          </h2>

          <div className="stack gap-10">
            {deferred.map((order) => {
              const { reason, suggestion } = deferralReason(order, plan, truck);
              return (
                <article className="deferred" key={order.id}>
                  <header className="deferred__head">
                    <span className="row gap-10">
                      <span className="row-marker" style={{ background: order.color }} />
                      <span className="deferred__id">{order.id}</span>
                    </span>
                    <span className="tag tag--warning">Deferred</span>
                  </header>
                  <div className="deferred__customer">{order.customer}</div>
                  <div className="deferred__pallets">
                    <strong>{order.palletCount}</strong> pallets — kept together
                  </div>
                  <p className="deferred__reason">{reason}</p>
                  <p className="deferred__suggestion">{suggestion}</p>
                </article>
              );
            })}
          </div>

          <h2 className="section-title mt-24">Constraint Validation</h2>
          <div className="card">
            <ul className="checks">
              {checks.map((check) => (
                <CheckRow key={check.label} check={check} />
              ))}
            </ul>
          </div>
        </section>
      </div>
    </main>
  );
}
