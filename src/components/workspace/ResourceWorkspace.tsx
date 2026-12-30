"use client";
import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useSession } from "next-auth/react";
import {
  Plus,
  Download,
  Search,
  Truck,
  ArrowUpRight,
  FileText,
  Check,
  Fuel,
  Wrench,
  ShieldCheck,
  Pencil,
  RotateCw,
  History,
} from "lucide-react";
import { ActivityForm } from "./ActivityForm";

import { VehicleForm } from "./VehicleForm";
import { vehicleKindName } from "./VehicleArt";
import { VehiclePicture } from "./VehiclePicture";
import { workAreaNames } from "@/lib/work-areas";
import { verdictNames, type Verdict } from "@/lib/vehicle-health";
import { FormDialog } from "./FormDialog";
import { VoidRecord } from "./VoidRecord";
import { PageHeader } from "@/components/layout/PageHeader";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PHONE_QUERY, useMediaQuery } from "@/components/ui/use-media-query";
import { ComplianceCoverage, type Coverage } from "./ComplianceCoverage";
import { FleetOverview, FuelOverview, ServiceOverview } from "./ModuleOverview";
import Link from "next/link";
import { DOCUMENT_LABELS, type RequiredDocument } from "@/lib/compliance";
import {
  useData,
  Loading,
  Failure,
  Empty,
  Status,
  money,
  number,
  date,
  label,
  exportCsv,
  fuelPlace,
  type RecordRow, toneOf, savedMessage, addLabel } from "./shared";
import { toast } from "sonner";
export type Kind = "vehicles" | "fuel" | "maintenance" | "compliance";
// What an empty module is for, and the first thing to do in it.
const firstUse: Record<string, [string, string]> = {
  vehicles: ["No vehicles yet", "Add a vehicle with its current odometer reading to start recording fuel, services and documents."],
  fuel: ["No fill-ups recorded yet", "Record each fill-up with its odometer reading. Fuel economy appears after two full-tank fill-ups."],
  maintenance: ["No services logged yet", "Log each service with its labour and parts to see what every vehicle costs to keep on the road."],
  compliance: ["No documents on file yet", "Add each vehicle's documents with their expiry dates so m-fleet can warn you before they lapse."],
};
const config = {
  vehicles: {
    endpoint: "trucks",
    key: "trucks",
    name: "Vehicles",
    singular: "vehicle",
    desc: "Your fleet register, road status and papers",
    icon: Truck,
  },
  fuel: {
    endpoint: "fuel",
    key: "fuelRecords",
    name: "Fuel records",
    singular: "fill-up",
    desc: "Fill-ups, fuel economy and cost per vehicle",
    icon: Fuel,
  },
  maintenance: {
    endpoint: "maintenance",
    key: "maintenanceRecords",
    name: "Maintenance",
    singular: "service record",
    desc: "Services, schedules and repair costs",
    icon: Wrench,
  },
  compliance: {
    endpoint: "compliance",
    key: "data",
    name: "Compliance",
    singular: "document",
    desc: "Required documents and renewals for every vehicle",
    icon: ShieldCheck,
  },
};
// Whole days between today and a date, for overdue and due-in wording.
const daysBetween = (v: unknown) => {
  const n = Math.abs(
    Math.round(
      (new Date(String(v)).setHours(0, 0, 0, 0) -
        new Date().setHours(0, 0, 0, 0)) /
        86400000,
    ),
  );
  return n + (n === 1 ? " day" : " days");
};
export function ResourceWorkspace({ kind }: { kind: Kind }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const detailsRef = useRef<HTMLElement>(null);
  const c = config[kind],
    { data, error, loading, reload } = useData<Record<string, RecordRow[]>>(
      "/api/" + c.endpoint,
    );
  // Coverage is the compliance truth for vehicles and documents alike.
  const coverage = useData<Coverage>(
    kind === "compliance" || kind === "vehicles"
      ? "/api/compliance/coverage"
      : null,
  );
  // Fuel and maintenance compare every vehicle, so they need the fleet list too.
  const fleet = useData<{ trucks: RecordRow[] }>(
    kind === "fuel" || kind === "maintenance" ? "/api/trucks" : null,
  );
  const coverageOf = new Map(
    (coverage.data?.vehicles || []).map((v) => [v.truckId, v]),
  );
  const health = useData<{ vehicles: { truckId: string; verdict: Verdict; reason: string }[] }>(
    kind === "vehicles" ? "/api/trucks/health" : null,
  );
  const healthOf = new Map((health.data?.vehicles || []).map((v) => [v.truckId, v]));
  const verdictOf = (r: RecordRow) => healthOf.get(r.id)?.verdict;
  const verdicts = (Object.keys(verdictNames) as Verdict[]).filter((v) => health.data?.vehicles.some((h) => h.verdict === v));
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [prefill, setPrefill] = useState<{ vehicle?: string; type?: string }>(
    {},
  );
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [selected, setSelected] = useState<string | null>(params.get("record")),
    [open, setOpen] = useState(params.get("new") === "1"),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    const id = params.get("record");
    if (params.get("new") === "1") setOpen(true);
    if (id) {
      setSelected(id);
      setQuery("");
      setFilter("all");
    }
  }, [params]);
  useEffect(() => {
    if (params.get("record") && !loading)
      detailsRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
  }, [params, loading]);
  const { data: session } = useSession();
  const canAdd =
    kind === "vehicles"
      ? ["ADMIN", "MANAGER"].includes(session?.user.role || "")
      : !!session && session.user.role !== "VIEWER";
  const canManage = ["ADMIN", "MANAGER"].includes(session?.user.role || "");
  const [editingVehicle, setEditingVehicle] = useState<RecordRow | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const records = data?.[c.key] || [];
  const state = (r: RecordRow) =>
    kind === "fuel"
      ? r.fullTank
        ? "FULL"
        : "PARTIAL"
      : kind === "maintenance"
        ? r.maintenanceCategory || r.serviceType || "SERVICE"
        : kind === "compliance" && r.current === false
          ? "REPLACED"
          : r.status || "ACTIVE";
  const options = [...new Set(records.map(state))];
  const filtered = records.filter(
    (r) =>
      (filter === "all" || (filter in verdictNames ? verdictOf(r) === filter : state(r) === filter)) &&
      [
        r.registration,
        r.truck?.registration,
        r.make,
        r.model,
        r.chassisNumber,
        r.engineNumber,
        r.stationName,
        r.driverName,
        r.attendantName,
        r.route,
        r.description,
        r.vendorName,
        r.documentType,
        r.certificateNumber,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const chosen = selected
    ? filtered.find((r) => r.id === selected)
    : filtered[0];
  const total = records.reduce(
    (n, r) => n + Number(r.totalCost ?? r.cost ?? 0),
    0,
  );
  const titles =
    kind === "vehicles"
      ? ["Vehicle", "How it is doing", "Status", "Compliance"]
      : kind === "fuel"
        ? ["Vehicle / station", "Date", "Volume", "Total"]
        : kind === "maintenance"
          ? ["Vehicle / service", "Date", "Category", "Total"]
          : ["Vehicle / document", "Expires", "Status", "Cost"];
  function row(r: RecordRow) {
    return kind === "vehicles"
      ? [
          r.registration,
          verdictOf(r) ? verdictNames[verdictOf(r)!] : health.loading ? "Checking…" : "Not known",
          label(r.status),
          label(coverageOf.get(r.id)?.status || "Not recorded"),
        ]
      : kind === "fuel"
        ? [
            r.truck?.registration,
            date(r.date),
            number(r.liters) + " L",
            money(r.totalCost),
          ]
        : kind === "maintenance"
          ? [
              r.truck?.registration,
              date(r.serviceDate),
              label(r.maintenanceCategory),
              money(r.totalCost),
            ]
          : [
              r.truck?.registration,
              date(r.expiryDate),
              label(state(r)),
              money(r.cost),
            ];
  }
  // Closing a form forgets its prefill and drops ?new=1, so a reload shows the page, not the form.
  function closeForm() {
    setOpen(false);
    setPrefill({});
    if (params.get("new")) {
      const next = new URLSearchParams(params.toString());
      next.delete("new");
      router.replace(pathname + (next.size ? "?" + next : ""), { scroll: false });
    }
  }
  function success() {
    closeForm();
    reload();
    coverage.reload();
    health.reload();
    if (kind === "vehicles")
      // A vehicle is only useful once its documents are on file: point straight at that.
      toast.success("Vehicle added", {
        description: "Next, put its documents on file to see whether it can legally work.",
        action: { label: "Add documents", onClick: () => router.push("/compliance") },
        duration: 10000,
      });
    else toast.success(savedMessage(kind));
  }
  const fields: [string, unknown][] = !chosen
    ? []
    : kind === "vehicles"
      ? [
          ["Type", vehicleKindName(chosen.vehicleType)],
          ["Make & model", [chosen.make, chosen.model].join(" ")],
          ["Year", chosen.year],
          ["Odometer", number(chosen.currentMileage) + " km"],
          ["Chassis number", chosen.chassisNumber],
          ["Engine number", chosen.engineNumber],
        ]
      : kind === "fuel"
        ? [
            ["Filled on", date(chosen.date)],
            ["Volume", number(chosen.liters) + " L"],
            ["Price / litre", money(chosen.costPerLiter)],
            ["Odometer", number(chosen.odometerReading) + " km"],
            ["Driver", chosen.driverName],
            ["Filled at", fuelPlace(chosen)],
            ...(chosen.attendantName ? [["Issued by", chosen.attendantName] as [string, unknown]] : []),
            ["Route", chosen.route],
            ["Entered by", chosen.enteredByName],
            ["Fill type", chosen.fullTank ? "Full tank" : "Partial fill"],
            [
              "Efficiency",
              chosen.efficiencyKmpl
                ? number(chosen.efficiencyKmpl) + " km/L"
                : "Awaiting full-to-full data",
            ],
          ]
        : kind === "maintenance"
          ? [
              ["Service date", date(chosen.serviceDate)],
              ["Service", label(chosen.serviceType)],
              ["Worked on", workAreaNames(chosen.workAreas) || null],
              ["Odometer", chosen.mileageAtService ? number(chosen.mileageAtService) + " km" : null],
              ["Vendor", chosen.vendorName],
              ["Labour", money(chosen.laborCost)],
              ["Parts", money(chosen.partsCost)],
            ]
          : [
              ["Document", label(chosen.documentType)],
              ["Certificate", chosen.certificateNumber],
              ["Issued", date(chosen.issueDate)],
              ["Expires", date(chosen.expiryDate)],
              ["Authority", chosen.issuingAuthority],
            ];
  // On a phone the details open over the list in a bottom sheet; wider screens keep the rail.
  const detailsPanel = (
          <section className="panel">
            {chosen && !loading && !error ? (
              <>
                <div className="panel-heading">
                  <span className="detail-icon">
                    <c.icon size={18} />
                  </span>
                  <Status value={state(chosen)} />
                </div>
                {kind === "vehicles" && <VehiclePicture type={chosen.vehicleType} photoUrl={chosen.photoUrl} size="md" />}
                <h2 className="detail-title">
                  <span className="plate plate-lg">
                    {chosen.registration || chosen.truck?.registration}
                  </span>
                </h2>
                <dl className="details-grid">
                  {fields.map(([title, value]) => (
                    <div key={title}>
                      <dt>{title}</dt>
                      <dd>{String(value ?? "Not recorded")}</dd>
                    </div>
                  ))}
                </dl>
                {(chosen.notes || chosen.description) && (
                  <>
                    <hr className="section-rule" />
                    <p className="muted small">Notes</p>
                    <p
                      className="small"
                      style={{
                        marginTop: 8,
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {chosen.notes || chosen.description}
                    </p>
                  </>
                )}
                <hr className="section-rule" />
                {kind === "vehicles" && (
                  <Link
                    className="secondary-action rail-action"
                    href={"/vehicles/" + chosen.id}
                  >
                    Open vehicle profile <ArrowUpRight size={14} />
                  </Link>
                )}
                {kind === "vehicles" && canManage && (
                  <button
                    type="button"
                    className="secondary-action rail-action"
                    onClick={() => setEditingVehicle(chosen)}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Edit vehicle
                  </button>
                )}
                {(chosen.documentUrl || chosen.receiptUrl) && (
                  <a
                    className="secondary-action"
                    style={{ marginBottom: 18 }}
                    href={chosen.documentUrl || chosen.receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Download size={14} />
                    Open attachment
                  </a>
                )}
                {kind === "compliance" && chosen.current === false ? (
                  <div className="detail-item">
                    <span className="detail-icon">
                      <History size={16} />
                    </span>
                    <div>
                      <strong>Replaced by a newer document</strong>
                      <small>Kept as history. It no longer affects coverage.</small>
                    </div>
                  </div>
                ) : kind === "compliance" &&
                  (chosen.status === "EXPIRED" || chosen.status === "EXPIRING") ? (
                  <div className="renew-item" data-tone={toneOf(chosen.status)}>
                    <strong>
                      {chosen.status === "EXPIRED"
                        ? "Expired · " + daysBetween(chosen.expiryDate) + " overdue"
                        : "Expires in " + daysBetween(chosen.expiryDate)}
                    </strong>
                    <small>
                      {chosen.truck?.registration} is not covered for{" "}
                      {DOCUMENT_LABELS[chosen.documentType as RequiredDocument] ||
                        label(chosen.documentType)}{" "}
                      {chosen.status === "EXPIRED"
                        ? "until it is renewed."
                        : "after this date."}
                    </small>
                    {canAdd && (
                      <button
                        className="primary-action"
                        onClick={() => {
                          setPrefill({
                            vehicle: chosen.truck?.id,
                            type: chosen.documentType,
                          });
                          setOpen(true);
                        }}
                      >
                        <RotateCw size={15} />
                        Record renewal
                      </button>
                    )}
                  </div>
                ) : chosen.review && !chosen.review.outcome ? (
                  <div className="renew-item" data-tone="warn">
                    <strong>Saved with a warning</strong>
                    {chosen.review.checks.map((c) => (
                      <small key={c.code}>{c.message}</small>
                    ))}
                    <Link className="secondary-action" href="/review">
                      Open review list <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                ) : (
                <div className="detail-item">
                  <span className="detail-icon">
                    <Check size={16} />
                  </span>
                  <div>
                    <strong>Saved to fleet history</strong>
                    <small>
                      {kind === "vehicles"
                        ? "Ready for fuel and service records"
                        : "Included in your reports and exports"}
                    </small>
                  </div>
                </div>
                )}
                {kind !== "vehicles" && canManage && (
                  <div className="rail-manage">
                    <VoidRecord
                      kind={kind}
                      id={chosen.id}
                      label={
                        kind === "fuel"
                          ? "this fill-up"
                          : kind === "maintenance"
                            ? "this service record"
                            : "this document"
                      }
                      onVoided={() => {
                        setSelected(null);
                        reload();
                        coverage.reload();
                        fleet.reload();
                      }}
                    />
                  </div>
                )}
              </>
            ) : (
              <Empty
                title={selected ? "Record unavailable" : "Details at a glance"}
                text={
                  selected
                    ? "This record is missing or hidden by your filters. Choose another record or clear the filters."
                    : "Choose a record to see its full details here."
                }
              />
            )}
          </section>
  );
  return (
    <>
      <PageHeader
        subtitle={c.desc}
        actions={
          <>
          <button
            className="secondary-action"
            aria-label={"Export " + c.name.toLowerCase()}
            disabled={loading || !filtered.length || !!error}
            onClick={() => {
              if (kind === "vehicles")
                exportCsv(kind, [...titles, "Main reason", "Type", "Odometer · km"], filtered.map((r) => [...row(r), healthOf.get(r.id)?.reason, vehicleKindName(r.vehicleType), r.currentMileage]));
              else exportCsv(kind, titles, filtered.map(row));
              toast.success(c.name + " downloaded as a CSV file");
            }}
          >
            <Download size={15} />
            <span className="action-label">Export</span>
          </button>
          {canAdd && (
            <button
              className="primary-action"
              onClick={() => setOpen(true)}
              aria-label={addLabel(kind)}
            >
              <Plus size={16} />
              <span className="action-label">{addLabel(kind)}</span>
            </button>
          )}
          </>
        }
      />
      {kind !== "compliance" && (
        <div className="module-stack">
          {loading || (kind !== "vehicles" && fleet.loading) ? (
            <section className="panel">
              <Loading />
            </section>
          ) : kind === "fuel" ? (
            <FuelOverview vehicles={fleet.data?.trucks || []} fills={records} />
          ) : kind === "maintenance" ? (
            <ServiceOverview
              vehicles={fleet.data?.trucks || []}
              services={records}
              canAdd={canAdd}
              onLog={(vehicle) => {
                setPrefill({ vehicle });
                setOpen(true);
              }}
            />
          ) : (
            <FleetOverview
              vehicles={records}
              coverage={coverage.data}
              toAct={health.data?.vehicles.filter((v) => v.verdict === "ACT").length}
            />
          )}
        </div>
      )}
      {kind === "compliance" && (
        <div className="module-stack">
          <section className="panel">
            <div className="metric-hero">
              <div>
                <p className="muted small">Vehicles that can legally work today</p>
                <div className="amount">
                  {coverage.loading || coverage.error || !coverage.data?.summary
                    ? "—"
                    : coverage.data.summary.total - coverage.data.summary.notCovered + " of " + coverage.data.summary.total}
                </div>
                <p className="caption">
                  Every required document on file and in date ·{" "}
                  {money(total)} recorded on documents
                </p>
              </div>
              <div className="hero-icon">
                <c.icon size={27} />
              </div>
            </div>
            <div className="metric-row">
              {(
                [
                  ["NOT_COVERED", "Not covered", coverage.data?.summary?.notCovered],
                  ["DUE_SOON", "Due soon", coverage.data?.summary?.dueSoon],
                  ["COVERED", "Covered", coverage.data?.summary?.covered],
                ] as const
              ).map(([s, name, count]) => (
                <div
                  className="metric-tile"
                  key={s}
                  data-tone={count ? toneOf(s) : "neutral"}
                >
                  <strong>{count ?? "—"}</strong>
                  <small>{name}</small>
                </div>
              ))}
            </div>
          </section>
          <ComplianceCoverage
            coverage={coverage.data}
            loading={coverage.loading}
            error={coverage.error}
            reload={coverage.reload}
            canAdd={canAdd}
            focusVehicle={params.get("vehicle")}
            onOpenDocument={(id) => {
              setSelected(id);
              setQuery("");
              setFilter("all");
              detailsRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }}
            onRecord={(vehicle, type) => {
              setPrefill({ vehicle, type });
              setOpen(true);
            }}
          />
        </div>
      )}
      <div className="content-grid">
        <div className="content-main">
          <section className="panel">
            <div className="panel-heading">
              <h2>
                {
                  {
                    vehicles: "Fleet register",
                    fuel: "Fill-up history",
                    maintenance: "Service history",
                    compliance: "Document history",
                  }[kind]
                }
              </h2>
              <span className="meta-tag">{records.length} on file</span>
            </div>
            <div className="record-filters">
              <label className="search-box">
                <Search size={16} />
                <span className="sr-only">Search {c.name}</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search vehicle or details…"
                />
              </label>
              <select
                className="filter-select"
                aria-label="Filter records"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">
                  All {kind === "vehicles" ? "vehicles" : "records"}
                </option>
                {verdicts.map((v) => (
                  <option key={v} value={v}>
                    {verdictNames[v]}
                  </option>
                ))}
                {options.map((o) => (
                  <option key={o} value={o}>
                    {label(o)}
                  </option>
                ))}
              </select>
            </div>
            {loading ? (
              <Loading />
            ) : error ? (
              <Failure error={error} retry={reload} />
            ) : !filtered.length ? (
              <Empty
                title={records.length ? "No matching records" : firstUse[kind][0]}
                text={
                  records.length
                    ? "Nothing matches this search and filter. Change them or clear both."
                    : firstUse[kind][1]
                }
              >
                {records.length > 0 && (
                  <button
                    className="secondary-action"
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                    }}
                  >
                    Clear filters
                  </button>
                )}
                {!records.length &&
                  (canAdd ? (
                    <button className="primary-action" onClick={() => setOpen(true)}>
                      <Plus size={16} aria-hidden="true" />
                      {addLabel(kind)}
                    </button>
                  ) : (
                    <p className="muted small">Your account is view-only. A fleet manager adds these records.</p>
                  ))}
              </Empty>
            ) : (
              <div className="data-table-wrap">
                <table className="data-table stack-on-phone">
                  <thead>
                    <tr>
                      {titles.map((t) => (
                        <th key={t} scope="col">
                          {t}
                        </th>
                      ))}
                      <th>
                        <span className="sr-only">Details</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => (
                      <tr
                        key={r.id}
                        className={chosen?.id === r.id ? "selected" : ""}
                        onClick={() => setSelected(r.id)}
                      >
                        {row(r).map((v, i) => (
                          <td key={i} data-label={i ? titles[i] : undefined}>
                            {i === 0 ? (
                              <>
                                <strong>
                                  {kind === "vehicles" && <VehiclePicture type={r.vehicleType} photoUrl={r.photoUrl} />}
                                  <span className="plate">{String(v ?? "—")}</span>
                                </strong>
                                <small>
                                  {kind === "vehicles"
                                    ? [r.make, r.model, r.year].join(" ")
                                    : kind === "fuel"
                                      ? [r.driverName, r.source === "OWN_TANK" ? "Own tank" : r.stationName].filter(Boolean).join(" · ")
                                      : kind === "maintenance"
                                        ? workAreaNames(r.workAreas) || r.description
                                        : label(r.documentType)}
                                </small>
                              </>
                            ) : kind === "vehicles" && i === 1 && verdictOf(r) ? (
                              <div className="health-cell">
                                <Status value={verdictOf(r)!} text={String(v)} />
                                <small>{healthOf.get(r.id)!.reason}</small>
                              </div>
                            ) : (kind === "vehicles" && i === 2) ||
                              (kind === "compliance" && i === 2) ? (
                              <Status value={state(r)} />
                            ) : kind === "vehicles" && i === 3 ? (
                              <Status
                                value={coverageOf.get(r.id)?.status || "NONE"}
                                text={
                                  coverage.loading
                                    ? "Checking…"
                                    : label(coverageOf.get(r.id)?.status || "Not recorded")
                                }
                              />
                            ) : (
                              v
                            )}
                          </td>
                        ))}
                        <td>
                          {kind === "vehicles" ? (
                            <Link
                              className="icon-action row-action"
                                href={"/vehicles/" + r.id}
                              aria-label={"Open vehicle profile for " + r.registration}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <ArrowUpRight size={14} />
                            </Link>
                          ) : (
                          <button
                            className="icon-action row-action"
                            aria-label={
                              "View details for " +
                              (r.registration || r.truck?.registration) +
                              " " +
                              date(r.date || r.serviceDate || r.expiryDate)
                            }
                            aria-pressed={chosen?.id === r.id}
                            onClick={() => setSelected(r.id)}
                          >
                            <ArrowUpRight size={14} />
                          </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="table-footer">
              <span>
                {filtered.length} of {records.length} records
              </span>
              <span>Select a row to view details</span>
            </div>
          </section>
        </div>
        <aside
          className="content-rail"
          ref={detailsRef}
          tabIndex={-1}
          aria-label="Selected record details"
          aria-live="polite"
        >
          <div className="rail-label">
            Record details <small>{chosen ? "Selected" : "No selection"}</small>
          </div>
          {!isPhone && detailsPanel}
          <p className="rail-note">
            <FileText size={13} style={{ display: "inline", marginRight: 5 }} />
            {kind === "fuel"
              ? "Fuel efficiency is calculated only between full tanks, including partial fills along the way."
              : kind === "compliance"
                ? "Expiry status is calculated daily using Nairobi time. Documents expiring within 30 days need attention."
                : "Keep records complete so everyone has the same picture of your fleet."}
          </p>
        </aside>
      </div>
      <Sheet
        open={isPhone && !!selected && !!chosen}
        onOpenChange={(value) => {
          if (!value) setSelected(null);
        }}
      >
        <SheetContent side="bottom" className="record-sheet" aria-describedby={undefined}>
          <SheetTitle className="sr-only">
            {c.singular[0].toUpperCase() + c.singular.slice(1)} details
          </SheetTitle>
          <span className="sheet-handle" aria-hidden="true" />
          {detailsPanel}
        </SheetContent>
      </Sheet>
      <FormDialog
        open={!!editingVehicle}
        onClose={() => setEditingVehicle(null)}
        busy={editBusy}
        noun="change"
        title={"Edit " + (editingVehicle?.registration || "vehicle")}
        description="Correct the details, change the type, or take the vehicle off the road."
      >
        {(markDirty) =>
          editingVehicle && (
            <VehicleForm
              vehicle={editingVehicle}
              onBusyChange={setEditBusy}
              onDirtyChange={markDirty}
              onSuccess={() => {
                setEditingVehicle(null);
                reload();
                coverage.reload();
                health.reload();
                toast.success("Vehicle updated");
              }}
            />
          )
        }
      </FormDialog>
      <FormDialog
        open={open}
        onClose={closeForm}
        busy={saving}
        noun={c.singular}
        title={
          prefill.type && kind === "compliance"
            ? "Record " + (DOCUMENT_LABELS[prefill.type as RequiredDocument] || "document")
            : addLabel(kind)
        }
        description={
          kind === "vehicles"
            ? "Start with the vehicle and its current odometer."
            : "Capture the details once. Keep a reliable fleet history."
        }
      >
        {(markDirty) =>
          kind === "vehicles" ? (
            <VehicleForm onSuccess={success} onBusyChange={setSaving} onDirtyChange={markDirty} />
          ) : (
            <ActivityForm
              kind={kind}
              onSuccess={success}
              onBusyChange={setSaving}
              onDirtyChange={markDirty}
              initialVehicle={prefill.vehicle ?? chosen?.truck?.id}
              initialDocumentType={prefill.type}
            />
          )
        }
      </FormDialog>
    </>
  );
}
