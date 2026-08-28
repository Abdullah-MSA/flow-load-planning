import { accountInitials, type ACCOUNT } from "../data/dataset";
import type { Submission } from "../data/submission";
import "./ShipmentSubmitted.css";

interface Props {
  account: typeof ACCOUNT;
  submission: Submission | null;
  onEdit: () => void;
}

/**
 * The end of the customer's route.
 *
 * The shipment has been handed to Flow, and what happens next — planning,
 * loading, verification — happens on the other side of that handover. This
 * screen says what was sent and under what reference, and stops.
 */
export default function ShipmentSubmitted({ account, submission, onEdit }: Props) {
  return (
    <main className="page page--narrow">
      <section className="card submitted">
        <div className="card__body">
          <div className="submitted__icon" aria-hidden="true">
            ✓
          </div>
          <h1 className="submitted__title">Shipment submitted to Flow</h1>

          <div className="submitted__account">
            <span className="account__avatar" aria-hidden="true">
              {accountInitials(account.company)}
            </span>
            <div>
              <div className="account__company">{account.company}</div>
              <div className="account__name">{account.contact}</div>
            </div>
          </div>

          <dl className="submitted__facts">
            <div>
              <dt>Shipment reference</dt>
              <dd className="coral">{submission?.reference ?? "—"}</dd>
            </div>
            <div>
              <dt>Orders submitted</dt>
              <dd>{submission?.orderCount ?? 0}</dd>
            </div>
            <div>
              <dt>Pallets</dt>
              <dd>{submission?.palletCount ?? 0}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span className="tag tag--success">Received by Flow</span>
              </dd>
            </div>
          </dl>

          <button className="btn btn--secondary" onClick={onEdit}>
            Back to Shipment Details
          </button>
        </div>
      </section>
    </main>
  );
}
