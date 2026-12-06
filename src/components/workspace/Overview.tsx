"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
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
  type RecordRow,
} from "./shared";
import { ActivityForm } from "./ActivityForm";
import { PageHeader } from "@/components/layout/PageHeader";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Coverage } from "./ComplianceCoverage";
import { DOCUMENT_LABELS } from "@/lib/compliance";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
export function Overview() {
  const { data: session } = useSession();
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
  const header = (
    <PageHeader
      subtitle={firstName ? "Welcome back, " + firstName : "Welcome back"}
      actions={
        session?.user.role !== "VIEWER" && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button className="primary-action" aria-label="New record">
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
      <div className="content-grid">
        <section className="panel">
          <Loading />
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
  const included = (r: RecordRow) =>
    new Date(String(r.date || r.serviceDate || r.issueDate)).getTime() >=
    cutoff;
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
  return (
    <>
      {header}
      <div className="kpi-grid">
        {[
          {
            title: "Active vehicles",
            value: String(active),
            note: `${data.trucks.length} vehicles in your fleet`,
            Icon: Truck,
            href: "/vehicles",
          },
          {
            title: "Operating spend",
            value: money(total),
            note:
              period === "all"
                ? "Across all recorded dates"
                : `In the last ${period} days`,
            Icon: Activity,
            href: "/reports",
          },
          {
            title: "Fuel dispensed",
            value:
              number(fuelRows.reduce((n, r) => n + Number(r.liters || 0), 0)) +
              " L",
            note: `${fuelRows.length} recorded fill-ups`,
            Icon: Fuel,
            href: "/fuel",
          },
          {
            title: "Not covered",
            value: String(coverageSummary.notCovered),
            note: `${coverageSummary.dueSoon} due soon · ${coverageSummary.total} vehicles`,
            Icon: ShieldCheck,
            href: "/compliance",
            tone: coverageSummary.notCovered
              ? "bad"
              : coverageSummary.dueSoon
                ? "warn"
                : "ok",
          },
        ].map(({ title, value, note, Icon, href, tone }) => (
          <Link
            href={href}
            className="kpi-card"
            key={title}
            data-tone={tone ?? "neutral"}
          >
            <span className="kpi-icon" aria-hidden="true">
              <Icon size={19} />
            </span>
            <strong>{value}</strong>
            <span className="kpi-label">{title}</span>
            <small>{note}</small>
          </Link>
        ))}
      </div>
      <div className="content-grid overview-grid">
        <div className="content-main">
          <section className="panel operating-panel">
            <div className="panel-heading">
              <div>
                <h2>Operating costs</h2>
                <p className="muted small">
                  {period === "all"
                    ? "All recorded dates"
                    : `Last ${period} days`}{" "}
                  · Fuel, servicing and certificates
                </p>
              </div>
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
                <span className="muted small">Total recorded spend</span>
                <div className="spend-total">{money(total)}</div>
              </div>
              <div className="cost-ledger">
                {[
                  [Fuel, "Fuel", fuel],
                  [Wrench, "Maintenance", maintenance],
                  [ShieldCheck, "Compliance", compliance],
                ].map(([Icon, title, value]) => {
                  const I = Icon as typeof Fuel;
                  return (
                    <Link
                      href={"/" + String(title).toLowerCase()}
                      key={String(title)}
                    >
                      <I size={16} />
                      <span>{String(title)}</span>
                      <strong>{money(value)}</strong>
                      <ArrowUpRight size={13} />
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>Fleet directory</h2>
              <Link href="/vehicles" className="text-action">
                All vehicles
                <ArrowRight size={14} />
              </Link>
            </div>
            {data.trucks.length ? (
              <div className="data-table-wrap">
                <table className="data-table">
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
                            <span className="plate">{t.registration}</span>
                          </strong>
                          <small>
                            {t.make} {t.model}
                          </small>
                        </td>
                        <td>{number(t.currentMileage)} km</td>
                        <td>
                          <Status value={t.status || "ACTIVE"} />
                        </td>
                        <td>
                          <Link
                            className="icon-action"
                            aria-label={"View " + t.registration}
                            href={"/vehicles?record=" + t.id}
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
                text="Your fleet directory will appear here."
              />
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>Recent activity</h2>
              <Link href="/reports" className="text-action">
                View reports
                <ArrowUpRight size={14} />
              </Link>
            </div>
            {events.length ? (
              events.slice(0, 5).map((e) => (
                <Link
                  className="activity-item"
                  href={"/" + e.kind + "?record=" + encodeURIComponent(e.id)}
                  key={e.kind + e.id}
                >
                  <span className="detail-icon">
                    {e.kind === "fuel" ? (
                      <Fuel size={17} />
                    ) : e.kind === "maintenance" ? (
                      <Wrench size={17} />
                    ) : (
                      <ShieldCheck size={17} />
                    )}
                  </span>
                  <div>
                    <strong>{e.title}</strong>
                    <small>
                      {e.truck?.registration} · {date(e.at)}
                    </small>
                  </div>
                  <span>{money(e.cost)}</span>
                  <ArrowUpRight size={14} />
                </Link>
              ))
            ) : (
              <Empty
                title="Your activity will appear here"
                text="Record a fill-up, service or certificate to begin building your fleet history."
              />
            )}
          </section>
        </div>
        <aside className="content-rail">
          <section className="panel">
            <div className="panel-heading">
              <h2>Needs attention</h2>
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
                  <ArrowUpRight size={16} />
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
              style={{ width: "100%", marginTop: 20 }}
              href="/compliance"
            >
              Review compliance
              <ArrowRight size={14} />
            </Link>
          </section>
          <section className="panel" style={{ marginTop: 20 }}>
            <div className="panel-heading">
              <h2>Quick actions</h2>
              <Plus size={18} />
            </div>
            {session?.user.role !== "VIEWER" ? (
              <div className="detail-list">
                {(
                  [
                    ["fuel", "Record a fill-up", Fuel],
                    ["maintenance", "Log a service", Wrench],
                    ["compliance", "Add a certificate", ShieldCheck],
                  ] as const
                ).map(([key, title, Icon]) => (
                  <button
                    className="detail-item"
                    style={{ width: "100%", textAlign: "left" }}
                    key={key}
                    onClick={() => setKind(key)}
                  >
                    <span className="detail-icon">
                      <Icon size={18} />
                    </span>
                    <div>
                      <strong>{title}</strong>
                    </div>
                    <Plus size={14} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted small">
                Your account has view-only access. A fleet manager can update
                records.
              </p>
            )}
          </section>
        </aside>
      </div>
      <Dialog
        open={!!kind}
        onOpenChange={(v) => {
          if (!v && !busy) setKind(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {kind === "fuel"
                ? "Record a fill-up"
                : kind === "maintenance"
                  ? "Log a service"
                  : "Add a certificate"}
            </DialogTitle>
            <DialogDescription>
              Enter the details, review and save to your fleet history.
            </DialogDescription>
          </DialogHeader>
          {kind && (
            <ActivityForm
              kind={kind}
              onBusyChange={setBusy}
              onSuccess={() => {
                setKind(null);
                setVersion((v) => v + 1);
                toast.success("Record saved");
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
