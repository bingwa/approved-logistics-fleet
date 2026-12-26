"use client";
import { Plus } from "lucide-react";
import { verdictNames, type Finding, type VehicleHealth as Health } from "@/lib/vehicle-health";
import { Status, money, number, rate } from "./shared";

const areaNames: Record<Finding["area"], string> = {
  PAPERS: "Documents",
  SERVICE: "Servicing",
  FUEL: "Fuel",
  REPAIRS: "Repairs",
  COST: "Running cost",
};
const levelNames: Record<Finding["level"], string> = { ACT: "Act", WATCH: "Watch", GOOD: "Good", UNKNOWN: "Not known" };
const recordNames = { fuel: "Record fill-up", maintenance: "Log service", compliance: "Add document" };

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
      <dl className="health-figures">
        {tiles.map(([name, value, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
            <dd className="health-note">{note}</dd>
          </div>
        ))}
      </dl>
      <ul className="health-list">
        {findings.map((f) => (
          <li key={f.area + f.title} data-level={f.level}>
            <div className="health-tag">
              <Status value={f.level} text={levelNames[f.level]} />
              <small>{areaNames[f.area]}</small>
            </div>
            <div className="health-copy">
              <strong>{f.title}</strong>
              <p>{f.detail}</p>
              {f.step && <p className="health-step">{f.step}</p>}
            </div>
            {canAdd && f.record && (
              <button type="button" className="secondary-action" onClick={() => onRecord(f.record!)}>
                <Plus size={14} aria-hidden="true" />
                {recordNames[f.record.kind]}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
