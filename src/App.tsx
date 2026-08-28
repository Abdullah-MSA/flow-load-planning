import { useCallback, useMemo, useState } from "react";

import StepIndicator from "./components/StepIndicator";
import Topbar from "./components/Topbar";
import { ACCOUNT, HUB, ORDERS, TRUCK, planIdFor } from "./data/dataset";
import { STAFF_STEPS, type Role } from "./data/roles";
import { buildSubmission, submittableOrders, type Submission } from "./data/submission";
import type { CustomerOrder } from "./data/types";
import { arrangeLoad } from "./engine/arrangement";
import { bestPlan, type PlanCandidate } from "./engine/optimizer";
import type { ScanEvent } from "./engine/verification";
import CustomerAccount from "./screens/CustomerAccount";
import FinalVerification from "./screens/FinalVerification";
import LoadPlan from "./screens/LoadPlan";
import OrderStaging from "./screens/OrderStaging";
import RoleSelect from "./screens/RoleSelect";
import ScanVerification from "./screens/ScanVerification";
import ShipmentSubmitted from "./screens/ShipmentSubmitted";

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

  const [plan, setPlan] = useState<PlanCandidate | null>(null);
  const [events, setEvents] = useState<ScanEvent[]>([]);

  const truck = TRUCK;
  const planId = planIdFor(truck.id);
  const placed = useMemo(() => (plan ? arrangeLoad(plan, truck) : []), [plan, truck]);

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
    setPlan(null);
    setEvents([]);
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
    setPlan(bestPlan(orders, truck));
    setEvents([]);
    goToStaff(2);
  };

  const startLoading = () => {
    setEvents([]);
    goToStaff(3);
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
            truck={truck}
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
        hub={HUB}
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
          orders={orders}
          truck={truck}
          submission={submission}
          onGenerate={generatePlan}
        />
      )}

      {staffStep === 2 && plan && (
        <LoadPlan
          plan={plan}
          truck={truck}
          placed={placed}
          planId={planId}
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
          onScan={(event) => setEvents((current) => [...current, event])}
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
