import type { Role } from "../data/roles";
import { ROLES } from "../data/roles";
import "./RoleSelect.css";

interface Props {
  onChoose: (role: Role) => void;
}

/**
 * The way in.
 *
 * A customer and a Flow loader are doing different jobs on the same shipment,
 * and putting them in one workflow made the customer walk past four screens
 * they have no business seeing. This is not authentication — it is the fork.
 */
export default function RoleSelect({ onChoose }: Props) {
  return (
    <main className="rolegate">
      <div className="rolegate__panel">
        <h1 className="rolegate__title">How would you like to continue?</h1>

        <div className="rolegate__options">
          {ROLES.map((option) => (
            <button
              key={option.id}
              className="rolecard"
              onClick={() => onChoose(option.id)}
            >
              <span className="rolecard__mark" aria-hidden="true">
                {option.id === "customer" ? <CustomerMark /> : <StaffMark />}
              </span>
              <span className="rolecard__name">{option.name}</span>
              <span className="rolecard__hint">{option.hint}</span>
            </button>
          ))}
        </div>
        <a className="rolegate__flowfile" href="#flow" dir="rtl">
          تجربة: تخطيط التحميل من ملف إكسل FLOW ←
        </a>
      </div>
    </main>
  );
}

/*
 * The two marks say what the two routes are, not what they are called.
 *
 * A customer owns goods and declares them; Flow owns the vehicle and loads it.
 * So one is a palletised load with its shipping label, the other is a loaded
 * trailer. They read as a pair — the thing being sent, and the thing that
 * sends it — which is the whole distinction the screen is asking about.
 *
 * Drawn at the same stroke weight as the rest of the interface, and kept to a
 * few bold shapes: at 28 px anything finer turns to mush.
 */

/** The customer's own consignment: a palletised load with a shipping label. */
function CustomerMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      width="28"
      height="28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* the load, drawn isometric like the pallets in the twin */}
      <path d="M16 4.5 27 10v11l-11 5.5L5 21V10z" />
      <path d="M5 10l11 5.5L27 10" />
      <path d="M16 15.5v11" />
      {/* The shipping label, lying flat on the near face rather than drawn
          upright on top of it — the face runs down-right at half slope, so a
          square label on it is a parallelogram of the same slope. Drawn large:
          at 28 px a small one is a smudge, and a smudge is worse than nothing. */}
      <path d="M7.4 14.3 12.9 17v3.8L7.4 18z" />
    </svg>
  );
}

/**
 * Flow's side of it: a trailer with cargo on board.
 *
 * Drawn naturally it sits low and left of the box and reads smaller than the
 * crate beside it, so the group is pulled back to the middle and scaled up.
 * The stroke is thinned by the same factor, because scaling a drawing thickens
 * its lines and the two marks have to carry the same weight.
 */
function StaffMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      width="28"
      height="28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.52"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform="translate(16 16) scale(1.12) translate(-14.5 -17.4)">
        {/* trailer body */}
        <path d="M2.5 9.5h15.5v11H2.5z" />
        {/* tractor unit: cab, then the bonnet sloping down to the bumper */}
        <path d="M18 13h4.6l3.9 4.3v3.2H18z" />
        {/* the load on board — two pallets stood against the headboard */}
        <path d="M5.2 13.6h4v6.9h-4zM10.6 15.4h4v5.1h-4z" />
        {/* Running gear, tucked up under the body: set any lower and the
            wheels read as floating below a vehicle they are not attached to. */}
        <circle cx="9" cy="23" r="2.4" />
        <circle cx="23.4" cy="23" r="2.4" />
        <path d="M11.4 23h9.6M2.5 23h4.1" />
      </g>
    </svg>
  );
}
