"use client";
import { useState } from "react";
import { Loader2, ArrowRight, Check } from "lucide-react";
import { REQUIRED_DOCUMENTS, type VehicleKind } from "@/lib/compliance";
import type { RecordRow } from "./shared";

const statuses = [
  ["ACTIVE", "Active · on the road"],
  ["MAINTENANCE", "In maintenance"],
  ["INACTIVE", "Inactive · parked"],
  ["DECOMMISSIONED", "Decommissioned · leaves the register"],
] as const;

// Adds a vehicle, or edits one. The odometer is set once: fill-ups move it after that.
export function VehicleForm({
  vehicle,
  onSuccess,
  onBusyChange,
  onDirtyChange,
}: {
  vehicle?: RecordRow;
  onSuccess: () => void;
  onBusyChange?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const editing = !!vehicle;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res = await fetch(editing ? "/api/trucks/" + encodeURIComponent(vehicle!.id) : "/api/trucks", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { ...data, year: Number(data.year) } : data),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(
          result.error || (editing ? "Unable to save the vehicle" : "Unable to add the vehicle"),
        );
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection lost. Try again.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  return (
    <form onSubmit={submit} aria-busy={busy} onChange={() => onDirtyChange?.(true)}>
      <div className="inline-notice">
        {editing
          ? "The odometer moves with each fill-up, so it is not edited here."
          : "The starting odometer anchors future fuel records. Check it before saving."}
      </div>
      <div className="form-section">
        <div className="details-grid">
          <div className="field">
            <label htmlFor="registration">Registration</label>
            <input
              id="registration"
              name="registration"
              required
              maxLength={32}
              placeholder="e.g. KDA 123A"
              defaultValue={vehicle?.registration}
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor="vehicleType">Vehicle type</label>
            <select
              id="vehicleType"
              name="vehicleType"
              required
              defaultValue={vehicle?.vehicleType || "TRUCK"}
              disabled={busy}
              aria-describedby="vehicleType-hint"
            >
              {(Object.keys(REQUIRED_DOCUMENTS) as VehicleKind[]).map((t) => (
                <option key={t} value={t}>
                  {t === "TRUCK" ? "Truck" : "Matatu"}
                </option>
              ))}
            </select>
            <small id="vehicleType-hint">
              Sets the documents this vehicle must keep on file.
            </small>
          </div>
        </div>
        <div className="details-grid">
          {[
            ["make", "Make", "Isuzu", vehicle?.make],
            ["model", "Model", "NPR", vehicle?.model],
          ].map(([name, title, placeholder, value]) => (
            <div className="field" key={name}>
              <label htmlFor={name}>{title}</label>
              <input
                id={name}
                name={name}
                required
                maxLength={100}
                placeholder={placeholder}
                defaultValue={value}
                disabled={busy}
              />
            </div>
          ))}
        </div>
        <div className="details-grid">
          <div className="field">
            <label htmlFor="year">Year</label>
            <input
              id="year"
              name="year"
              type="number"
              required
              min={1900}
              max={new Date().getFullYear() + 1}
              defaultValue={vehicle?.year}
              disabled={busy}
            />
          </div>
          {editing ? (
            <div className="field">
              <label htmlFor="status">Status</label>
              <select
                id="status"
                name="status"
                required
                defaultValue={vehicle?.status || "ACTIVE"}
                disabled={busy}
              >
                {statuses.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="currentMileage">Odometer · km</label>
              <input
                id="currentMileage"
                name="currentMileage"
                type="number"
                required
                min={0}
                step={1}
                max={2147483647}
                disabled={busy}
              />
            </div>
          )}
        </div>
      </div>
      {error && (
        <div className="form-feedback error" role="alert">
          {error}
        </div>
      )}
      <div className="wizard-footer">
        <span />
        <div>
          <button className="primary-action" disabled={busy}>
            {busy ? (
              <Loader2 size={16} className="spin" />
            ) : editing ? (
              <Check size={16} />
            ) : (
              <ArrowRight size={16} />
            )}
            {busy ? "Saving vehicle…" : editing ? "Save changes" : "Add vehicle"}
          </button>
        </div>
      </div>
    </form>
  );
}
