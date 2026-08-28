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
      </div>
    </main>
  );
}

/* Line icons at the same weight as the rest of the interface — a shipping
   label for the customer, a pallet stack for the dock. */

function CustomerMark() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 4h13l5 5v19H7z" />
      <path d="M20 4v5h5" />
      <path d="M11 15h10M11 20h10M11 25h6" />
    </svg>
  );
}

function StaffMark() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 22h24" />
      <path d="M7 22v-6h8v6M17 22v-10h8v10" />
      <path d="M7 16h8M17 12h8" />
    </svg>
  );
}
