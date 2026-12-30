"use client";
import { workAreaNames } from "@/lib/work-areas";
import { PageHeader } from "@/components/layout/PageHeader";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Fuel,
  Loader2,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Failure,
  Loading,
  read,
  exportCsv,
  date,
  money,
  number,
  rate,
  fuelPlace,
  type RecordRow,
} from "@/components/workspace/shared";
import type { Coverage } from "@/components/workspace/ComplianceCoverage";
import { toast } from "sonner";
type Id = "fuel" | "maintenance" | "compliance";
const reports: Array<{ id: Id; name: string; icon: typeof Fuel }> = [
  { id: "fuel", name: "Fuel expenditure", icon: Fuel },
  { id: "maintenance", name: "Service & maintenance", icon: Wrench },
  { id: "compliance", name: "Compliance register", icon: ShieldCheck },
];
// The day a record belongs to, in Nairobi time, as YYYY-MM-DD.
const dayOf = (v: unknown) =>
  v ? new Date(String(v)).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }) : "";
const today = () => dayOf(new Date());
const shift = (days: number) => dayOf(new Date(Date.now() - days * 86400000));
const presets: Array<[string, () => [string, string]]> = [
  ["30 days", () => [shift(29), today()]],
  ["This month", () => [today().slice(0, 8) + "01", today()]],
  ["This year", () => [today().slice(0, 5) + "01-01", today()]],
  ["All time", () => ["", ""]],
];
type Data = Record<Id, RecordRow[]> & { coverage: Coverage };
export default function Page() {
  const [data, setData] = useState<Data | null>(null),
    [loadError, setLoadError] = useState(""),
    [version, setVersion] = useState(0),
    [busy, setBusy] = useState(""),
    [from, setFrom] = useState(shift(29)),
    [to, setTo] = useState(today());
  useEffect(() => {
    let active = true;
    setLoadError("");
    Promise.all([
      read<{ fuelRecords: RecordRow[] }>("/api/fuel"),
      read<{ maintenanceRecords: RecordRow[] }>("/api/maintenance"),
      read<{ data: RecordRow[] }>("/api/compliance"),
      read<Coverage>("/api/compliance/coverage"),
    ])
      .then(([f, m, c, cov]) => {
        if (active)
          setData({ fuel: f.fuelRecords, maintenance: m.maintenanceRecords, compliance: c.data, coverage: cov });
      })
      .catch((e) => active && setLoadError(e.message));
    return () => {
      active = false;
    };
  }, [version]);
  const invalid = !!(from && to && from > to);
  // Fuel and services by activity date; documents by issue date, the day the cost was incurred.
  const rows = useMemo(() => {
    const within = (v: unknown) => {
      const d = dayOf(v);
      return (!from || d >= from) && (!to || d <= to);
    };
    return {
      fuel: (data?.fuel || []).filter((r) => within(r.date)),
      maintenance: (data?.maintenance || []).filter((r) => within(r.serviceDate)),
      compliance: (data?.compliance || []).filter((r) => within(r.issueDate)),
    };
  }, [data, from, to]);
  const sum = (list: RecordRow[], key: keyof RecordRow) =>
    list.reduce((n, r) => n + Number(r[key] || 0), 0);
  const litres = sum(rows.fuel, "liters");
  const figures: Record<Id, Array<[string, string]>> = {
    fuel: [
      ["Spend", money(sum(rows.fuel, "totalCost"))],
      ["Litres", number(litres) + " L"],
      ["Fill-ups", String(rows.fuel.length)],
      ["Average per litre", litres ? rate(sum(rows.fuel, "totalCost") / litres) : "—"],
    ],
    maintenance: [
      ["Spend", money(sum(rows.maintenance, "totalCost"))],
      ["Labour", money(sum(rows.maintenance, "laborCost"))],
      ["Parts", money(sum(rows.maintenance, "partsCost"))],
      ["Jobs", String(rows.maintenance.length)],
    ],
    compliance: [
      ["Spend", money(sum(rows.compliance, "cost"))],
      ["Documents issued", String(rows.compliance.length)],
      [
        "Covered today",
        data ? `${data.coverage.summary.covered} of ${data.coverage.summary.total}` : "—",
      ],
      ["Not covered today", data ? String(data.coverage.summary.notCovered) : "—"],
    ],
  };
  async function download(id: Id, format: "csv" | "pdf") {
    if (busy || invalid) return;
    const list = rows[id];
    if (!list.length) {
      toast.info("No records in this period.");
      return;
    }
    setBusy(id);
    try {
      const headers =
        id === "fuel"
          ? ["Vehicle", "Date", "Litres", "Unit cost KSh", "Total KSh", "Full tank", "Efficiency km/L", "Driver", "Filled at"]
          : id === "maintenance"
            ? ["Vehicle", "Service date", "Service", "Worked on", "Vendor", "Labour KSh", "Parts KSh", "Total KSh"]
            : ["Vehicle", "Document", "Certificate", "Issue date", "Expiry date", "Status", "Cost KSh"];
      const values = list.map((r) =>
        id === "fuel"
          ? [r.truck?.registration, date(r.date), r.liters, r.costPerLiter, r.totalCost, r.fullTank ? "Yes" : "No", r.efficiencyKmpl ?? "", r.driverName ?? "", fuelPlace(r)]
          : id === "maintenance"
            ? [r.truck?.registration, date(r.serviceDate), r.description, workAreaNames(r.workAreas), r.vendorName, r.laborCost, r.partsCost, r.totalCost]
            : [r.truck?.registration, r.documentType, r.certificateNumber, date(r.issueDate), date(r.expiryDate), r.status, r.cost],
      );
      const period = (from ? date(from) : "Start of history") + " to " + (to ? date(to) : "latest record");
      if (format === "pdf") {
        const { exportPdf } = await import("@/lib/export-pdf");
        await exportPdf(reports.find((r) => r.id === id)!.name, headers, values, period);
      } else exportCsv("mfleet-" + id, headers, values);
      toast.success("Report downloaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed. Please try again.");
    } finally {
      setBusy("");
    }
  }
  const activePreset = presets.find(([, range]) => {
    const [a, b] = range();
    return a === from && b === to;
  })?.[0];
  return (
    <>
      <PageHeader subtitle="Fuel, maintenance and compliance figures for any period" />
      <section className="panel report-period" aria-labelledby="period-title">
        <div className="panel-heading">
          <h2 id="period-title">Reporting period</h2>
          <span className="meta-tag">
            {from || to ? (from ? date(from) : "Start") + " – " + (to ? date(to) : "Today") : "All recorded dates"}
          </span>
        </div>
        <div className="period-controls">
          <div className="segmented" role="group" aria-label="Quick periods">
            {presets.map(([name, range]) => (
              <button
                key={name}
                type="button"
                aria-pressed={activePreset === name}
                onClick={() => {
                  const [a, b] = range();
                  setFrom(a);
                  setTo(b);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="period-dates">
            <div className="field">
              <label htmlFor="report-from">From</label>
              <input id="report-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="report-to">To</label>
              <input id="report-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
        </div>
        {invalid && (
          <div className="form-feedback error" role="alert">
            The end date must be on or after the start date.
          </div>
        )}
      </section>
      {loadError ? (
        <Failure error={loadError} retry={() => setVersion((v) => v + 1)} />
      ) : !data ? (
        <section className="panel">
          <Loading />
        </section>
      ) : (
        <div className="report-grid">
          {reports.map((r) => (
            <section className="panel report-card" key={r.id} aria-labelledby={"report-" + r.id}>
              <div className="report-card-head">
                <span className="kpi-icon" aria-hidden="true">
                  <r.icon size={19} />
                </span>
                <h2 id={"report-" + r.id}>{r.name}</h2>
              </div>
              <dl className="report-figures">
                {figures[r.id].map(([name, value], i) => (
                  <div key={name} className={i === 0 ? "report-lead" : undefined}>
                    <dt>{name}</dt>
                    <dd>{invalid ? "—" : value}</dd>
                  </div>
                ))}
              </dl>
              <div className="report-actions">
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="secondary-action"
                      disabled={!!busy || invalid}
                      aria-label={"Export " + r.name}
                    >
                      {busy === r.id ? <Loader2 className="spin" size={15} /> : <Download size={15} />}
                      {busy === r.id ? "Preparing…" : "Export"}
                      <ChevronDown size={14} className="action-chevron" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="action-menu export-menu" align="start">
                    <DropdownMenuItem onSelect={() => download(r.id, "csv")}>
                      <span className="menu-item-icon">
                        <FileSpreadsheet size={16} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>Spreadsheet (CSV)</strong>
                        <small>Every record in the period</small>
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => download(r.id, "pdf")}>
                      <span className="menu-item-icon">
                        <FileText size={16} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>Printable report (PDF)</strong>
                        <small>A table ready to share or file</small>
                      </span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Link href={"/" + r.id} className="text-action">
                  View records <ArrowUpRight size={14} />
                </Link>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
