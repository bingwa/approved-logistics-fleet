"use client";
import { DOCUMENT_LABELS, type RequiredDocument } from "@/lib/compliance";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CircleCheck,
  CircleMinus,
  Clock3,
  Inbox,
  OctagonAlert,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
export const money = (v: unknown) =>
  "KSh " + Number(v || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 });
// Per-unit rates (KSh per km, per litre) keep one decimal.
export const rate = (v: unknown) =>
  "KSh " + Number(v || 0).toLocaleString("en-KE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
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
// Documents carry their proper names (NTSA inspection, TGL licence); other codes read as words.
export const label = (v: unknown) =>
  DOCUMENT_LABELS[v as RequiredDocument] ||
  String(v || "Not recorded")
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export async function read<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    // In development the first request to a route waits for it to compile, which can pass 30s.
    signal: AbortSignal.timeout(process.env.NODE_ENV === "development" ? 120000 : 30000),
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
// Pass null to skip the request (e.g. data a page only needs for some kinds).
// The same verb opens a form everywhere: the page button, the New record menu and the dialog title.
export const addLabel = (kind: string) =>
  ({
    vehicles: "Add vehicle",
    fuel: "Record fill-up",
    maintenance: "Log service",
    compliance: "Add document",
  })[kind] || "Add record";

// One confirmation per kind of record, so the toast names what was actually saved.
export const savedMessage = (kind: string) =>
  ({
    vehicles: "Vehicle added",
    fuel: "Fill-up saved",
    maintenance: "Service record saved",
    compliance: "Document saved. Coverage is updated.",
  })[kind] || "Saved";

export function useData<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let active = true;
    if (!url) {
      setLoading(false);
      return;
    }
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
type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
const tones: Record<string, Tone> = {
  ACTIVE: "ok", VALID: "ok", COMPLETED: "ok", FULL: "ok", AVAILABLE: "ok",
  EXPIRING: "warn", PENDING: "warn", MAINTENANCE: "warn", CORRECTIVE: "warn", HIGH: "warn",
  EXPIRED: "bad", EMERGENCY: "bad", CRITICAL: "bad", MISSING: "bad",
  CONFIRMED: "ok", GOOD: "ok", WATCH: "warn", ACT: "bad",
  PAID: "ok", DELIVERED: "ok", UNPAID: "warn", PART_PAID: "warn", NO_PRICE: "warn", ON_ROAD: "info",
  MET: "ok", RECORDED: "ok", SHORT: "warn",
  COVERED: "ok", DUE_SOON: "warn", NO_EXPIRY: "warn", NOT_COVERED: "bad", OVERDUE: "bad",
  SCHEDULED: "info", IN_PROGRESS: "info", ON_DUTY: "info", PREVENTIVE: "info", SERVICE: "info", MEDIUM: "info",
};
const toneIcons = {
  ok: CircleCheck,
  warn: TriangleAlert,
  bad: OctagonAlert,
  info: Clock3,
  neutral: CircleMinus,
};
export const toneOf = (value: string): Tone => tones[value] || "neutral";
// One status vocabulary for the whole workspace: tone, icon and word together.
export function Status({ value, text }: { value: string; text?: string }) {
  const tone = toneOf(value);
  const Icon = toneIcons[tone];
  return (
    <span className="status" data-tone={tone}>
      <Icon size={14} strokeWidth={2.25} aria-hidden="true" />
      {text ?? label(value)}
    </span>
  );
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
// Where the fuel came from, in words.
export const fuelPlace = (r: RecordRow) =>
  r.source === "OWN_TANK" ? "Our own tank" : r.stationName || "Filling station";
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
  attendantName?: string | null;
  source?: "STATION" | "OWN_TANK";
  stationName?: string | null;
  driverId?: string | null;
  enteredByName?: string | null;
  route?: string;
  fuelType?: string;
  liters?: number;
  totalCost?: number;
  cost?: number;
  pricePerLiter?: number;
  driverName?: string | null;
  odometer?: number;
  odometerReading?: number;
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
  vehicleType?: "TRUCK" | "MATATU";
  chassisNumber?: string | null;
  engineNumber?: string | null;
  photoUrl?: string | null;
  startingMileage?: number;
  tankCapacity?: number | null;
  serviceIntervalKm?: number | null;
  createdAt?: string;
  lastFillAt?: string;
  mileageAtService?: number | null;
  nextServiceDue?: string | null;
  nextServiceMileage?: number | null;
  workAreas?: string[];
  truckId?: string;
  current?: boolean;
  review?: { outcome: "CONFIRMED" | "VOIDED" | null; checks: { code: string; message: string }[] } | null;
  notes?: string;
  documentUrl?: string;
  receiptUrl?: string;
};
