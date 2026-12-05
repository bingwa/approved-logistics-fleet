"use client";
import { useState } from "react";
import Link from "next/link";
import {
  Fuel,
  Wrench,
  ShieldCheck,
  Download,
  Loader2,
  ArrowUpRight,
} from "lucide-react";
import {
  read,
  exportCsv,
  date,
  type RecordRow,
} from "@/components/workspace/shared";
import { toast } from "sonner";
const reports = [
  {
    id: "fuel",
    name: "Fuel expenditure",
    description: "Fill-ups, volumes, unit costs and full-to-full efficiency.",
    icon: Fuel,
  },
  {
    id: "maintenance",
    name: "Service & maintenance",
    description:
      "Service dates, vendors, labour and parts for every recorded job.",
    icon: Wrench,
  },
  {
    id: "compliance",
    name: "Compliance register",
    description:
      "Certificates, renewal dates, costs and current expiry status.",
    icon: ShieldCheck,
  },
];
export default function Page() {
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  async function download(id: string, format: "csv" | "pdf" = "csv") {
    if (busy) return;
    setError("");
    if (from && to && from > to) {
      setError("The end date must be on or after the start date.");
      return;
    }
    setBusy(id);
    try {
      const result = await read<Record<string, RecordRow[]>>("/api/" + id);
      const all =
        result[
          id === "fuel"
            ? "fuelRecords"
            : id === "maintenance"
              ? "maintenanceRecords"
              : "data"
        ] || [];
      const rows = all.filter((r) => {
        const raw =
          id === "fuel"
            ? r.date
            : id === "maintenance"
              ? r.serviceDate
              : r.expiryDate;
        const day = raw
          ? new Date(raw).toLocaleDateString("en-CA", {
              timeZone: "Africa/Nairobi",
            })
          : "";
        return (!from || day >= from) && (!to || day <= to);
      });
      if (!rows.length) {
        toast.info("No records match this date range.");
        return;
      }
      const headers =
        id === "fuel"
          ? [
              "Vehicle",
              "Date",
              "Litres",
              "Unit cost KSh",
              "Total KSh",
              "Full tank",
              "Efficiency km/L",
            ]
          : id === "maintenance"
            ? [
                "Vehicle",
                "Service date",
                "Service",
                "Vendor",
                "Labour KSh",
                "Parts KSh",
                "Total KSh",
              ]
            : [
                "Vehicle",
                "Document",
                "Certificate",
                "Issue date",
                "Expiry date",
                "Status",
                "Cost KSh",
              ];
      const values = rows.map((r) =>
        id === "fuel"
          ? [
              r.truck?.registration,
              date(r.date),
              r.liters,
              r.costPerLiter,
              r.totalCost,
              r.fullTank ? "Yes" : "No",
              r.efficiencyKmpl ?? "",
            ]
          : id === "maintenance"
            ? [
                r.truck?.registration,
                date(r.serviceDate),
                r.description,
                r.vendorName,
                r.laborCost,
                r.partsCost,
                r.totalCost,
              ]
            : [
                r.truck?.registration,
                r.documentType,
                r.certificateNumber,
                date(r.issueDate),
                date(r.expiryDate),
                r.status,
                r.cost,
              ],
      );
      if (format === "pdf") {
        const { exportPdf } = await import("@/lib/export-pdf");
        await exportPdf(
          reports.find((r) => r.id === id)!.name,
          headers,
          values,
          (from || "Start of history") + " to " + (to || "latest record"),
        );
      } else exportCsv("mfleet-" + id, headers, values);
      toast.success("Report downloaded");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Download failed. Please try again.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      <div className="page-toolbar">
        <div>
          <h2>Turn records into a clearer picture.</h2>
          <p style={{ marginTop: 4 }}>
            Download the figures behind your day-to-day decisions.
          </p>
        </div>
      </div>
      <section className="panel" style={{ marginBottom: 20 }}>
        <div className="panel-heading">
          <h2>Reporting period</h2>
          <span className="meta-tag">CSV &amp; PDF</span>
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="report-from">From</label>
            <input
              id="report-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              max={to || undefined}
            />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="report-to">To</label>
            <input
              id="report-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              min={from || undefined}
            />
          </div>
          <button
            className="text-action"
            onClick={() => {
              setFrom("");
              setTo("");
            }}
          >
            All dates
          </button>
        </div>
        <p className="muted small" style={{ marginTop: 16 }}>
          Leave dates blank for the full history. Compliance is filtered by
          expiry date; fuel and maintenance by activity date.
        </p>
      </section>
      {error && (
        <div className="form-feedback error" role="alert">
          {error}
        </div>
      )}
      <div className="report-grid">
        {reports.map((r) => (
          <section className="report-card" key={r.id}>
            <span className="hero-icon">
              <r.icon size={24} />
            </span>
            <h3>{r.name}</h3>
            <p>{r.description}</p>
            <button
              className="primary-action"
              disabled={!!busy}
              onClick={() => download(r.id)}
            >
              {busy === r.id ? (
                <Loader2 className="spin" size={16} />
              ) : (
                <Download size={16} />
              )}{" "}
              {busy === r.id ? "Preparing…" : "Download CSV"}
            </button>
            <button
              className="secondary-action"
              disabled={!!busy}
              onClick={() => download(r.id, "pdf")}
            >
              Download PDF
            </button>
            <Link href={"/" + r.id} className="text-action">
              View records <ArrowUpRight size={14} />
            </Link>
          </section>
        ))}
      </div>
    </>
  );
}
