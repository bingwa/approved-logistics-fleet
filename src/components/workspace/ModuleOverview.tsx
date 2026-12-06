"use client";
import Link from "next/link";
import { ArrowUpRight, Gauge, Truck, Wrench } from "lucide-react";
import { fuelEconomy, serviceSchedule } from "@/lib/fleet-metrics";
import type { Coverage } from "./ComplianceCoverage";
import { Empty, Status, date, money, number, rate, toneOf, type RecordRow } from "./shared";

const days = (n: number) => Math.abs(n) + (Math.abs(n) === 1 ? " day" : " days");

// Fuel leads with how far a shilling of fuel goes, per vehicle, not with a spend total.
export function FuelOverview({ vehicles, fills }: { vehicles: RecordRow[]; fills: RecordRow[] }) {
  const { vehicles: rows, fleet } = fuelEconomy(
    vehicles.map((v) => ({ id: v.id, registration: String(v.registration), make: v.make, model: v.model })),
    fills.map((f) => ({ ...f, truckId: String(f.truckId), date: String(f.date), liters: Number(f.liters) })),
  );
  const best = Math.max(0, ...rows.map((r) => r.kmpl ?? 0));
  return (
    <>
      <section className="panel">
        <div className="metric-hero">
          <div>
            <p className="muted small">Fleet fuel economy</p>
            <div className="amount">
              {fleet.kmpl !== null ? number(fleet.kmpl) + " km/L" : "—"}
            </div>
            <p className="caption">
              {fleet.kmpl !== null
                ? `Measured across ${fleet.windows} full-to-full ${fleet.windows === 1 ? "fill" : "fills"}`
                : "Appears once a vehicle has two full-tank fills"}
            </p>
          </div>
          <div className="hero-icon">
            <Gauge size={27} />
          </div>
        </div>
        <div className="metric-row">
          {(
            [
              ["Cost per km", fleet.kshPerKm !== null ? rate(fleet.kshPerKm) : "—"],
              ["Spend · last 30 days", money(fleet.recentSpend)],
              ["Litres · last 30 days", number(fleet.recentLitres) + " L"],
            ] as const
          ).map(([name, value]) => (
            <div className="metric-tile" data-tone="neutral" key={name}>
              <strong>{value}</strong>
              <small>{name}</small>
            </div>
          ))}
        </div>
      </section>
      <section className="panel" aria-labelledby="economy-title">
        <div className="panel-heading">
          <h2 id="economy-title">Economy by vehicle</h2>
          <span className="meta-tag">km per litre</span>
        </div>
        {!rows.length ? (
          <Empty title="No vehicles yet" text="Add a vehicle, then record its fill-ups to compare fuel economy." />
        ) : (
          <ul className="economy-list">
            {rows.map((r) => (
              <li key={r.truckId}>
                <Link href={"/vehicles/" + r.truckId} className="economy-vehicle">
                  <span className="plate">{r.registration}</span>
                  <small>{r.model}</small>
                </Link>
                <div className="economy-bar" aria-hidden={r.kmpl === null || undefined}>
                  {r.kmpl !== null ? (
                    <span
                      className="economy-fill"
                      style={{ width: Math.max(6, (r.kmpl / best) * 100) + "%" }}
                    />
                  ) : null}
                </div>
                <strong className="economy-value">
                  {r.kmpl !== null ? number(r.kmpl) + " km/L" : "Not measured"}
                </strong>
                <small className="economy-meta">
                  {r.kshPerKm !== null ? rate(r.kshPerKm) + "/km · " : ""}
                  {r.fills
                    ? `${r.fills} ${r.fills === 1 ? "fill" : "fills"} · last ${date(r.lastFill)}`
                    : "No fill-ups yet"}
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

const serviceLabels: Record<string, string> = {
  OVERDUE: "Overdue",
  DUE_SOON: "Due soon",
  SCHEDULED: "Scheduled",
  NO_SCHEDULE: "No schedule",
};

// Maintenance leads with what is overdue and what is next, per vehicle.
export function ServiceOverview({
  vehicles,
  services,
  canAdd,
  onLog,
}: {
  vehicles: RecordRow[];
  services: RecordRow[];
  canAdd: boolean;
  onLog: (vehicleId: string) => void;
}) {
  const { vehicles: rows, summary } = serviceSchedule(
    vehicles.map((v) => ({ id: v.id, registration: String(v.registration), make: v.make, model: v.model })),
    services.map((s) => ({ ...s, truckId: String(s.truckId), serviceDate: String(s.serviceDate) })),
  );
  const next = rows.find((r) => r.state === "DUE_SOON" || r.state === "SCHEDULED");
  return (
    <>
      <section className="panel">
        <div className="metric-hero">
          <div>
            <p className="muted small">Vehicles overdue for service</p>
            <div className="amount">{summary.overdue}</div>
            <p className="caption">
              {next
                ? `Next: ${next.registration} in ${days(next.daysToDue!)}`
                : summary.unscheduled
                  ? `${summary.unscheduled} ${summary.unscheduled === 1 ? "vehicle has" : "vehicles have"} no service scheduled`
                  : "No upcoming services"}{" "}
              · Labour {money(summary.labour)} · Parts {money(summary.parts)}
            </p>
          </div>
          <div className="hero-icon">
            <Wrench size={27} />
          </div>
        </div>
        <div className="metric-row">
          {(
            [
              ["OVERDUE", "Overdue", summary.overdue],
              ["DUE_SOON", "Due in 30 days", summary.dueSoon],
              ["NO_SCHEDULE", "No schedule", summary.unscheduled],
            ] as const
          ).map(([state, name, count]) => (
            <div
              className="metric-tile"
              key={state}
              data-tone={count && state !== "NO_SCHEDULE" ? toneOf(state) : "neutral"}
            >
              <strong>{count}</strong>
              <small>{name}</small>
            </div>
          ))}
        </div>
      </section>
      <section className="panel" aria-labelledby="schedule-title">
        <div className="panel-heading">
          <h2 id="schedule-title">Service schedule</h2>
          <span className="meta-tag">{rows.length} vehicles</span>
        </div>
        {!rows.length ? (
          <Empty title="No vehicles yet" text="Add a vehicle to plan its services." />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table schedule-table stack-on-phone">
              <thead>
                <tr>
                  <th scope="col">Vehicle</th>
                  <th scope="col">Status</th>
                  <th scope="col">Next service</th>
                  <th scope="col">Last service</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.truckId}>
                    <td>
                      <Link href={"/vehicles/" + r.truckId} className="plate-link">
                        <span className="plate">{r.registration}</span>
                      </Link>
                      <small>{r.model}</small>
                    </td>
                    <td data-label="Status">
                      <Status value={r.state} text={serviceLabels[r.state]} />
                    </td>
                    <td data-label="Next service">
                      {r.nextDue ? date(r.nextDue) : "—"}
                      {r.daysToDue !== null && (
                        <small>
                          {r.daysToDue < 0 ? days(r.daysToDue) + " overdue" : "in " + days(r.daysToDue)}
                        </small>
                      )}
                    </td>
                    <td data-label="Last service">{r.lastService ? date(r.lastService) : "None recorded"}</td>
                    <td>
                      {canAdd && (r.state === "OVERDUE" || r.state === "DUE_SOON" || r.state === "NO_SCHEDULE") && (
                        <button
                          type="button"
                          className="text-action"
                          onClick={() => onLog(r.truckId)}
                          aria-label={"Log a service for " + r.registration}
                        >
                          <Wrench size={14} aria-hidden="true" />
                          Log service
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

// Vehicles lead with what is on the road, and what is legally exposed.
export function FleetOverview({
  vehicles,
  coverage,
}: {
  vehicles: RecordRow[];
  coverage: Coverage | null;
}) {
  const active = vehicles.filter((v) => !v.status || v.status === "ACTIVE").length;
  const inMaintenance = vehicles.filter((v) => v.status === "MAINTENANCE").length;
  const notCovered = coverage?.summary.notCovered;
  return (
    <section className="panel">
      <div className="metric-hero">
        <div>
          <p className="muted small">On the road</p>
          <div className="amount">
            {active} of {vehicles.length}
          </div>
          <p className="caption">
            {inMaintenance
              ? `${inMaintenance} in maintenance · `
              : ""}
            Active vehicles available for daily operations
          </p>
        </div>
        <div className="hero-icon">
          <Truck size={27} />
        </div>
      </div>
      <div className="metric-row">
        <div className="metric-tile" data-tone={active ? "ok" : "neutral"}>
          <strong>{active}</strong>
          <small>Active</small>
        </div>
        <div className="metric-tile" data-tone={inMaintenance ? "warn" : "neutral"}>
          <strong>{inMaintenance}</strong>
          <small>In maintenance</small>
        </div>
        <Link
          href="/compliance"
          className="metric-tile metric-link"
          data-tone={notCovered ? "bad" : "neutral"}
        >
          <strong>{notCovered ?? "—"}</strong>
          <small>
            Not covered <ArrowUpRight size={12} aria-hidden="true" />
          </small>
        </Link>
      </div>
    </section>
  );
}

