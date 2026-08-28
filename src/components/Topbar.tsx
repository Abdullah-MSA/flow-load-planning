// Imported rather than referenced by path, so the bundler rewrites the URL and
// the logo resolves wherever the app is served from — a sub-path on GitHub
// Pages, the root in development, anywhere else later.
import logo from "../assets/flow-logo.png";
import type { Role } from "../data/roles";
import { roleBadge } from "../data/roles";

interface Props {
  hub: string;
  truckId?: string;
  /** Which route is open — absent on the role-selection screen */
  role?: Role;
  onSwitchRole?: () => void;
}

export default function Topbar({ hub, truckId, role, onSwitchRole }: Props) {
  return (
    <header className="topbar">
      <div className="topbar__brand">
        <img className="topbar__logo" src={logo} alt="Flow — Progressive Logistics" />
        {role && <span className={`rolechip rolechip--${role}`}>{roleBadge(role)}</span>}
      </div>

      <div className="topbar__context">
        <span>Destination</span>
        <strong>{hub}</strong>
        {truckId && (
          <>
            <span className="step__arrow">|</span>
            <span>Truck</span>
            <strong>{truckId}</strong>
          </>
        )}
        {onSwitchRole && (
          <button className="btn btn--ghost btn--sm topbar__switch" onClick={onSwitchRole}>
            Switch role
          </button>
        )}
      </div>
    </header>
  );
}
