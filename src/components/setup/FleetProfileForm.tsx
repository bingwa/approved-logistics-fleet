"use client";
import { useState } from "react";
import { VehicleArt } from "@/components/workspace/VehicleArt";
import { OPERATIONS, fleetProfileSchema, type FleetOperation } from "@/lib/fleet-profile";

export type FleetProfile = {
  name: string | null;
  operation: FleetOperation | null;
  base: string | null;
  phone: string | null;
  email: string | null;
  registrationNumber: string | null;
  kraPin: string | null;
  ownFuelTank: boolean;
  setupStep: number;
  setupDeferredAt: string | null;
  setupCompletedAt: string | null;
};

const extras = [
  { name: "base", title: "Main base", type: "text", placeholder: "Town or yard, e.g. Nairobi, Industrial Area", autoComplete: "address-level2" },
  { name: "phone", title: "Office phone", type: "tel", placeholder: "0712 345 678", autoComplete: "tel" },
  { name: "email", title: "Office email", type: "email", placeholder: "fleet@company.co.ke", autoComplete: "email" },
  { name: "registrationNumber", title: "Business or SACCO registration", type: "text", placeholder: "Registration number", autoComplete: "off" },
  { name: "kraPin", title: "KRA PIN", type: "text", placeholder: "P051234567X", autoComplete: "off" },
] as const;

// The fleet's own details: used in setup and again in Settings. The submit button lives with
// the caller and points here through the form id.
export function FleetProfileForm({
  id,
  fleet,
  onSaved,
  onBusyChange,
  onDirtyChange,
}: {
  id: string;
  fleet: FleetProfile | null;
  onSaved: () => void;
  onBusyChange: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [error, setError] = useState<{ field: string | null; message: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const fail = (field: string | null, message: string) => {
      setError({ field, message });
      if (field) document.querySelector<HTMLElement>(`#${id} [name="${field}"]`)?.focus();
    };
    const parsed = fleetProfileSchema.safeParse(values);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(String(issue.path[0] ?? ""), issue.message);
    }
    setError(null);
    onBusyChange(true);
    try {
      const res = await fetch("/api/setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return fail(body.field || null, body.error || "Your fleet details were not saved. Please try again.");
      onDirtyChange?.(false);
      onSaved();
    } catch {
      fail(null, "Connection lost. Check your internet and try again.");
    } finally {
      onBusyChange(false);
    }
  }
  const problem = (field: string) =>
    error?.field === field ? (
      <small className="field-error" id={`${id}-${field}-error`} role="alert">
        {error.message}
      </small>
    ) : null;
  const invalid = (field: string) => ({
    "aria-invalid": error?.field === field || undefined,
    "aria-describedby": error?.field === field ? `${id}-${field}-error` : undefined,
  });
  return (
    <form id={id} onSubmit={submit} onChange={(e) => {
      onDirtyChange?.(true);
      // Correcting a field clears its own error.
      if ((e.target as unknown as HTMLInputElement).name === error?.field) setError(null);
    }} noValidate>
      <div className="field">
        <label htmlFor={id + "-name"}>Fleet or company name</label>
        <input
          id={id + "-name"}
          name="name"
          maxLength={100}
          autoComplete="organization"
          defaultValue={fleet?.name || ""}
          placeholder="e.g. Rift Haulage Ltd"
          {...invalid("name")}
        />
        {problem("name")}
      </div>
      <fieldset className="field choice-field">
        <legend>What does your fleet do?</legend>
        <div className="choice-grid">
          {OPERATIONS.map((o) => (
            <label className="choice" key={o.value}>
              <input
                type="radio"
                name="operation"
                value={o.value}
                defaultChecked={fleet?.operation === o.value}
                {...invalid("operation")}
              />
              <span>
                <strong>{o.title}</strong>
                <small>{o.text}</small>
                <span className="choice-art">
                  {o.value !== "SACCO" && <VehicleArt type="TRUCK" size="md" />}
                  {o.value !== "LOGISTICS" && <VehicleArt type="MATATU" size="md" />}
                </span>
              </span>
            </label>
          ))}
        </div>
        {problem("operation")}
      </fieldset>
      <label className="check-row">
        <input type="checkbox" name="ownFuelTank" defaultChecked={fleet?.ownFuelTank} />
        <span>
          <strong>We keep our own fuel tank</strong>
          <small>Leave this off if your vehicles only fill up at filling stations.</small>
        </span>
      </label>
      <h3 className="onb-subhead">
        Contact and registration <span className="optional-tag">Optional</span>
      </h3>
      <p className="onb-note">Printed at the top of your reports. Leave out anything you don&apos;t have to hand.</p>
      <div className="onb-fields">
        {extras.map((f) => (
          <div className="field" key={f.name}>
            <label htmlFor={`${id}-${f.name}`}>{f.title}</label>
            <input
              id={`${id}-${f.name}`}
              name={f.name}
              type={f.type}
              maxLength={200}
              placeholder={f.placeholder}
              autoComplete={f.autoComplete}
              defaultValue={fleet?.[f.name] || ""}
              {...invalid(f.name)}
            />
            {problem(f.name)}
          </div>
        ))}
      </div>
      {error && !error.field && (
        <div className="form-feedback error" role="alert">
          {error.message}
        </div>
      )}
    </form>
  );
}
