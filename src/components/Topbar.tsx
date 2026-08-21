// Imported rather than referenced by path, so the bundler rewrites the URL and
// the logo resolves wherever the app is served from — a sub-path on GitHub
// Pages, the root in development, anywhere else later.
import logo from "../assets/flow-logo.png";

interface Props {
  hub: string;
  truckId?: string;
}

export default function Topbar({ hub, truckId }: Props) {
  return (
    <header className="topbar">
      <img className="topbar__logo" src={logo} alt="Flow — Progressive Logistics" />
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
      </div>
    </header>
  );
}
