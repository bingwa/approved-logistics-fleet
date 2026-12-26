"use client";
import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  ArrowUpRight,
  ChevronDown,
  Fuel,
  Pencil,
  Plus,
  RotateCw,
  ShieldCheck,
  UserRound,
  Wrench,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/layout/PageHeader";
import { vehicleKindName } from "./VehicleArt";
import { VehiclePicture } from "./VehiclePicture";
import { VehicleForm } from "./VehicleForm";
import { DriverAvatar } from "./DriverPhoto";
import { DOCUMENT_LABELS, type CoverageCell } from "@/lib/compliance";
import { fuelEconomy, serviceSchedule } from "@/lib/fleet-metrics";
import { ActivityForm } from "./ActivityForm";
import { FormDialog } from "./FormDialog";
import type { Coverage } from "./ComplianceCoverage";
import { Empty, Failure, Loading, Status, date, label, money, number, rate, savedMessage, addLabel, useData, type RecordRow } from "./shared";
import { toast } from "sonner";

type Part = { totalPrice?: number };
type Detail = RecordRow & {
  fuelRecords: RecordRow[];
  maintenanceRecords: (RecordRow & { spareParts?: Part[] })[];
};
type DriverRow = {
  photoUrl?: string | null; id: string; fullName: string; phone: string; licenseExpiry: string; status: string; assignedTruckId?: string | null };
type Kind = "fuel" | "maintenance" | "compliance";

const days = (n: number) => Math.abs(n) + (Math.abs(n) === 1 ? " day" : " days");
const cellText: Record<CoverageCell["state"], string> = {
  VALID: "Valid",
  EXPIRING: "Due soon",
  EXPIRED: "Expired",
  MISSING: "Missing",
  NO_EXPIRY: "Check",
};
const cellDetail = (c: CoverageCell) =>
  c.state === "MISSING"
    ? "Not on file"
    : c.state === "NO_EXPIRY"
      ? "Expiry not recorded"
      : c.state === "EXPIRED"
        ? days(c.daysToExpiry!) + " overdue"
        : c.state === "EXPIRING"
          ? "Due in " + days(c.daysToExpiry!)
          : "Until " + date(c.expiryDate);

// One vehicle, everything that belongs to its number plate.
export function VehicleProfile({ id }: { id: string }) {
  const { data: session } = useSession();
  const canAdd = !!session && session.user.role !== "VIEWER";
  const truck = useData<{ truck: Detail }>("/api/trucks/" + encodeURIComponent(id));
  const coverage = useData<Coverage>("/api/compliance/coverage");
  const drivers = useData<{ drivers: DriverRow[] }>("/api/drivers");
  const [form, setForm] = useState<{ kind: Kind; type?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const canManage = ["ADMIN", "MANAGER"].includes(session?.user.role || "");
  const [editing, setEditing] = useState(false);
  const v = truck.data?.truck;
  const header = (
    <PageHeader
      back={{ href: "/vehicles", label: "Back to all vehicles" }}
      subtitle={v ? `${v.registration} · ${[v.make, v.model].join(" ")}` : "Vehicle profile"}
      actions={
        <>
          {canManage && v && (
            <button className="secondary-action" onClick={() => setEditing(true)} aria-label={"Edit " + v.registration}>
              <Pencil size={15} aria-hidden="true" />
              <span className="action-label">Edit</span>
            </button>
          )}
          {canAdd && v && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button className="primary-action" aria-label="New record for this vehicle">
                  <Plus size={16} />
                  <span className="action-label">New record</span>
                  <ChevronDown size={15} className="action-chevron" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="action-menu" align="end">
                {(
                  [
                    ["fuel", "Fuel fill-up", "Litres, cost and odometer", Fuel],
                    ["maintenance", "Service or repair", "Work done, parts and labour", Wrench],
                    ["compliance", "Compliance document", "Licence, inspection or insurance", ShieldCheck],
                  ] as const
                ).map(([kind, name, hint, Icon]) => (
                  <DropdownMenuItem key={kind} onSelect={() => setForm({ kind })}>
                    <span className="menu-item-icon">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span>
                      <strong>{name}</strong>
                      <small>{hint}</small>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>
      }
    />
  );
  if (truck.loading)
    return (
      <>
        {header}
        <section className="panel">
          <Loading />
        </section>
      </>
    );
  if (truck.error || !v)
    return (
      <>
        {header}
        <Failure error={truck.error || "This vehicle could not be found."} retry={truck.reload} />
      </>
    );
  const cover = coverage.data?.vehicles.find((c) => c.truckId === v.id);
  const economy = fuelEconomy(
    [{ id: v.id, registration: String(v.registration) }],
    v.fuelRecords.map((f) => ({ ...f, truckId: v.id, date: String(f.date), liters: Number(f.liters) })),
  );
  const services = v.maintenanceRecords.map((s) => ({
    ...s,
    totalCost: Number(s.laborCost || 0) + (s.spareParts || []).reduce((n, p) => n + Number(p.totalPrice || 0), 0),
  }));
  const schedule = serviceSchedule(
    [{ id: v.id, registration: String(v.registration) }],
    services.map((s) => ({ ...s, truckId: v.id, serviceDate: String(s.serviceDate) })),
  ).vehicles[0];
  const crew = (drivers.data?.drivers || []).filter((d) => d.assignedTruckId === v.id);
  const mine = economy.vehicles[0];
  function saved() {
    if (form) toast.success(savedMessage(form.kind));
    setForm(null);
    truck.reload();
    coverage.reload();
  }
  return (
    <>
      {header}
      <section className="panel vehicle-identity" aria-label="Vehicle summary">
        <div className="identity-plate">
          <VehiclePicture type={v.vehicleType} photoUrl={v.photoUrl} size="lg" label={v.photoUrl ? `Photo of ${v.registration}` : vehicleKindName(v.vehicleType)} />
          <span className="plate plate-xl">{v.registration}</span>
          <div className="identity-status">
            <Status value={v.status || "ACTIVE"} />
            {cover && <Status value={cover.status} />}
          </div>
        </div>
        <dl className="identity-facts">
          <div>
            <dt>Type</dt>
            <dd>{vehicleKindName(v.vehicleType)}</dd>
          </div>
          <div>
            <dt>Make & model</dt>
            <dd>{[v.make, v.model].join(" ")}</dd>
          </div>
          <div>
            <dt>Year</dt>
            <dd>{v.year}</dd>
          </div>
          <div>
            <dt>Odometer</dt>
            <dd>{number(v.currentMileage)} km</dd>
          </div>
          <div>
            <dt>Chassis number</dt>
            <dd>{v.chassisNumber || "Not recorded"}</dd>
          </div>
          <div>
            <dt>Engine number</dt>
            <dd>{v.engineNumber || "Not recorded"}</dd>
          </div>
          <div>
            <dt>Fuel economy</dt>
            <dd>{mine.kmpl !== null ? number(mine.kmpl) + " km/L" : "Not measured yet"}</dd>
          </div>
          <div>
            <dt>Next service</dt>
            <dd>
              {schedule.daysToDue === null
                ? "Not scheduled"
                : schedule.daysToDue < 0
                  ? days(schedule.daysToDue) + " overdue"
                  : "In " + days(schedule.daysToDue)}
            </dd>
          </div>
        </dl>
      </section>
      <div className="profile-grid">
        <section className="panel" aria-labelledby="profile-compliance">
          <div className="panel-heading">
            <h2 id="profile-compliance">Compliance</h2>
            <Link className="text-action" href={"/compliance?vehicle=" + v.id}>
              Coverage <ArrowUpRight size={14} />
            </Link>
          </div>
          {coverage.loading ? (
            <Loading />
          ) : !cover ? (
            <Empty title="Coverage unavailable" text="Compliance coverage could not be loaded for this vehicle. Refresh the page to try again." />
          ) : (
            <ul className="profile-list">
              {cover.cells.map((c) => (
                <li key={c.documentType}>
                  <div>
                    <strong>{DOCUMENT_LABELS[c.documentType]}</strong>
                    <small>{cellDetail(c)}</small>
                  </div>
                  <div className="profile-list-end">
                    <Status value={c.state} text={cellText[c.state]} />
                    {canAdd && c.state !== "VALID" && (
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => setForm({ kind: "compliance", type: c.documentType })}
                        aria-label={(c.state === "MISSING" ? "Add " : "Renew ") + DOCUMENT_LABELS[c.documentType]}
                      >
                        {c.state === "MISSING" ? <Plus size={14} /> : <RotateCw size={14} />}
                        {c.state === "MISSING" ? "Add" : "Renew"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel" aria-labelledby="profile-fuel">
          <div className="panel-heading">
            <h2 id="profile-fuel">Fuel</h2>
            <span className="meta-tag">
              {mine.kshPerKm !== null ? rate(mine.kshPerKm) + " per km" : "Cost per km not measured"}
            </span>
          </div>
          {!v.fuelRecords.length ? (
            <Empty title="No fill-ups yet" text="Fuel economy is measured between two full-tank fill-ups. Record one to start." />
          ) : (
            <ul className="profile-list">
              {v.fuelRecords.map((f) => (
                <li key={f.id}>
                  <div>
                    <strong>{number(f.liters)} L</strong>
                    <small>
                      {date(f.date)} · {f.fullTank ? "Full tank" : "Partial fill"}
                    </small>
                  </div>
                  <span className="profile-figure">{money(f.totalCost)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel" aria-labelledby="profile-services">
          <div className="panel-heading">
            <h2 id="profile-services">Services</h2>
            <Status
              value={schedule.state}
              text={{ OVERDUE: "Overdue", DUE_SOON: "Due soon", SCHEDULED: "Scheduled", NO_SCHEDULE: "No schedule" }[schedule.state]}
            />
          </div>
          {!services.length ? (
            <Empty title="No services recorded" text="Log a service to start this vehicle's maintenance history." />
          ) : (
            <ul className="profile-list">
              {services.map((s) => (
                <li key={s.id}>
                  <div>
                    <strong>{label(s.serviceType)} · {label(s.maintenanceCategory)}</strong>
                    <small>
                      {date(s.serviceDate)} · {s.vendorName}
                    </small>
                  </div>
                  <span className="profile-figure">{money(s.totalCost)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel" aria-labelledby="profile-driver">
          <div className="panel-heading">
            <h2 id="profile-driver">Driver</h2>
            <Link className="text-action" href="/drivers">
              All drivers <ArrowUpRight size={14} />
            </Link>
          </div>
          {drivers.loading ? (
            <Loading />
          ) : !crew.length ? (
            <Empty title="No driver assigned" text="Assign a driver from their profile on the Drivers page." />
          ) : (
            <ul className="profile-list">
              {crew.map((d) => (
                <li key={d.id}>
                  <Link href={"/drivers/" + d.id} className="profile-driver">
                    <DriverAvatar name={d.fullName} photoUrl={d.photoUrl} small />
                    <span>
                      <strong>{d.fullName}</strong>
                      <small>
                        {d.phone} · licence until {date(d.licenseExpiry)}
                      </small>
                    </span>
                  </Link>
                  <Status value={d.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <FormDialog
        open={!!form}
        onClose={() => setForm(null)}
        busy={saving}
        noun={form?.kind === "fuel" ? "fill-up" : form?.kind === "maintenance" ? "service record" : "document"}
        description={<>For {v.registration}. Capture the details once.</>}
        title={
          <>
              {form?.kind !== "compliance"
                ? addLabel(form?.kind || "")
                : form?.type
                    ? "Record " + (DOCUMENT_LABELS[form.type as keyof typeof DOCUMENT_LABELS] || "document")
                    : addLabel("compliance")}
          </>
        }
      >
        {(markDirty) =>
          form && (
            <ActivityForm
              kind={form.kind}
              onSuccess={saved}
              onBusyChange={setSaving}
              onDirtyChange={markDirty}
              initialVehicle={v.id}
              initialDocumentType={form.type}
            />
          )
        }
      </FormDialog>
      <FormDialog
        open={editing}
        onClose={() => setEditing(false)}
        busy={saving}
        noun="change"
        title={"Edit " + v.registration}
        description="Correct the details, add a photo, or take the vehicle off the road."
      >
        {(markDirty) => (
          <VehicleForm
            vehicle={v}
            onBusyChange={setSaving}
            onDirtyChange={markDirty}
            onSuccess={() => {
              setEditing(false);
              truck.reload();
              coverage.reload();
              toast.success("Vehicle updated");
            }}
          />
        )}
      </FormDialog>
    </>
  );
}
