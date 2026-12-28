"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  Route,
  Truck,
  Fuel,
  Wrench,
  ShieldCheck,
  ArrowUpRight,
  Plus,
  ArrowRight,
  Activity,
  ChevronDown,
} from "lucide-react";
import {
  read,
  Loading,
  Failure,
  Empty,
  Status,
  money,
  number,
  date,
  label,
  savedMessage,
  addLabel,
  type RecordRow,
} from "./shared";
import { ActivityForm } from "./ActivityForm";
import { FormDialog } from "./FormDialog";
import { PageHeader } from "@/components/layout/PageHeader";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Coverage } from "./ComplianceCoverage";
import { DOCUMENT_LABELS } from "@/lib/compliance";
import { toast } from "sonner";
import { VehiclePicture } from "./VehiclePicture";
import { SetupBanner } from "@/components/setup/SetupBanner";
// The chart library loads with the dashboard only, and after the figures have painted.
const CostTrend = dynamic(() => import("./OverviewCharts").then((m) => m.CostTrend), { ssr: false });
const FuelByVehicle = dynamic(() => import("./OverviewCharts").then((m) => m.FuelByVehicle), { ssr: false });
export function Overview() {
  const { data: session } = useSession();
  const router = useRouter();
  const [data, setData] = useState<{
      trucks: RecordRow[];
      fuel: RecordRow[];
      maintenance: RecordRow[];
      documents: RecordRow[];
      coverage: Coverage;
    } | null>(null),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0),
    [loading, setLoading] = useState(true),
    [period, setPeriod] = useState("all"),
    [kind, setKind] = useState<"fuel" | "maintenance" | "compliance" | null>(
      null,
    ),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      read<{ trucks: RecordRow[] }>("/api/trucks"),
      read<{ fuelRecords: RecordRow[] }>("/api/fuel"),
      read<{ maintenanceRecords: RecordRow[] }>("/api/maintenance"),
      read<{ data: RecordRow[] }>("/api/compliance"),
      read<Coverage>("/api/compliance/coverage"),
    ])
      .then(([a, b, c, d, e]) => {
        if (active)
          setData({
            trucks: a.trucks,
            fuel: b.fuelRecords,
            maintenance: c.maintenanceRecords,
            documents: d.data,
            coverage: e,
          });
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);
  const firstName = session?.user?.name?.split(/\s+/)[0];
  const manager = ["ADMIN", "MANAGER"].includes(session?.user.role || "");
  const header = (
    <PageHeader
      subtitle={firstName ? "Welcome back, " + firstName : "Welcome back"}
      actions={
        session?.user.role !== "VIEWER" && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button className="primary-action" aria-label="New record" data-tour="new-record">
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
              ).map(([key, name, hint, Icon]) => (
                <DropdownMenuItem key={key} onSelect={() => setKind(key)}>
                  <span className="menu-item-icon">
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>{name}</strong>
                    <small>{hint}</small>
                  </span>
                </DropdownMenuItem>
              ))}
              {/* What each kind of vehicle earns, offered once there is one. */}
              {(
                [
                  ["/trips?new=1", "Trip", "Load, customer and price", Route, "TRUCK"],
                  ["/takings", "Daily takings", "What each matatu handed over", Banknote, "MATATU"],
                ] as const
              )
                .filter(([href, , , , type]) => data?.trucks.some((t) => t.vehicleType === type) && (href !== "/takings" || manager))
                .map(([href, name, hint, Icon]) => (
                  <DropdownMenuItem key={href} onSelect={() => router.push(href)}>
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
        )
      }
    />
  );
  if (loading)
    return (
      <>
      {header}
      <div className="kpi-grid" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div className="loading-skeleton" key={i} style={{ height: 116, margin: 0 }} />
        ))}
      </div>
      <div className="chart-grid">
        <section className="panel">
          <Loading />
        </section>
        <section className="panel">
          <Loading />
        </section>
      </div>
      </>
    );
  if (error || !data)
    return (
      <>
      {header}
      <Failure
        error={error || "Overview unavailable"}
        retry={() => setVersion((v) => v + 1)}
      />
      </>
    );
  const now = new Date(),
    cutoff = period === "all" ? 0 : now.getTime() - Number(period) * 86400000;
  const when = (r: RecordRow) => new Date(String(r.date || r.serviceDate || r.issueDate)).getTime();
  const included = (r: RecordRow) => when(r) >= cutoff;
  const fuelRows = data.fuel.filter(included),
    maintenanceRows = data.maintenance.filter(included),
    docRows = data.documents.filter(included);
  const fuel = fuelRows.reduce((n, r) => n + Number(r.totalCost || 0), 0),
    maintenance = maintenanceRows.reduce(
      (n, r) => n + Number(r.totalCost || 0),
      0,
    ),
    compliance = docRows.reduce((n, r) => n + Number(r.cost || 0), 0),
    total = fuel + maintenance + compliance;
  // Spend over time: weeks for the last 30 days, months otherwise (six of them for all time).
  const trend = (() => {
    const day = 86400000;
    const ranges: { label: string; from: number; to: number }[] = [];
    if (period === "30") {
      for (let i = 4; i >= 0; i--) {
        const to = now.getTime() - i * 7 * day;
        ranges.push({
          label: new Date(to - 6 * day).toLocaleDateString("en-KE", { day: "numeric", month: "short" }),
          from: to - 7 * day,
          to,
        });
      }
    } else {
      const months = period === "90" ? 3 : 6;
      for (let i = months - 1; i >= 0; i--) {
        const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        ranges.push({
          label: start.toLocaleDateString("en-KE", { month: "short" }),
          from: start.getTime(),
          to: end.getTime(),
        });
      }
    }
    const sum = (rows: RecordRow[], key: "totalCost" | "cost", r: { from: number; to: number }) =>
      rows
        .filter((x) => when(x) >= r.from && when(x) < r.to)
        .reduce((n, x) => n + Number(x[key] || 0), 0);
    return ranges.map((r) => ({
      label: r.label,
      fuel: sum(data.fuel, "totalCost", r),
      maintenance: sum(data.maintenance, "totalCost", r),
      compliance: sum(data.documents, "cost", r),
    }));
  })();
  const trendHasData = trend.some((t) => t.fuel + t.maintenance + t.compliance > 0);
  const fuelByVehicle = Object.values(
    fuelRows.reduce<Record<string, { label: string; spend: number }>>((acc, r) => {
      const plate = String(r.truck?.registration || "Unknown");
      acc[plate] = acc[plate] || { label: plate, spend: 0 };
      acc[plate].spend += Number(r.totalCost || 0);
      return acc;
    }, {}),
  )
    .sort((a, b) => b.spend - a.spend)
    .slice(0, 6);
  const litres = fuelRows.reduce((n, r) => n + Number(r.liters || 0), 0);
  const rank = { MISSING: 0, EXPIRED: 1, EXPIRING: 2, NO_EXPIRY: 3, VALID: 4 };
  const attention = data.coverage.vehicles
    .flatMap((v) =>
      v.cells
        .filter((c) => c.state !== "VALID")
        .map((c) => ({ ...c, truckId: v.truckId, registration: v.registration })),
    )
    .sort(
      (a, b) =>
        rank[a.state] - rank[b.state] ||
        (a.daysToExpiry ?? 0) - (b.daysToExpiry ?? 0),
    );
  const coverageSummary = data.coverage.summary;
  const dayCount = (n: number) => n + (n === 1 ? " day" : " days");
  const attentionText = (c: (typeof attention)[number]) =>
    c.state === "MISSING"
      ? "Not on file"
      : c.state === "NO_EXPIRY"
        ? "Expiry not recorded"
        : c.state === "EXPIRED"
          ? dayCount(Math.abs(c.daysToExpiry!)) + " overdue"
          : "Due in " + dayCount(c.daysToExpiry!);
  const active = data.trucks.filter(
    (t) => !t.status || t.status === "ACTIVE",
  ).length;
  const events = [
    ...data.fuel.map((r) => ({
      ...r,
      kind: "fuel",
      at: String(r.date),
      title: "Fuel fill-up",
      cost: r.totalCost,
    })),
    ...data.maintenance.map((r) => ({
      ...r,
      kind: "maintenance",
      at: String(r.serviceDate),
      title: label(r.serviceType),
      cost: r.totalCost,
    })),
    ...data.documents.map((r) => ({
      ...r,
      kind: "compliance",
      at: String(r.issueDate),
      title: label(r.documentType),
      cost: r.cost,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const periodText =
    period === "all" ? "Across all recorded dates" : `In the last ${period} days`;
  const kpis = [
    {
      title: "Active vehicles",
      value: String(active),
      note: (
        <>
          <b>{data.trucks.length}</b> {data.trucks.length === 1 ? "vehicle" : "vehicles"} in your fleet
        </>
      ),
      Icon: Truck,
      href: "/vehicles",
      variant: "primary",
    },
    {
      title: "Operating spend",
      value: money(total),
      note: periodText,
      Icon: Activity,
      href: "/reports",
      variant: "ocean",
    },
    {
      title: "Fuel dispensed",
      value: number(litres) + " L",
      note: (
        <>
          <b>{fuelRows.length}</b> recorded {fuelRows.length === 1 ? "fill-up" : "fill-ups"}
        </>
      ),
      Icon: Fuel,
      href: "/fuel",
      variant: "purple",
    },
    {
      title: "Not covered",
      value: String(coverageSummary.notCovered),
      note: (
        <>
          <b>{coverageSummary.dueSoon}</b> due soon · {coverageSummary.total}{" "}
          {coverageSummary.total === 1 ? "vehicle" : "vehicles"}
        </>
      ),
      Icon: ShieldCheck,
      href: "/compliance",
      // The compliance card carries the fleet's legal state in its colour, never alone.
      variant: coverageSummary.notCovered
        ? "sunset"
        : coverageSummary.dueSoon
          ? "warning"
          : "success",
    },
  ];
  return (
    <>
      {header}
      {session && ["ADMIN", "MANAGER"].includes(session.user.role || "") && (
        <SetupBanner userId={session.user.id} />
      )}
      <div className="kpi-grid">
        {kpis.map(({ title, value, note, Icon, href, variant }) => (
          <Link href={href} className="kpi-card" key={title} data-variant={variant} data-tour={href === "/compliance" ? "coverage" : undefined}>
            <span className="kpi-head">
              <span className="kpi-label">{title}</span>
              <span className="kpi-icon" aria-hidden="true">
                <Icon size={16} />
              </span>
            </span>
            <strong>{value}</strong>
            <small>{note}</small>
          </Link>
        ))}
      </div>
      <div className="chart-grid">
        <section className="panel" aria-labelledby="costs-title">
          <div className="panel-heading">
            <h2 id="costs-title" className="card-title">
              <Activity size={16} aria-hidden="true" />
              Operating costs
            </h2>
            <select
              aria-label="Cost reporting period"
              className="period-select"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="all">All time</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </div>
          <div className="operating-summary">
            <div>
              <span className="muted small">{periodText}</span>
              <div className="spend-total">{money(total)}</div>
            </div>
            <div className="cost-ledger">
              {(
                [
                  [Fuel, "Fuel", fuel, "/fuel", "var(--chart-1)"],
                  [Wrench, "Maintenance", maintenance, "/maintenance", "var(--chart-2)"],
                  [ShieldCheck, "Compliance", compliance, "/compliance", "var(--chart-3)"],
                ] as const
              ).map(([I, title, value, href, swatch]) => (
                <Link href={href} key={title} style={{ "--swatch": swatch } as React.CSSProperties}>
                  <I size={16} aria-hidden="true" style={{ color: swatch }} />
                  <span>{title}</span>
                  <strong>{money(value)}</strong>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </div>
          <div className="chart-box" style={{ marginTop: 16 }} role="img" aria-label={"Operating costs by " + (period === "30" ? "week" : "month") + ": " + trend.map((t) => t.label + " " + money(t.fuel + t.maintenance + t.compliance)).join(", ")}>
            {trendHasData ? (
              <CostTrend data={trend} />
            ) : (
              <p className="chart-empty">Costs appear here as fill-ups, services and documents are recorded.</p>
            )}
          </div>
        </section>
        <section className="panel" aria-labelledby="fuel-title">
          <div className="panel-heading">
            <h2 id="fuel-title" className="card-title" style={{ "--title-icon": "var(--chart-2)" } as React.CSSProperties}>
              <Fuel size={16} aria-hidden="true" />
              Fuel spend by vehicle
            </h2>
            <Link href="/fuel" className="text-action">
              Details <ArrowUpRight size={12} aria-hidden="true" />
            </Link>
          </div>
          <div className="chart-box chart-box-sm" role="img" aria-label={"Fuel spend by vehicle: " + fuelByVehicle.map((v) => v.label + " " + money(v.spend)).join(", ")}>
            {fuelByVehicle.length ? (
              <FuelByVehicle data={fuelByVehicle} />
            ) : (
              <p className="chart-empty">No fill-ups in this period yet.</p>
            )}
          </div>
          <div className="chart-stats">
            <div>
              <strong>{number(litres)} L</strong>
              <small>Litres</small>
            </div>
            <div>
              <strong>{fuelRows.length}</strong>
              <small>Fill-ups</small>
            </div>
            <div>
              <strong>{litres ? money(fuel / litres) : "—"}</strong>
              <small>Average per litre</small>
            </div>
          </div>
        </section>
      </div>
      <div className="content-grid overview-grid">
        <aside className="content-rail attention-rail" aria-label="Needs attention">
          <section className="panel">
            <div className="panel-heading">
              <h2 className="card-title" style={{ "--title-icon": "var(--bad-solid)" } as React.CSSProperties}>
                <ShieldCheck size={16} aria-hidden="true" />
                Needs attention
              </h2>
              <span className="meta-tag">{attention.length}</span>
            </div>
            {attention.length ? (
              attention.slice(0, 5).map((d) => (
                <Link
                  className="activity-item"
                  href={
                    d.documentId
                      ? "/compliance?record=" + encodeURIComponent(d.documentId)
                      : "/compliance?vehicle=" + encodeURIComponent(d.truckId)
                  }
                  key={d.truckId + d.documentType}
                >
                  <div>
                    <Status
                      value={d.state}
                      text={
                        d.state === "EXPIRING"
                          ? "Due soon"
                          : d.state === "NO_EXPIRY"
                            ? "Check"
                            : label(d.state)
                      }
                    />
                    <span className="attention-plate">
                      <span className="plate">{d.registration}</span>
                    </span>
                    <small>
                      {DOCUMENT_LABELS[d.documentType]} · {attentionText(d)}
                    </small>
                  </div>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              ))
            ) : (
              <Empty
                title="Every vehicle is covered"
                text="All required documents are on file and in date."
              />
            )}
            <Link
              className="secondary-action"
              style={{ width: "100%", marginTop: 16 }}
              href="/compliance"
            >
              Review compliance
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </section>
        </aside>
        <div className="content-main">
          <section className="panel">
            <div className="panel-heading">
              <h2 className="card-title" style={{ "--title-icon": "var(--chart-7)" } as React.CSSProperties}>
                <Truck size={16} aria-hidden="true" />
                Fleet directory
              </h2>
              <Link href="/vehicles" className="text-action">
                All vehicles <ArrowUpRight size={12} aria-hidden="true" />
              </Link>
            </div>
            {data.trucks.length ? (
              <div className="data-table-wrap">
                <table className="data-table stack-on-phone">
                  <thead>
                    <tr>
                      <th>Vehicle</th>
                      <th>Odometer</th>
                      <th>Status</th>
                      <th>
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.trucks.slice(0, 5).map((t) => (
                      <tr key={t.id}>
                        <td>
                          <strong>
                            <VehiclePicture type={t.vehicleType} photoUrl={t.photoUrl} />
                            <span className="plate">{t.registration}</span>
                          </strong>
                          <small>
                            {t.make} {t.model}
                          </small>
                        </td>
                        <td data-label="Odometer">{number(t.currentMileage)} km</td>
                        <td data-label="Status">
                          <Status value={t.status || "ACTIVE"} />
                        </td>
                        <td>
                          <Link
                            className="icon-action"
                            aria-label={"Open vehicle profile for " + t.registration}
                            href={"/vehicles/" + t.id}
                          >
                            <ArrowUpRight size={15} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="Add your first vehicle"
                text="Each vehicle appears here with its odometer, operating status and compliance."
              />
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>Recent activity</h2>
              <Link href="/reports" className="text-action">
                View reports <ArrowUpRight size={12} aria-hidden="true" />
              </Link>
            </div>
            {events.length ? (
              <div className="timeline">
                {events.slice(0, 6).map((e) => (
                  <Link
                    className="activity-item"
                    href={"/" + e.kind + "?record=" + encodeURIComponent(e.id)}
                    key={e.kind + e.id}
                  >
                    <span
                      className="detail-icon"
                      style={{ "--kind": e.kind === "fuel" ? "var(--chart-1)" : e.kind === "maintenance" ? "var(--chart-2)" : "var(--chart-3)" } as React.CSSProperties}
                    >
                      {e.kind === "fuel" ? (
                        <Fuel size={14} />
                      ) : e.kind === "maintenance" ? (
                        <Wrench size={14} />
                      ) : (
                        <ShieldCheck size={14} />
                      )}
                    </span>
                    <div>
                      <strong>{e.title}</strong>
                      <small>
                        {e.truck?.registration} · {date(e.at)}
                      </small>
                    </div>
                    <span>{money(e.cost)}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty
                title="Your activity will appear here"
                text="Record a fill-up, service or certificate to begin building your fleet history."
              />
            )}
          </section>
        </div>
      </div>
      <FormDialog
        open={!!kind}
        onClose={() => setKind(null)}
        busy={busy}
        noun={kind === "fuel" ? "fill-up" : kind === "maintenance" ? "service record" : "document"}
        title={
          kind ? addLabel(kind) : ""
        }
        description="Enter the details, review and save to your fleet history."
      >
        {(markDirty) =>
          kind && (
            <ActivityForm
              kind={kind}
              onBusyChange={setBusy}
              onDirtyChange={markDirty}
              onSuccess={() => {
                toast.success(savedMessage(kind));
                setKind(null);
                setVersion((v) => v + 1);
              }}
            />
          )
        }
      </FormDialog>
    </>
  );
}
