interface Props {
  hub: string;
  truckId?: string;
}

export default function Topbar({ hub, truckId }: Props) {
  return (
    <header className="topbar">
      <img className="topbar__logo" src="/flow-logo.png" alt="Flow — Progressive Logistics" />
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
