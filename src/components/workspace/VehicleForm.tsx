"use client";
import { useState } from "react";
import { Loader2, Plus, Check } from "lucide-react";
import { REQUIRED_DOCUMENTS, type VehicleKind } from "@/lib/compliance";
import type { RecordRow } from "./shared";
import { VehicleArt, vehicleKindName } from "./VehicleArt";
import { VehiclePicture } from "./VehiclePicture";
import { PhotoField } from "./PhotoField";

const statuses = [
  ["ACTIVE", "Active · on the road"],
  ["MAINTENANCE", "In maintenance"],
  ["INACTIVE", "Inactive · parked"],
  ["DECOMMISSIONED", "Decommissioned · leaves the register"],
] as const;

// Adds a vehicle, or edits one. The odometer is set once: fill-ups move it after that.
export function VehicleForm({
  vehicle,
  defaultType = "TRUCK",
  quiet = false,
  onCancel,
  onSuccess,
  onBusyChange,
  onDirtyChange,
}: {
  vehicle?: RecordRow;
  defaultType?: string;
  // In setup the wizard owns the primary button, so this form's own is secondary.
  quiet?: boolean;
  onCancel?: () => void;
  onSuccess: () => void;
  onBusyChange?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const editing = !!vehicle;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    // Undefined until it is changed, so saving other details leaves the stored photo alone.
    [photo, setPhoto] = useState<string | null | undefined>(undefined),
    [type, setType] = useState(vehicle?.vehicleType || defaultType);
  const shownPhoto = photo === undefined ? vehicle?.photoUrl : photo;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    // Correcting the start re-measures every fill-up, so it is sent only when it was changed.
    if (Number(data.startingMileage) === vehicle?.startingMileage) delete data.startingMileage;
    try {
      const res = await fetch(editing ? "/api/trucks/" + encodeURIComponent(vehicle!.id) : "/api/trucks", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { ...data, year: Number(data.year), photo } : { ...data, photo }),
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
      {!quiet && (
        <div className="inline-notice">
          {editing
            ? "The odometer moves with each fill-up. Correct the starting reading here only if it was entered wrong."
            : "The starting odometer anchors future fill-ups. Check it before saving."}
        </div>
      )}
      <div className={quiet ? undefined : "form-section"}>
        <fieldset className="field choice-field" disabled={busy} aria-describedby="vehicleType-hint">
          <legend>Vehicle type</legend>
          <div className="choice-grid">
            {(Object.keys(REQUIRED_DOCUMENTS) as VehicleKind[]).reverse().map((t) => (
              <label className="choice choice-vehicle" key={t}>
                <input
                  type="radio"
                  name="vehicleType"
                  value={t}
                  required
                  checked={type === t}
                  onChange={() => setType(t)}
                />
                <strong>{vehicleKindName(t)}</strong>
                <VehicleArt type={t} size="md" />
              </label>
            ))}
          </div>
          <small id="vehicleType-hint">Sets the documents this vehicle must keep on file.</small>
        </fieldset>
        <PhotoField
          title="Vehicle photo"
          hint="Optional. From the side or front corner, with the number plate showing."
          preview={<VehiclePicture type={type} photoUrl={shownPhoto} size="md" />}
          hasPhoto={!!shownPhoto}
          size={[960, 720]}
          disabled={busy}
          onChange={(next) => {
            setPhoto(next);
            onDirtyChange?.(true);
          }}
        />
        <div className="details-grid">
          <div className="field field-wide">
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
        <div className="details-grid">
          {editing && (
            <div className="field field-wide">
              <label htmlFor="startingMileage">Odometer when added · km</label>
              <input
                id="startingMileage"
                name="startingMileage"
                type="number"
                required
                min={0}
                step={1}
                max={2147483647}
                defaultValue={vehicle?.startingMileage}
                disabled={busy}
              />
              <small>Changing this works out the vehicle&apos;s distances again.</small>
            </div>
          )}
          {(
            [
              ["tankCapacity", "Tank size · litres", "e.g. 200", "Helps catch fill-ups larger than the tank.", 2000, vehicle?.tankCapacity],
              ["serviceIntervalKm", "Service every · km", "e.g. 10000", "Reminds you when a service is close.", 100000, vehicle?.serviceIntervalKm],
            ] as const
          ).map(([name, title, placeholder, hint, max, value]) => (
            <div className="field" key={name}>
              <label htmlFor={name}>
                {title} <span className="optional-tag">Optional</span>
              </label>
              <input
                id={name}
                name={name}
                type="number"
                min={1}
                max={max}
                step={1}
                placeholder={placeholder}
                defaultValue={value ?? ""}
                disabled={busy}
              />
              <small>{hint}</small>
            </div>
          ))}
        </div>
        <div className="details-grid">
          {(
            [
              ["chassisNumber", "Chassis number", "e.g. JALFRR90KB7000123", vehicle?.chassisNumber],
              ["engineNumber", "Engine number", "e.g. 4HK1-123456", vehicle?.engineNumber],
            ] as const
          ).map(([name, title, placeholder, value]) => (
            <div className="field" key={name}>
              <label htmlFor={name}>
                {title} <span className="optional-tag">Optional</span>
              </label>
              <input
                id={name}
                name={name}
                maxLength={40}
                placeholder={placeholder}
                defaultValue={value || ""}
                autoCapitalize="characters"
                autoComplete="off"
                disabled={busy}
              />
              <small>From the logbook. No two vehicles can share it.</small>
            </div>
          ))}
        </div>
      </div>
      {error && (
        <div className="form-feedback error" role="alert">
          {error}
        </div>
      )}
      <div className="wizard-footer">
        {onCancel ? (
          <button type="button" className="text-action" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        ) : (
          <span />
        )}
        <div>
          <button className={quiet ? "secondary-action" : "primary-action"} disabled={busy}>
            {busy ? (
              <Loader2 size={16} className="spin" />
            ) : editing ? (
              <Check size={16} />
            ) : (
              <Plus size={16} />
            )}
            {busy ? "Saving vehicle…" : editing ? "Save changes" : "Add vehicle"}
          </button>
        </div>
      </div>
    </form>
  );
}
