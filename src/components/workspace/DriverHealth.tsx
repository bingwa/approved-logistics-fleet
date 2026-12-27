"use client";
import Link from "next/link";
import { ArrowUpRight, Pencil } from "lucide-react";
import type { DriverHealth as Health } from "@/lib/driver-health";
import { HealthFigures, HealthList } from "./VehicleHealth";
import { VehicleArt } from "./VehicleArt";
import { Failure, Loading, money, number, useData } from "./shared";

const areaNames = { LICENCE: "Licence", FUEL: "Fuel use", ENTRIES: "Fill-up entries" };

// What the records say about one driver. Separate points and no overall score.
export function DriverHealth({ id, canManage, onEdit }: { id: string; canManage: boolean; onEdit: () => void }) {
  const { data, error, loading, reload } = useData<{ health: Health }>("/api/drivers/" + id);
  if (loading) return <Loading />;
  if (error || !data) return <Failure error={error || "This could not be worked out."} retry={reload} />;
  const { findings, fuel, recent, entries, vehicles } = data.health;
  const change = fuel && Math.round(fuel.change * 100);
  const figures: [string, string, string][] = [
    [
      "Fuel use · last 6 months",
      change === null ? "—" : change === 0 ? "As usual" : `${Math.abs(change)}% ${change > 0 ? "more" : "less"}`,
      fuel ? `Than the same vehicles usually use, over ${number(fuel.km)} km` : "Not enough to compare yet",
    ],
    [
      "Fill-ups · last 3 months",
      number(recent.fills),
      recent.fills ? `${number(recent.litres)} L · ${money(recent.spend)}` : "None recorded",
    ],
  ];
  if (canManage)
    figures.push(["Entries to check", number(entries.open), entries.wrong ? `${entries.wrong} found wrong in 6 months` : "None found wrong in 6 months"]);
  return (
    <>
      <section className="panel health" aria-labelledby="driver-health-title">
        <div className="panel-heading">
          <div>
            <h2 id="driver-health-title">What the records show</h2>
            <p className="muted small">Loads, routes and the vehicle all affect fuel use, so there is no overall score.</p>
          </div>
        </div>
        <HealthFigures figures={figures} />
        <HealthList
          findings={findings.map((f) => ({
            ...f,
            areaName: areaNames[f.area],
            action: !canManage ? null : f.open === "review" ? (
              <Link className="secondary-action" href="/review">
                Entries to check
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            ) : f.open === "profile" ? (
              <button type="button" className="secondary-action" onClick={onEdit}>
                <Pencil size={14} aria-hidden="true" />
                Update licence
              </button>
            ) : null,
          }))}
        />
      </section>
      {vehicles.length > 0 && (
        <section className="panel" aria-labelledby="driver-vehicles-title">
          <div className="panel-heading">
            <h2 id="driver-vehicles-title">Vehicles driven</h2>
          </div>
          <ul className="profile-list">
            {vehicles.map((v) => (
              <li key={v.truckId}>
                <span className="with-art">
                  <VehicleArt type={v.vehicleType} />
                  <span>
                    <Link className="plate" href={"/vehicles/" + v.truckId}>
                      {v.registration}
                    </Link>
                    <small>{v.assigned ? "Assigned now" : "Driven before"}</small>
                  </span>
                </span>
                <span className="driven-figure">
                  <strong>{v.kmpl !== null ? number(v.kmpl) + " km/L" : "Not measured"}</strong>
                  <small>
                    {v.kmpl === null
                      ? "No full tank of their own yet"
                      : v.usual !== null
                        ? `${number(v.usual)} with others`
                        : "Nobody to compare with"}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
