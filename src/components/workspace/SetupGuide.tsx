"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, X } from "lucide-react";
import { useData } from "./shared";
import type { Coverage } from "./ComplianceCoverage";

type Step = {
  title: string;
  why: string;
  done: boolean;
  progress?: string;
  action: string;
  href?: string;
  onClick?: () => void;
};

const storageKey = (userId: string) => "mfleet-setup-hidden:v1:" + userId;

// Gets a new fleet to its first real answer: which vehicles can legally work today.
// Every step is read from the fleet's own records, so it stays true however the work was done,
// and the guide disappears once the fleet is set up.
export function SetupGuide({
  userId,
  vehicles,
  fills,
  coverage,
  onRecordFill,
}: {
  userId: string;
  vehicles: number;
  fills: number;
  coverage: Coverage;
  onRecordFill: () => void;
}) {
  const drivers = useData<{ drivers: unknown[] }>("/api/drivers");
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(storageKey(userId)) === "1");
    } catch {
      setHidden(false);
    }
  }, [userId]);

  const cells = coverage.vehicles.flatMap((v) => v.cells);
  const onFile = cells.filter((c) => c.state !== "MISSING").length;
  const steps: Step[] = [
    {
      title: "Add your vehicles",
      why: "Each vehicle's type sets the documents it must carry.",
      done: vehicles > 0,
      progress: vehicles ? vehicles + (vehicles === 1 ? " vehicle" : " vehicles") + " added" : undefined,
      action: "Add vehicle",
      href: "/vehicles?new=1",
    },
    {
      title: "Put their documents on file",
      why: "With every document and expiry recorded, m-fleet can tell you which vehicles can legally work today.",
      done: cells.length > 0 && onFile === cells.length,
      progress: cells.length ? onFile + " of " + cells.length + " required documents on file" : undefined,
      action: "Open compliance",
      href: "/compliance",
    },
    {
      title: "Record a fill-up",
      why: "Fuel economy is measured between full-tank fill-ups, so start with today's.",
      done: fills > 0,
      action: "Record fill-up",
      onClick: onRecordFill,
    },
    {
      title: "Add your drivers",
      why: "Licence expiry is tracked, and each driver is linked to the vehicle they drive.",
      done: (drivers.data?.drivers.length ?? 0) > 0,
      action: "Add driver",
      href: "/drivers?new=1",
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const current = steps.findIndex((s) => !s.done);
  if (hidden || drivers.loading || current === -1) return null;

  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(storageKey(userId), "1");
    } catch {
      // Without storage the guide simply returns next visit.
    }
  };
  return (
    <section className="panel setup-guide" aria-labelledby="setup-title">
      <div className="setup-head">
        <div>
          <h2 id="setup-title">Set up your fleet</h2>
          <p>
            {doneCount} of {steps.length} done. Have each vehicle's papers to hand.
          </p>
        </div>
        <button type="button" className="icon-action" aria-label="Hide setup guide" onClick={hide}>
          <X size={16} />
        </button>
      </div>
      <div
        className="setup-meter"
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
      >
        <span style={{ width: (doneCount / steps.length) * 100 + "%" }} />
      </div>
      <ol className="setup-steps">
        {steps.map((step, i) => (
          <li key={step.title} data-state={step.done ? "done" : i === current ? "current" : "next"}>
            <span className="setup-mark" aria-hidden="true">
              {step.done ? <Check size={14} /> : i + 1}
            </span>
            <div className="setup-copy">
              <strong>
                {step.title}
                {step.done && <span className="sr-only"> (done)</span>}
              </strong>
              {i === current && <p>{step.why}</p>}
              {step.progress && <small>{step.progress}</small>}
            </div>
            {!step.done &&
              (step.href ? (
                <Link
                  href={step.href}
                  className={i === current ? "primary-action" : "text-action"}
                >
                  {step.action}
                  {i === current && <ArrowRight size={15} aria-hidden="true" />}
                </Link>
              ) : (
                <button
                  type="button"
                  className={i === current ? "primary-action" : "text-action"}
                  onClick={step.onClick}
                >
                  {step.action}
                  {i === current && <ArrowRight size={15} aria-hidden="true" />}
                </button>
              ))}
          </li>
        ))}
      </ol>
    </section>
  );
}
