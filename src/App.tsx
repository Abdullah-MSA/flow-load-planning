import { useCallback, useMemo, useState } from "react";

import StepIndicator from "./components/StepIndicator";
import Topbar from "./components/Topbar";
import { ACCOUNT, HUB, ORDERS, TRUCK, planIdFor } from "./data/dataset";
import { STAFF_STEPS, type Role } from "./data/roles";
import { buildSubmission, submittableOrders, type Submission } from "./data/submission";
import type { CustomerOrder } from "./data/types";
import { arrangeLoad } from "./engine/arrangement";
import { planFleet, type FleetPlan } from "./engine/fleet";
import type { ScanEvent } from "./engine/verification";
import CustomerAccount from "./screens/CustomerAccount";
import FinalVerification from "./screens/FinalVerification";
import LoadPlan from "./screens/LoadPlan";
import OrderStaging from "./screens/OrderStaging";
import RoleSelect from "./screens/RoleSelect";
import ScanVerification from "./screens/ScanVerification";
import ShipmentSubmitted from "./screens/ShipmentSubmitted";
import FlowImport, { type FlowChoice } from "./flow-ui/FlowImport";
import type { DayPlan } from "./flow/plan";
import { groupFleet } from "./flow/twin";

/**
 * The shell.
 *
 * Two routes over one shipment. The customer declares it and hands it over;
 * Flow plans, loads and verifies what was handed over. Both read the same
 * `orders` array, which is why a dimension typed on the customer screen shows
 * up in the geometry, the twin and the scan sequence without being copied
 * anywhere — there is only one copy of it.
 */
export default function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [orders, setOrders] = useState<CustomerOrder[]>(ORDERS);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [submissionCount, setSubmissionCount] = useState(0);

  const [customerStep, setCustomerStep] = useState(1);
  const [staffStep, setStaffStep] = useState(1);
  const [staffReached, setStaffReached] = useState(1);

  const [fleet, setFleet] = useState<FleetPlan | null>(null);
  const [activeTruck, setActiveTruck] = useState(0);

  /** FLOW's own orders, when an Excel export has been loaded on the staff route */
  const [flowDays, setFlowDays] = useState<DayPlan[] | null>(null);
  const [flowChoice, setFlowChoice] = useState<FlowChoice | null>(null);
  const flowRoute = useMemo(() => {
    const day = flowDays?.find((d) => d.date === flowChoice?.date);
    const group = day?.groups[flowChoice?.group ?? 0];
    return group ? groupFleet(group) : null;
  }, [flowDays, flowChoice]);

  /**
   * Scan events, kept per trailer.
   *
   * Two trucks are loaded by two people at two doors, and a scan belongs to the
   * truck it was taken at. Keying the log by truck id means switching trailers
   * shows that trailer's progress rather than a total nobody can act on.
   */
  const [eventsByTruck, setEventsByTruck] = useState<Record<string, ScanEvent[]>>({});

  /** The trailer currently being looked at — truck one until told otherwise. */
  const load = fleet?.loads[activeTruck] ?? null;
  const truck = load?.truck ?? TRUCK;
  const plan = load?.plan ?? null;
  const planId = planIdFor(truck.id);
  const placed = useMemo(() => (plan ? arrangeLoad(plan, truck) : []), [plan, truck]);
  const events = eventsByTruck[truck.id] ?? [];

  const goToStaff = (next: number) => {
    setStaffStep(next);
    setStaffReached((current) => Math.max(current, next));
  };

  /**
   * Editing the shipment invalidates everything built on top of it — the plan,
   * the scan log, and the handover itself. A plan for pallets that have since
   * changed size is worse than no plan.
   */
  const handleOrdersChange = useCallback((next: CustomerOrder[]) => {
    setOrders(next);
    setFleet(null);
    setActiveTruck(0);
    setEventsByTruck({});
    setSubmission(null);
    setStaffStep(1);
    setStaffReached(1);
  }, []);

  const submitShipment = () => {
    const sequence = submissionCount + 1;
    setSubmissionCount(sequence);
    setSubmission(buildSubmission(ACCOUNT.id, submittableOrders(orders), sequence));
    setCustomerStep(2);
  };

  const generatePlan = () => {
    // Truck one is filled by the existing planner; anything left that could
    // still travel goes on a second trailer rather than being deferred for the
    // sole reason that truck one ran out of floor.
    setFleet(flowRoute ? flowRoute.fleet : planFleet(orders, TRUCK));
    setActiveTruck(0);
    setEventsByTruck({});
    goToStaff(2);
  };

  const selectTruck = (index: number) => {
    setActiveTruck(index);
    setStaffStep(2);
    setStaffReached((current) => Math.min(current, 2));
  };

  const startLoading = () => {
    setEventsByTruck((current) => ({ ...current, [truck.id]: [] }));
    goToStaff(3);
  };

  const recordScan = (event: ScanEvent) =>
    setEventsByTruck((current) => ({
      ...current,
      [truck.id]: [...(current[truck.id] ?? []), event],
    }));

  /** A different set of orders: whatever was planned for the old one is gone. */
  const resetStaff = () => {
    setFleet(null);
    setActiveTruck(0);
    setEventsByTruck({});
    setStaffStep(1);
    setStaffReached(1);
  };

  const loadFlow = (days: DayPlan[]) => {
    setFlowDays(days);
    const first = days.find((d) => d.groups.length) ?? days[0];
    setFlowChoice(first ? { date: first.date, group: 0 } : null);
    resetStaff();
  };

  const chooseFlow = (choice: FlowChoice) => {
    setFlowChoice(choice);
    resetStaff();
  };

  const clearFlow = () => {
    setFlowDays(null);
    setFlowChoice(null);
    resetStaff();
  };

  const switchRole = () => {
    setRole(null);
    setCustomerStep(1);
    setStaffStep(1);
  };

  if (!role) {
    return (
      <div className="app">
        <Topbar hub={HUB} />
        <RoleSelect onChoose={setRole} />
      </div>
    );
  }

  // -------------------------------------------------------- customer route
  if (role === "customer") {
    return (
      <div className="app">
        <Topbar hub={HUB} role="customer" onSwitchRole={switchRole} />

        {customerStep === 1 ? (
          <CustomerAccount
            account={ACCOUNT}
            orders={orders}
            truck={TRUCK}
            submitted={false}
            onOrdersChange={handleOrdersChange}
            onSubmit={submitShipment}
          />
        ) : (
          <ShipmentSubmitted
            account={ACCOUNT}
            submission={submission}
            onEdit={() => setCustomerStep(1)}
          />
        )}
      </div>
    );
  }

  // ------------------------------------------------------- operations route
  return (
    <div className="app">
      <Topbar
        hub={flowRoute ? (staffStep >= 2 ? truck.destination : "FLOW routes") : HUB}
        truckId={staffStep >= 2 ? truck.id : undefined}
        role="staff"
        onSwitchRole={switchRole}
      />
      <StepIndicator
        steps={STAFF_STEPS}
        current={staffStep}
        reached={staffReached}
        onNavigate={goToStaff}
      />

      {staffStep === 1 && (
        <OrderStaging
          orders={flowRoute ? flowRoute.orders : orders}
          truck={flowRoute?.fleet.loads[0]?.truck ?? TRUCK}
          submission={submission}
          sourceLabel={
            flowRoute
              ? `FLOW · ${flowChoice?.date} · ${flowRoute.fleet.loads.length} truck${flowRoute.fleet.loads.length === 1 ? "" : "s"}`
              : undefined
          }
          onGenerate={generatePlan}
          importBar={
            <FlowImport
              days={flowDays}
              choice={flowChoice}
              onLoad={loadFlow}
              onChoose={chooseFlow}
              onClear={clearFlow}
            />
          }
        />
      )}

      {staffStep === 2 && plan && fleet && (
        <LoadPlan
          plan={plan}
          truck={truck}
          placed={placed}
          planId={planId}
          fleet={fleet}
          activeTruck={activeTruck}
          onSelectTruck={selectTruck}
          onBack={() => goToStaff(1)}
          onStartLoading={startLoading}
        />
      )}

      {staffStep === 3 && plan && (
        <ScanVerification
          truck={truck}
          planId={planId}
          placed={placed}
          events={events}
          onScan={recordScan}
          onBack={() => goToStaff(2)}
          onReviewFinalLoad={() => goToStaff(4)}
        />
      )}

      {staffStep === 4 && plan && (
        <FinalVerification
          plan={plan}
          truck={truck}
          planId={planId}
          placed={placed}
          events={events}
          onBack={() => goToStaff(3)}
        />
      )}
    </div>
  );
}
