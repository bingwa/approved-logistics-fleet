"use client";
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Inbox, RefreshCw } from "lucide-react";
export const money = (v: unknown) =>
  "KSh " + Number(v || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 });
export const number = (v: unknown) =>
  Number(v || 0).toLocaleString("en-KE", { maximumFractionDigits: 1 });
export const date = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Nairobi",
      })
    : "Not recorded";
export const label = (v: unknown) =>
  String(v || "Not recorded")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export async function read<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 401) {
    window.location.assign("/auth/signin");
    throw new Error("Your session has ended. Please sign in again.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(
      body.error || "We could not load this information. Please try again.",
    );
  return body;
}
export function useData<T>(url: string) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    read<T>(url)
      .then((v) => {
        if (active) setData(v);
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
  }, [url, version]);
  return { data, error, loading, reload };
}
export function Loading() {
  return (
    <div role="status" aria-label="Loading records">
      <div className="loading-skeleton" />
      <div className="loading-skeleton" />
      <div className="loading-skeleton" />
      <span className="sr-only">Loading records…</span>
    </div>
  );
}
export function Failure({
  error,
  retry,
}: {
  error: string;
  retry: () => void;
}) {
  return (
    <div className="page-error" role="alert">
      <AlertCircle size={20} />
      <span>{error}</span>
      <button className="secondary-action" onClick={retry}>
        <RefreshCw size={14} />
        Try again
      </button>
    </div>
  );
}
export function Empty({
  title = "Nothing here yet",
  text,
  children,
}: {
  title?: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <Inbox size={30} />
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
export function Status({ value }: { value: string }) {
  const tone = ["ACTIVE", "VALID", "COMPLETED", "FULL"].includes(value)
    ? "good"
    : ["EXPIRED", "EMERGENCY", "INACTIVE"].includes(value)
      ? "bad"
      : ["EXPIRING", "PENDING", "MAINTENANCE", "PARTIAL"].includes(value)
        ? "warn"
        : "";
  return <span className={"status " + tone}>{label(value)}</span>;
}
export function exportCsv(name: string, columns: string[], rows: unknown[][]) {
  const cell = (value: unknown) => {
    let s = String(value ?? "");
    if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const csv = [columns, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + "-" + new Date().toISOString().slice(0, 10) + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export type RecordRow = {
  id: string;
  registration?: string;
  make?: string;
  model?: string;
  year?: number;
  currentMileage?: number;
  truck?: {
    id?: string;
    registration: string;
    make?: string;
    model?: string;
  };
  date?: string;
  serviceDate?: string;
  expiryDate?: string;
  issueDate?: string;
  costPerLiter?: number;
  efficiencyKmpl?: number;
  attendantName?: string;
  route?: string;
  fuelType?: string;
  liters?: number;
  totalCost?: number;
  cost?: number;
  pricePerLiter?: number;
  fuelStation?: string;
  driverName?: string;
  odometer?: number;
  currentOdometer?: number;
  fullTank?: boolean;
  fuelEfficiency?: number;
  serviceType?: string;
  maintenanceCategory?: string;
  description?: string;
  vendorName?: string;
  laborCost?: number;
  partsCost?: number;
  documentType?: string;
  certificateNumber?: string;
  issuingAuthority?: string;
  status?: string;
  notes?: string;
  documentUrl?: string;
  receiptUrl?: string;
};
