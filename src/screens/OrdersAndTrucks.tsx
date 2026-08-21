import { Fragment, useState } from "react";

import type { CustomerOrder, Truck } from "../data/types";
import { handlingTags, orderTotalWeight } from "../data/types";
import { evaluateTrucks } from "../engine/optimizer";
import "./OrdersAndTrucks.css";

interface Props {
  orders: CustomerOrder[];
  trucks: Truck[];
  selectedTruckId: string;
  recommendedTruckId?: string;
  onSelectTruck: (id: string) => void;
  onGenerate: () => void;
}

const PRIORITY_TAG: Record<CustomerOrder["priority"], string> = {
  High: "tag--coral",
  Medium: "tag--navy",
  Standard: "tag--neutral",
};

function OrderDetails({ order }: { order: CustomerOrder }) {
  const sample = order.pallets[0];
  const { fragile, stackable, temperature, ventilation, instructions } = order.handling;

  const facts: [string, string][] = [
    ["Pallet type", order.palletType],
    ["Total weight", `${orderTotalWeight(order).toLocaleString()} kg`],
    [
      "Product dimensions",
      `${sample.dimensions.length} × ${sample.dimensions.width} × ${sample.dimensions.height} cm`,
    ],
    ["Stackability", stackable ? "Stackable" : "Non-stackable"],
    ["Fragility", fragile ? "Fragile" : "Standard"],
    ["Temperature", temperature ?? "Ambient"],
    ["Ventilation", ventilation ? "Required" : "Not required"],
    ["Dispatch deadline", order.dispatchDeadline],
  ];

  return (
    <div className="details">
      <div className="details__facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <div className="details__label">{label}</div>
            <div className="details__value">{value}</div>
          </div>
        ))}
      </div>

      <div className="details__instructions">
        <span className="details__label">Handling instructions</span>
        {instructions}
      </div>

      <div className="details__pallets">
        <div className="details__label">
          Pallets in this order — {order.palletCount}
        </div>
        <div className="pallet-chips">
          {order.pallets.map((pallet) => (
            <span
              key={pallet.id}
              className="pallet-chip"
              style={{ borderColor: order.color }}
              title={`${pallet.weightKg} kg`}
            >
              <span className="pallet-chip__dot" style={{ background: order.color }} />
              {pallet.id}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function OrdersAndTrucks({
  orders,
  trucks,
  selectedTruckId,
  recommendedTruckId,
  onSelectTruck,
  onGenerate,
}: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const options = evaluateTrucks(orders, trucks);
  const readyOrders = orders.filter((order) => order.readiness === "Ready");
  const readyPallets = readyOrders.reduce((sum, order) => sum + order.palletCount, 0);
  const hasCompatibleTruck = options.some((option) => option.compatible);

  const handleGenerate = () => {
    setProcessing(true);
    window.setTimeout(() => {
      setProcessing(false);
      onGenerate();
    }, 1400);
  };

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Orders &amp; Trucks</h1>
          <p className="page__subtitle">
            Ready customer orders and available trucks for Hub JED-02
          </p>
        </div>
        <div className="page__actions">
          <div className="ready-summary">
            <strong>{readyOrders.length}</strong> orders
            <span className="step__arrow">·</span>
            <strong className="ready-summary__pallets">{readyPallets}</strong> pallets ready
          </div>
          <button
            className="btn btn--primary btn--lg"
            onClick={handleGenerate}
            disabled={processing || readyOrders.length === 0 || !hasCompatibleTruck}
          >
            {processing ? "Analyzing…" : "Generate AI Load Plan"}
          </button>
        </div>
      </div>

      {processing && (
        <div className="processing" role="status">
          <span className="processing__bar" />
          Analyzing complete orders, pallets, trucks, and constraints…
        </div>
      )}

      <section className="mt-8">
        <h2 className="section-title">
          Ready Customer Orders
          <span className="section-title__count">
            Each row is one complete customer order, spread across its pallets
          </span>
        </h2>

        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 150 }}>Order ID</th>
                <th>Customer</th>
                <th style={{ width: 130 }}>Destination</th>
                <th style={{ width: 90 }}>Pallets</th>
                <th style={{ width: 100 }}>Priority</th>
                <th style={{ width: 190 }}>Handling status</th>
                <th style={{ width: 100 }}>Readiness</th>
                <th style={{ width: 90 }} />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <Fragment key={order.id}>
                  <tr
                    className={`order-row${expanded === order.id ? " order-row--open" : ""}`}
                    onClick={() =>
                      setExpanded((current) => (current === order.id ? null : order.id))
                    }
                  >
                    <td>
                      <span className="row gap-10">
                        <span
                          className="row-marker"
                          style={{ background: order.color }}
                        />
                        <span className="table__id">{order.id}</span>
                      </span>
                    </td>
                    <td>{order.customer}</td>
                    <td>{order.destination}</td>
                    <td>
                      <span className="table__pallets">{order.palletCount}</span>
                    </td>
                    <td>
                      <span className={`tag ${PRIORITY_TAG[order.priority]}`}>
                        {order.priority}
                      </span>
                    </td>
                    <td>
                      <span className="handling-tags">
                        {handlingTags(order.handling).map((tag) => (
                          <span
                            key={tag}
                            className={`tag ${
                              tag === "Standard" ? "tag--neutral" : "tag--navy"
                            }`}
                          >
                            {tag}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td>
                      <span className="tag tag--success">{order.readiness}</span>
                    </td>
                    <td className="order-row__toggle">
                      {expanded === order.id ? "Hide" : "View pallets"}
                    </td>
                  </tr>
                  {expanded === order.id && (
                    <tr>
                      <td colSpan={8} className="details__cell">
                        <OrderDetails order={order} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-24">
        <h2 className="section-title">
          Available Trucks
          <span className="section-title__count">
            Capacity is counted in pallet slots
          </span>
        </h2>

        <div className="trucks">
          {options.map(({ truck, plan, compatible }) => {
            const selected = truck.id === selectedTruckId;
            const recommended = truck.id === recommendedTruckId;

            return (
              <button
                key={truck.id}
                type="button"
                className={`truck${selected ? " truck--selected" : ""}${
                  compatible ? "" : " truck--disabled"
                }`}
                disabled={!compatible}
                onClick={() => onSelectTruck(truck.id)}
              >
                <div className="truck__head">
                  <span className="truck__id">{truck.id}</span>
                  {recommended && <span className="tag tag--coral">Recommended</span>}
                  {!compatible && <span className="tag tag--neutral">{truck.availability}</span>}
                </div>
                <div className="truck__type">{truck.type}</div>

                <dl className="truck__facts">
                  <div>
                    <dt>Pallet capacity</dt>
                    <dd className="truck__capacity">{truck.palletCapacity}</dd>
                  </div>
                  <div>
                    <dt>Weight capacity</dt>
                    <dd>{truck.weightCapacityKg.toLocaleString()} kg</dd>
                  </div>
                  <div>
                    <dt>Destination</dt>
                    <dd>{truck.destination}</dd>
                  </div>
                  <div>
                    <dt>Availability</dt>
                    <dd>{truck.availability}</dd>
                  </div>
                </dl>

                {plan && (
                  <div className="truck__fit">
                    Best fit: <strong>{plan.loadedPallets}</strong> / {truck.palletCapacity}{" "}
                    pallets from <strong>{plan.selected.length}</strong> complete orders
                  </div>
                )}
                {!compatible && (
                  <div className="truck__fit truck__fit--muted">
                    Not available for this hub
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
