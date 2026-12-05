"use client";
import { Check } from "lucide-react";

// One stepper for every wizard: a track that fills as the form advances,
// finished steps become buttons back, and the current step is announced.
export function Stepper({
  steps,
  current,
  onStep,
}: {
  steps: string[];
  current: number;
  onStep?: (index: number) => void;
}) {
  const progress = steps.length > 1 ? current / (steps.length - 1) : 1;
  return (
    <div
      className="stepper"
      style={{ "--steps": steps.length, "--progress": progress } as React.CSSProperties}
    >
      <p className="stepper-caption" aria-live="polite">
        Step {current + 1} of {steps.length}
        <span aria-hidden="true"> · </span>
        <strong>{steps[current]}</strong>
      </p>
      <ol className="stepper-track">
        {steps.map((title, i) => {
          const state = i < current ? "complete" : i === current ? "current" : "upcoming";
          const marker = (
            <>
              <span className="stepper-marker" aria-hidden="true">
                {state === "complete" ? <Check size={15} strokeWidth={3} /> : i + 1}
              </span>
              <span className="stepper-title">{title}</span>
            </>
          );
          return (
            <li
              key={title}
              data-state={state}
              aria-current={state === "current" ? "step" : undefined}
            >
              {state === "complete" && onStep ? (
                <button
                  type="button"
                  className="stepper-step"
                  onClick={() => onStep(i)}
                  aria-label={`Back to step ${i + 1}: ${title}`}
                >
                  {marker}
                </button>
              ) : (
                <div className="stepper-step">
                  {marker}
                  <span className="sr-only">
                    {state === "current" ? " (current step)" : " (not started)"}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
