"use client";
import { useState } from "react";
import { Loader2, ArrowRight } from "lucide-react";
import { REQUIRED_DOCUMENTS, type VehicleKind } from "@/lib/compliance";
export function VehicleForm({
  onSuccess,
  onBusyChange,
}: {
  onSuccess: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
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
      const res = await fetch("/api/trucks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Unable to add vehicle");
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection lost. Try again.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  return (
    <form onSubmit={submit} aria-busy={busy}>
      <div className="inline-notice">
        The starting odometer anchors future fuel records. Check it before
        saving.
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
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor="vehicleType">Vehicle type</label>
            <select
              id="vehicleType"
              name="vehicleType"
              required
              defaultValue="TRUCK"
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
            ["make", "Make", "Isuzu"],
            ["model", "Model", "NPR"],
          ].map(([name, title, placeholder]) => (
            <div className="field" key={name}>
              <label htmlFor={name}>{title}</label>
              <input
                id={name}
                name={name}
                required
                maxLength={100}
                placeholder={placeholder}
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
              disabled={busy}
            />
          </div>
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
        </div>
      </div>
      {error && (
        <div className="form-feedback error" role="alert">
          {error}
        </div>
      )}
      <button className="primary-action" disabled={busy}>
        {busy ? (
          <Loader2 size={16} className="spin" />
        ) : (
          <ArrowRight size={16} />
        )}{" "}
        {busy ? "Saving vehicle…" : "Add vehicle"}
      </button>
    </form>
  );
}
