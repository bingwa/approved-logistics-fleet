"use client";
import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { verdictNames, type Finding, type Level, type VehicleHealth as Health } from "@/lib/vehicle-health";
import { Status, money, number, rate } from "./shared";

const areaNames: Record<Finding["area"], string> = {
  PAPERS: "Documents",
  SERVICE: "Servicing",
  FUEL: "Fuel",
  REPAIRS: "Repairs",
  COST: "Running cost",
};
const levelNames: Record<Level, string> = { ACT: "Act", WATCH: "Watch", GOOD: "Good", UNKNOWN: "Not known" };
const recordNames = { fuel: "Record fill-up", maintenance: "Log service", compliance: "Add document" };

// Name, value and a note under it.
export function HealthFigures({ figures }: { figures: [string, string, string][] }) {
  return (
    <dl className="health-figures">
      {figures.map(([name, value, note]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
          <dd className="health-note">{note}</dd>
        </div>
      ))}
    </dl>
  );
}

// Each finding with its reason, what to do, and where to do it.
export function HealthList({
  findings,
}: {
  findings: { areaName: string; level: Level; title: string; detail: string; step?: string; action: ReactNode }[];
}) {
  return (
    <ul className="health-list">
      {findings.map((f) => (
        <li key={f.areaName + f.title} data-level={f.level}>
          <div className="health-tag">
            <Status value={f.level} text={levelNames[f.level]} />
            <small>{f.areaName}</small>
          </div>
          <div className="health-copy">
            <strong>{f.title}</strong>
            <p>{f.detail}</p>
            {f.step && <p className="health-step">{f.step}</p>}
          </div>
          {f.action}
        </li>
      ))}
    </ul>
  );
}

// What is working, what is not, and what to do about it, for one vehicle.
export function VehicleHealth({
  health,
  canAdd,
  onRecord,
}: {
  health: Health;
  canAdd: boolean;
  onRecord: (record: NonNullable<Finding["record"]>) => void;
}) {
  const { verdict, findings, economy, cost, repairs } = health;
  const act = findings.filter((f) => f.level === "ACT").length;
  const watch = findings.filter((f) => f.level === "WATCH").length;
  const summary =
    verdict === "GOOD"
      ? "Nothing needs attention."
      : verdict === "UNKNOWN"
        ? "Nothing wrong so far, but some records are still needed."
        : [act && `${act} to act on now`, watch && `${watch} to watch`].filter(Boolean).join(", ") + ".";
  const tiles: [string, string, string][] = [
    [
      "Fuel economy",
      economy.now !== null ? number(economy.now) + " km/L" : "—",
      economy.usual !== null ? `Usually ${number(economy.usual)} km/L` : economy.now !== null ? "No normal to compare yet" : "Not measured yet",
    ],
    [
      "Cost per km · last 3 months",
      cost ? rate(cost.perKm) : "—",
      cost ? `Fuel ${rate(cost.fuel)} · services and repairs ${rate(cost.repairs)}` : "Needs 500 km of fill-ups",
    ],
    [
      "Repairs · last 6 months",
      money(repairs.spend),
      repairs.count ? `${repairs.count} ${repairs.count === 1 ? "repair" : "repairs"}, planned services not counted` : "None recorded",
    ],
  ];
  return (
    <section className="panel health" aria-labelledby="health-title">
      <div className="panel-heading">
        <div>
          <h2 id="health-title">How it is doing</h2>
          <p className="muted small">{summary}</p>
        </div>
        <Status value={verdict} text={verdictNames[verdict]} />
      </div>
      <HealthFigures figures={tiles} />
      <HealthList
        findings={findings.map((f) => ({
          ...f,
          areaName: areaNames[f.area],
          action: canAdd && f.record && (
            <button type="button" className="secondary-action" onClick={() => onRecord(f.record!)}>
              <Plus size={14} aria-hidden="true" />
              {recordNames[f.record.kind]}
            </button>
          ),
        }))}
      />
    </section>
  );
}
