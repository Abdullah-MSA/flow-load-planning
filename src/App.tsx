import { useMemo, useState } from "react";

import StepIndicator from "./components/StepIndicator";
import Topbar from "./components/Topbar";
import { HUB, ORDERS, TRUCKS } from "./data/dataset";
import { arrangeLoad } from "./engine/arrangement";
import {
  alternativePlan,
  bestPlan,
  recommendTruck,
  type PlanCandidate,
} from "./engine/optimizer";
import AiLoadPlan from "./screens/AiLoadPlan";
import DigitalTwin from "./screens/DigitalTwin";
import FinalVerification from "./screens/FinalVerification";
import LoadingExecution from "./screens/LoadingExecution";
import OrdersAndTrucks from "./screens/OrdersAndTrucks";

export default function App() {
  const recommended = useMemo(() => recommendTruck(ORDERS, TRUCKS), []);
  const [truckId, setTruckId] = useState(recommended?.id ?? TRUCKS[0].id);
  const [step, setStep] = useState(1);
  const [reached, setReached] = useState(1);
  const [plan, setPlan] = useState<PlanCandidate | null>(null);
  const [showingAlternative, setShowingAlternative] = useState(false);
  const [loadedOrders, setLoadedOrders] = useState(0);

  const truck = TRUCKS.find((item) => item.id === truckId)!;
  const alternative = useMemo(() => alternativePlan(ORDERS, truck), [truck]);
  const placed = useMemo(() => (plan ? arrangeLoad(plan, truck) : []), [plan, truck]);

  const goTo = (next: number) => {
    setStep(next);
    setReached((current) => Math.max(current, next));
  };

  const generatePlan = () => {
    setPlan(bestPlan(ORDERS, truck));
    setShowingAlternative(false);
    setLoadedOrders(0);
    goTo(2);
  };

  const showAlternative = () => {
    if (!alternative) return;
    setPlan(alternative);
    setShowingAlternative(true);
    setLoadedOrders(0);
  };

  const restoreBest = () => {
    setPlan(bestPlan(ORDERS, truck));
    setShowingAlternative(false);
    setLoadedOrders(0);
  };

  return (
    <div className="app">
      <Topbar hub={HUB} truckId={step > 1 ? truck.id : undefined} />
      <StepIndicator current={step} reached={reached} onNavigate={goTo} />

      {step === 1 && (
        <OrdersAndTrucks
          orders={ORDERS}
          trucks={TRUCKS}
          selectedTruckId={truckId}
          recommendedTruckId={recommended?.id}
          onSelectTruck={setTruckId}
          onGenerate={generatePlan}
        />
      )}

      {step === 2 && plan && (
        <AiLoadPlan
          plan={plan}
          truck={truck}
          placed={placed}
          showingAlternative={showingAlternative}
          alternativeAvailable={Boolean(alternative)}
          onRegenerate={showAlternative}
          onRestoreBest={restoreBest}
          onReviewTwin={() => goTo(3)}
        />
      )}

      {step === 3 && plan && (
        <DigitalTwin
          plan={plan}
          truck={truck}
          placed={placed}
          onStartLoading={() => goTo(4)}
          onBack={() => goTo(2)}
        />
      )}

      {step === 4 && plan && (
        <LoadingExecution
          plan={plan}
          truck={truck}
          placed={placed}
          loadedOrders={loadedOrders}
          onLoadedOrdersChange={setLoadedOrders}
          onReviewFinalLoad={() => goTo(5)}
          onBack={() => goTo(3)}
        />
      )}

      {step === 5 && plan && (
        <FinalVerification
          plan={plan}
          truck={truck}
          placed={placed}
          onBack={() => goTo(4)}
        />
      )}
    </div>
  );
}
