export const STEPS = [
  "Orders & Trucks",
  "AI Load Plan",
  "Digital Twin",
  "Loading Execution",
  "Final Verification",
] as const;

interface Props {
  current: number;
  /** Highest step reached so far — earlier steps stay clickable */
  reached: number;
  onNavigate: (step: number) => void;
}

export default function StepIndicator({ current, reached, onNavigate }: Props) {
  return (
    <nav className="steps" aria-label="Workflow steps">
      {STEPS.map((label, index) => {
        const step = index + 1;
        const state =
          step === current ? "current" : step < current ? "done" : "todo";
        const clickable = step <= reached && step !== current;

        return (
          <div className="row" key={label}>
            {index > 0 && <span className="step__arrow">›</span>}
            <div
              className={`step step--${state}${clickable ? " step--clickable" : ""}`}
              onClick={clickable ? () => onNavigate(step) : undefined}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
            >
              <span className="step__badge">{state === "done" ? "✓" : step}</span>
              {label}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
