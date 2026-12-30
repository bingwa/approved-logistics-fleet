"use client";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Check, ChevronDown, Loader2, Pencil, Plus } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { VehicleForm } from "@/components/workspace/VehicleForm";
import { VehicleArt, vehicleKindName } from "@/components/workspace/VehicleArt";
import { VehiclePicture } from "@/components/workspace/VehiclePicture";
import { DriverAvatar, DriverPhotoField } from "@/components/workspace/DriverPhoto";
import type { Coverage } from "@/components/workspace/ComplianceCoverage";
import { Failure, Loading, Status, date, number, useData, type RecordRow } from "@/components/workspace/shared";
import { DOCUMENT_LABELS, type RequiredDocument } from "@/lib/compliance";
import { LICENCE_CLASSES } from "@/lib/licence-classes";
import type { FleetOperation } from "@/lib/fleet-profile";

type StepProps = {
  // Tells the wizard something is typed but not saved, so moving on asks first.
  onDirtyChange: (dirty: boolean) => void;
  // Something was saved: refresh the wizard's counts.
  onChanged: () => void;
};
const nairobiDay = (v: string) => new Date(v + "T00:00:00+03:00").toISOString();

async function save(url: string, method: string, body: unknown) {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Connection lost. Check your internet and try again.");
  }
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result.error || "This was not saved. Please try again.");
}

export function VehiclesStep({ operation, onDirtyChange, onChanged }: StepProps & { operation: FleetOperation | null }) {
  const { data, error, loading, reload } = useData<{ trucks: RecordRow[] }>("/api/trucks");
  // null: form closed; "new": adding; an id: editing that vehicle.
  const [editing, setEditing] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [lastType, setLastType] = useState(operation === "SACCO" ? "MATATU" : "TRUCK");
  if (!data && loading) return <Loading />;
  if (error && !data) return <Failure error={error} retry={reload} />;
  const vehicles = data?.trucks || [];
  const open = editing ?? (vehicles.length ? null : "new");
  const saved = () => {
    onDirtyChange(false);
    setEditing(null);
    setRound((r) => r + 1);
    reload();
    onChanged();
  };
  const form = (vehicle?: RecordRow) => (
    <div className="onb-form" key={(vehicle?.id || "new") + round} onChange={(e) => {
      const field = e.target as unknown as HTMLSelectElement;
      if (!vehicle && field.name === "vehicleType") setLastType(field.value);
    }}>
      <VehicleForm
        vehicle={vehicle}
        defaultType={lastType}
        quiet
        onSuccess={saved}
        onDirtyChange={onDirtyChange}
        onCancel={vehicles.length ? () => { onDirtyChange(false); setEditing(null); } : undefined}
      />
    </div>
  );
  return (
    <>
      {vehicles.length > 0 && (
        <ul className="onb-list" aria-label="Vehicles added">
          {vehicles.map((v) => (
            <li key={v.id}>
              {open === v.id ? (
                form(v)
              ) : (
                <div className="onb-row">
                  <VehiclePicture type={v.vehicleType} photoUrl={v.photoUrl} />
                  <span className="onb-row-copy">
                    <span className="plate">{v.registration}</span>
                    <small>
                      {[v.make, v.model, v.year].filter(Boolean).join(" ")} · {vehicleKindName(v.vehicleType)} · {number(v.currentMileage)} km
                    </small>
                  </span>
                  <button type="button" className="icon-action" aria-label={"Edit " + v.registration} disabled={!!open} onClick={() => setEditing(v.id)}>
                    <Pencil size={15} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {open === "new" ? form() : !open && (
        <button type="button" className="onb-add" onClick={() => setEditing("new")}>
          <Plus size={16} aria-hidden="true" /> Add another vehicle
        </button>
      )}
    </>
  );
}

// Who normally issues each document. NTSA papers are filled in; the rest are only suggested.
const AUTHORITY: Record<RequiredDocument, { value: string; placeholder: string }> = {
  NTSA_INSPECTION: { value: "NTSA", placeholder: "NTSA" },
  PSV_LICENSE: { value: "NTSA", placeholder: "NTSA" },
  TGL_LICENSE: { value: "NTSA", placeholder: "NTSA" },
  SPEED_GOVERNOR: { value: "", placeholder: "Fitting company" },
  INSURANCE: { value: "", placeholder: "Insurance company" },
  COMMERCIAL_LICENSE: { value: "", placeholder: "Issuing county or office" },
};

function DocumentForm({ truckId, type, onSaved, onCancel, onDirtyChange }: {
  truckId: string;
  type: RequiredDocument;
  onSaved: () => void;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const id = "doc-" + truckId + "-" + type;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (v.expires <= v.issued) return setError("The expiry date must be after the issue date.");
    setBusy(true);
    setError("");
    try {
      await save("/api/compliance", "POST", {
        truckId,
        documentType: type,
        certificateNumber: v.certificate,
        issuingAuthority: v.authority,
        issueDate: nairobiDay(v.issued),
        expiryDate: nairobiDay(v.expires),
      });
      onDirtyChange(false);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <form className="onb-form" onSubmit={submit} onChange={() => onDirtyChange(true)} aria-label={DOCUMENT_LABELS[type]}>
      <div className="onb-fields">
        <div className="field">
          <label htmlFor={id + "-c"}>{type === "INSURANCE" ? "Policy or certificate number" : "Certificate number"}</label>
          <input id={id + "-c"} name="certificate" required maxLength={200} autoFocus autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor={id + "-a"}>Issued by</label>
          <input id={id + "-a"} name="authority" required maxLength={200} defaultValue={AUTHORITY[type].value} placeholder={AUTHORITY[type].placeholder} />
        </div>
        <div className="field">
          <label htmlFor={id + "-i"}>Issue date</label>
          <input id={id + "-i"} name="issued" type="date" required />
        </div>
        <div className="field">
          <label htmlFor={id + "-e"}>Expiry date</label>
          <input id={id + "-e"} name="expires" type="date" required />
        </div>
      </div>
      {error && <div className="form-feedback error" role="alert">{error}</div>}
      <div className="onb-form-actions">
        <button type="button" className="text-action" disabled={busy} onClick={() => { onDirtyChange(false); onCancel(); }}>Cancel</button>
        <button className="secondary-action" disabled={busy}>
          {busy ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
          {busy ? "Saving…" : "Save document"}
        </button>
      </div>
    </form>
  );
}

export function DocumentsStep({ onDirtyChange, onChanged }: StepProps) {
  const { data, error, loading, reload } = useData<Coverage>("/api/compliance/coverage");
  const [form, setForm] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // Saved here but not yet in the refreshed list, so it is never offered twice.
  const [justSaved, setJustSaved] = useState<string[]>([]);
  if (!data && loading) return <Loading />;
  if (error && !data) return <Failure error={error} retry={reload} />;
  const vehicles = [...(data?.vehicles || [])].sort((a, b) => a.registration.localeCompare(b.registration));
  const firstOpen = vehicles.find((v) => v.cells.some((c) => c.state === "MISSING"))?.truckId;
  return (
    <div className="onb-vehicles">
      {vehicles.map((v) => {
        const missing = (c: (typeof v.cells)[number]) => c.state === "MISSING" && !justSaved.includes(v.truckId + ":" + c.documentType);
        const onFile = v.cells.filter((c) => !missing(c)).length;
        const open = opened[v.truckId] ?? v.truckId === firstOpen;
        return (
          <section className="onb-vehicle" key={v.truckId} aria-label={v.registration}>
            <button
              type="button"
              className="onb-vehicle-head"
              aria-expanded={open}
              onClick={() => setOpened((o) => ({ ...o, [v.truckId]: !open }))}
            >
              <VehicleArt type={v.vehicleType} />
              <span className="plate">{v.registration}</span>
              <small>{onFile} of {v.cells.length} on file</small>
              <Status value={v.status} text={v.status === "COVERED" ? "Covered" : v.status === "DUE_SOON" ? "Due soon" : "Not covered"} />
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {open && (
              <ul className="onb-docs">
                {v.cells.map((cell, i) => {
                  const key = v.truckId + ":" + cell.documentType;
                  return (
                    <li key={key}>
                      <div className="onb-doc">
                        <span>
                          <strong>{DOCUMENT_LABELS[cell.documentType]}</strong>
                          {cell.expiryDate && <small>{cell.state === "EXPIRED" ? "Expired " : "Until "}{date(cell.expiryDate)}</small>}
                        </span>
                        {missing(cell) ? (
                          form !== key && (
                            <button type="button" className="secondary-action" disabled={!!form} onClick={() => setForm(key)} aria-label={`Add ${DOCUMENT_LABELS[cell.documentType]} for ${v.registration}`}>
                              <Plus size={15} aria-hidden="true" /> Add
                            </button>
                          )
                        ) : (
                          <Status value={cell.state === "MISSING" ? "VALID" : cell.state} text={cell.state === "MISSING" ? "Saved" : cell.state === "VALID" ? "On file" : cell.state === "EXPIRING" ? "Due soon" : cell.state === "EXPIRED" ? "Expired" : "Check"} />
                        )}
                      </div>
                      {form === key && (
                        <DocumentForm
                          truckId={v.truckId}
                          type={cell.documentType}
                          onDirtyChange={onDirtyChange}
                          onCancel={() => setForm(null)}
                          onSaved={() => {
                            // Straight on to this vehicle's next missing paper.
                            const next = v.cells.slice(i + 1).find(missing);
                            setJustSaved((s) => [...s, key]);
                            setForm(next ? v.truckId + ":" + next.documentType : null);
                            setOpened((o) => ({ ...o, [v.truckId]: true }));
                            reload();
                            onChanged();
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function DriversStep({ onDirtyChange, onChanged }: StepProps) {
  const drivers = useData<{ drivers: { id: string; fullName: string; phone: string; licenseExpiry: string; photoUrl?: string | null; assignedTruck?: { registration: string } | null }[] }>("/api/drivers");
  const trucks = useData<{ trucks: RecordRow[] }>("/api/trucks");
  const [adding, setAdding] = useState<boolean | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (!drivers.data && drivers.loading) return <Loading />;
  if (drivers.error && !drivers.data) return <Failure error={drivers.error} retry={drivers.reload} />;
  const list = drivers.data?.drivers || [];
  const open = adding ?? !list.length;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError("");
    try {
      await save("/api/drivers", "POST", {
        fullName: v.fullName,
        phone: v.phone,
        kraPin: v.kraPin,
        photo,
        licenseNumber: v.licenseNumber,
        licenseClass: v.licenseClass,
        licenseExpiry: nairobiDay(v.licenseExpiry),
        assignedTruckId: v.assignedTruckId || null,
        status: "AVAILABLE",
      });
      onDirtyChange(false);
      setAdding(false);
      setPhoto(null);
      setName("");
      drivers.reload();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {list.length > 0 && (
        <ul className="onb-list" aria-label="Drivers added">
          {list.map((d) => (
            <li key={d.id}>
              <div className="onb-row">
                <DriverAvatar name={d.fullName} photoUrl={d.photoUrl} small />
                <span className="onb-row-copy">
                  <strong>{d.fullName}</strong>
                  <small>{d.phone} · Licence until {date(d.licenseExpiry)}</small>
                </span>
                {d.assignedTruck && <span className="plate">{d.assignedTruck.registration}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {open ? (
        <form className="onb-form" onSubmit={submit} onChange={() => onDirtyChange(true)} aria-label="Add a driver">
          <DriverPhotoField value={photo} name={name} disabled={busy} onChange={(next) => { setPhoto(next); onDirtyChange(true); }} />
          <div className="onb-fields">
            <div className="field">
              <label htmlFor="driver-name">Full name</label>
              <input id="driver-name" name="fullName" required minLength={2} maxLength={100} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="driver-phone">Phone number</label>
              <input id="driver-phone" name="phone" type="tel" required minLength={7} maxLength={30} placeholder="0712 345 678" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="driver-pin">KRA PIN</label>
              <input id="driver-pin" name="kraPin" required pattern="\s*[Aa][0-9]{9}[A-Za-z]\s*" title="A, nine digits and a letter, such as A012345678Z" placeholder="A012345678Z" autoCapitalize="characters" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="driver-licence">Licence number</label>
              <input id="driver-licence" name="licenseNumber" required minLength={2} maxLength={100} autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="driver-class">Licence class</label>
              <select id="driver-class" name="licenseClass" required defaultValue="">
                <option value="" disabled>Choose a class</option>
                {LICENCE_CLASSES.map(([group, classes]) => (
                  <optgroup key={group} label={group}>
                    {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="driver-expiry">Licence expiry</label>
              <input id="driver-expiry" name="licenseExpiry" type="date" required />
            </div>
            <div className="field">
              <label htmlFor="driver-vehicle">Vehicle <span className="optional-tag">Optional</span></label>
              <select id="driver-vehicle" name="assignedTruckId" defaultValue="">
                <option value="">Not assigned yet</option>
                {(trucks.data?.trucks || []).map((t) => <option key={t.id} value={t.id}>{t.registration}</option>)}
              </select>
            </div>
          </div>
          {error && <div className="form-feedback error" role="alert">{error}</div>}
          <div className="onb-form-actions">
            {list.length > 0 && <button type="button" className="text-action" disabled={busy} onClick={() => { onDirtyChange(false); setAdding(false); setPhoto(null); setName(""); }}>Cancel</button>}
            <button className="secondary-action" disabled={busy}>
              {busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
              {busy ? "Saving…" : "Add driver"}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="onb-add" onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden="true" /> Add another driver
        </button>
      )}
    </>
  );
}

type Settings = {
  notifications: { push: boolean; maintenance: boolean; compliance: boolean; fuel: boolean };
  appearance: { density: "comfortable" | "compact"; reducedMotion: boolean };
};
export function PreferencesStep({ id, onSaved, onBusyChange }: { id: string; onSaved: () => void; onBusyChange: (busy: boolean) => void }) {
  const { data, error, loading, reload } = useData<{ settings: Settings }>("/api/settings");
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = useState<Settings | null>(null);
  const [saveError, setSaveError] = useState("");
  useEffect(() => {
    if (data) setPrefs({ notifications: data.settings.notifications, appearance: data.settings.appearance });
  }, [data]);
  if (error) return <Failure error={error} retry={reload} />;
  if (loading || !prefs) return <Loading />;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs) return;
    onBusyChange(true);
    setSaveError("");
    try {
      await save("/api/settings", "PUT", prefs);
      window.dispatchEvent(new Event("mfleet-preferences"));
      onSaved();
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      onBusyChange(false);
    }
  }
  const setAlert = (key: keyof Settings["notifications"], value: boolean) =>
    setPrefs({ ...prefs, notifications: { ...prefs.notifications, [key]: value } });
  const themes = [["system", "Match device", "Follows your phone or computer"], ["light", "Light", "Clear in daylight"], ["dark", "Dark", "Easier at night"]] as const;
  return (
    <form id={id} onSubmit={submit}>
      <h3 className="onb-subhead">Alerts in your inbox</h3>
      {([
        ["push", "In-app alerts", "The bell at the top of every page."],
        ["compliance", "Expiring documents", "From 30 days before a document or driving licence runs out."],
        ["maintenance", "Services and repairs", "When a service is due, or a repair keeps coming back."],
        ["fuel", "Fuel", "When a vehicle or driver uses more fuel than usual."],
      ] as const).map(([key, title, text]) => (
        <div className="toggle-row" key={key}>
          <div>
            <strong id={"setup-" + key}>{title}</strong>
            <small>{text}</small>
          </div>
          <Switch
            aria-labelledby={"setup-" + key}
            checked={prefs.notifications[key]}
            disabled={key !== "push" && !prefs.notifications.push}
            onCheckedChange={(value) => setAlert(key, value)}
          />
        </div>
      ))}
      <fieldset className="field choice-field onb-gap">
        <legend>Theme</legend>
        <div className="choice-grid">
          {themes.map(([value, title, text]) => (
            <label className="choice" key={value}>
              <input type="radio" name="theme" value={value} checked={(theme || "system") === value} onChange={() => setTheme(value)} />
              <span><strong>{title}</strong><small>{text}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field choice-field">
        <legend>Layout</legend>
        <div className="choice-grid">
          {([["comfortable", "Comfortable", "More breathing room"], ["compact", "Compact", "More records on screen"]] as const).map(([value, title, text]) => (
            <label className="choice" key={value}>
              <input
                type="radio"
                name="density"
                value={value}
                checked={prefs.appearance.density === value}
                onChange={() => setPrefs({ ...prefs, appearance: { ...prefs.appearance, density: value } })}
              />
              <span><strong>{title}</strong><small>{text}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      {saveError && <div className="form-feedback error" role="alert">{saveError}</div>}
    </form>
  );
}

export function ReadyStep({ counts }: { counts: { vehicles: number; required: number; onFile: number; drivers: number } }) {
  const { data, error, loading, reload } = useData<Coverage>("/api/compliance/coverage");
  if (loading && !data) return <Loading />;
  if (error || !data) return <Failure error={error || "Coverage could not be loaded. Please try again."} retry={reload} />;
  const gaps = data.vehicles
    .map((v) => ({ v, missing: v.cells.filter((c) => c.state === "MISSING" || c.state === "EXPIRED") }))
    .filter((g) => g.missing.length);
  const { summary } = data;
  return (
    <>
      <div className="metric-row">
        <div className="metric-tile" data-tone={summary.notCovered ? "bad" : summary.dueSoon ? "warn" : "ok"}>
          <strong>{summary.total - summary.notCovered} of {summary.total}</strong>
          <small>Vehicles covered today</small>
        </div>
        <div className="metric-tile" data-tone="neutral">
          <strong>{counts.onFile} of {counts.required}</strong>
          <small>Documents on file</small>
        </div>
        <div className="metric-tile" data-tone="neutral">
          <strong>{counts.drivers}</strong>
          <small>{counts.drivers === 1 ? "Driver" : "Drivers"}</small>
        </div>
      </div>
      {gaps.length > 0 && (
        <>
          <h3 className="onb-subhead">Still needed before these can legally work</h3>
          <ul className="onb-list">
            {gaps.slice(0, 5).map(({ v, missing }) => (
              <li key={v.truckId}>
                <div className="onb-row">
                  <VehicleArt type={v.vehicleType} />
                  <span className="plate">{v.registration}</span>
                  <span className="onb-row-copy">
                    <small>{missing.map((c) => DOCUMENT_LABELS[c.documentType] + (c.state === "EXPIRED" ? " (expired)" : "")).join(", ")}</small>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="onb-note">
            {gaps.length > 5 ? `And ${gaps.length - 5} more. ` : ""}Your dashboard keeps this list under Needs attention.
          </p>
        </>
      )}
    </>
  );
}
