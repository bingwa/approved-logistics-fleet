"use client";
import { PageHeader } from "@/components/layout/PageHeader";
import { Stepper } from "./Stepper";
import { FormDialog } from "./FormDialog";
import { complianceState } from "@/lib/compliance";
import { LICENCE_CLASSES } from "@/lib/licence-classes";
import { useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  ArrowUpRight,
  ArrowLeft,
  Phone,
  ShieldCheck,
  Check,
  Loader2,
} from "lucide-react";
import {
  useData,
  Loading,
  Failure,
  Empty,
  Status,
  date,
  label,
} from "./shared";
import { toast } from "sonner";
import { DriverAvatar, DriverPhotoField } from "./DriverPhoto";
import { VehicleArt } from "./VehicleArt";
import { DriverHealth } from "./DriverHealth";
import type { DriverFinding } from "@/lib/driver-health";
import { isPersonalKraPin, PERSONAL_PIN_HELP } from "@/lib/kra-pin";
// A driving licence is a compliance document too: show its state, not just its date.
function LicenceLine({ driver }: { driver: Driver }) {
  const { status, daysToExpiry } = complianceState(new Date(driver.licenseExpiry));
  return (
    <div className="driver-licence">
      <small>
        Class {driver.licenseClass} · until {date(driver.licenseExpiry)}
      </small>
      <Status
        value={status}
        text={
          status === "EXPIRED"
            ? "Licence expired"
            : status === "EXPIRING"
              ? "Expires in " + daysToExpiry + (daysToExpiry === 1 ? " day" : " days")
              : "Licence valid"
        }
      />
    </div>
  );
}
type Driver = {
  id: string;
  fullName: string;
  phone: string;
  email?: string | null;
  kraPin?: string | null;
  photoUrl?: string | null;
  licenseNumber: string;
  licenseClass: string;
  licenseExpiry: string;
  status: string;
  assignedTruckId?: string | null;
  userId?: string | null;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
  notes?: string | null;
  updatedAt: string;
  assignedTruck?: {
    id: string;
    registration: string;
    make: string;
    model: string;
    vehicleType: string;
  } | null;
};
type Directory = {
  drivers: Driver[];
  canManage: boolean;
  accounts: { id: string; name: string; email: string }[];
};
function DriverEditor({
  driver,
  accounts,
  onSaved,
  onBusy,
  onDirtyChange,
}: {
  driver?: Driver;
  accounts: Directory["accounts"];
  onSaved: () => void;
  onBusy: (v: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const {
    data,
    error: loadError,
    loading,
    reload,
  } = useData<{ trucks: { id: string; registration: string }[] }>(
    "/api/trucks",
  );
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  // Undefined until it is changed, so saving other details leaves the stored photo alone.
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const shownPhoto = photo === undefined ? driver?.photoUrl || null : photo;
  const [v, setV] = useState<Record<string, string>>({
    fullName: driver?.fullName || "",
    kraPin: driver?.kraPin || "",
    phone: driver?.phone || "",
    email: driver?.email || "",
    licenseNumber: driver?.licenseNumber || "",
    licenseClass: driver?.licenseClass || "",
    licenseExpiry: driver?.licenseExpiry.slice(0, 10) || "",
    status: driver?.status || "AVAILABLE",
    assignedTruckId: driver?.assignedTruckId || "",
    userId: driver?.userId || "",
    emergencyName: driver?.emergencyName || "",
    emergencyPhone: driver?.emergencyPhone || "",
    notes: driver?.notes || "",
  });
  const fields =
    step === 0
      ? [
          ["fullName", "Full name", "text", true],
          ["phone", "Phone number", "tel", true],
          ["kraPin", "KRA PIN", "text", true],
          ["email", "Email address", "email", false],
          ["emergencyName", "Emergency contact", "text", false],
          ["emergencyPhone", "Emergency phone", "tel", false],
        ]
      : [
          ["licenseNumber", "Licence number", "text", true],
          ["licenseClass", "Licence class", "text", true],
          ["licenseExpiry", "Licence expiry", "date", true],
        ];
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (step < 2) {
      const current = Object.fromEntries(
        new FormData(e.currentTarget as HTMLFormElement).entries(),
      );
      setV((previous) => ({
        ...previous,
        ...Object.fromEntries(
          Object.entries(current).map(([k, val]) => [k, String(val)]),
        ),
      }));
      if (
        step === 0 &&
        (v.fullName.trim().length < 2 || v.phone.trim().length < 7)
      ) {
        setError("Enter a full name and a valid phone number.");
        return;
      }
      if (step === 0 && !isPersonalKraPin(v.kraPin.trim().toUpperCase())) {
        setError(PERSONAL_PIN_HELP + ".");
        return;
      }
      setStep(step + 1);
      return;
    }
    setBusy(true);
    onBusy(true);
    try {
      const res = await fetch(
        "/api/drivers" + (driver ? "/" + driver.id : ""),
        {
          method: driver ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...v,
            photo,
            assignedTruckId: v.assignedTruckId || null,
            userId: v.userId || null,
            licenseExpiry: new Date(
              v.licenseExpiry + "T00:00:00+03:00",
            ).toISOString(),
          }),
        },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Unable to save driver");
      toast.success(driver ? "Driver profile updated" : "Driver added");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection lost. Try again.");
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  if (loading) return <Loading />;
  if (loadError) return <Failure error={loadError} retry={reload} />;
  return (
    <form onSubmit={submit} aria-busy={busy} onChange={() => onDirtyChange?.(true)}>
      <Stepper
        steps={["Personal details", "Licence & assignment", "Review & save"]}
        current={step}
        onStep={busy ? undefined : (i) => setStep(i)}
      />
      <div className="wizard-body">
        {step < 2 ? (
          <>
            {step === 0 && (
              <DriverPhotoField
                value={shownPhoto}
                name={v.fullName}
                disabled={busy}
                onChange={(next) => {
                  setPhoto(next);
                  onDirtyChange?.(true);
                }}
              />
            )}
            <div className="form-grid">
              {fields.map(([key, title, type, required]) => (
                <div className="field" key={String(key)}>
                  <label htmlFor={"driver-" + key}>
                    {String(title)}
                    {!required && " · optional"}
                  </label>
                  {key === "licenseClass" ? (
                    <select
                      name="licenseClass"
                      id="driver-licenseClass"
                      disabled={busy}
                      required
                      value={v.licenseClass}
                      onChange={(e) => setV({ ...v, licenseClass: e.target.value })}
                    >
                      <option value="">Choose a class</option>
                      {v.licenseClass && !LICENCE_CLASSES.some(([, codes]) => codes.includes(v.licenseClass)) && (
                        <option value={v.licenseClass}>{v.licenseClass} (as recorded)</option>
                      )}
                      {LICENCE_CLASSES.map(([group, codes]) => (
                        <optgroup key={group} label={group}>
                          {codes.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  ) : (
                  <input
                    name={String(key)}
                    disabled={busy}
                    id={"driver-" + key}
                    value={v[String(key)]}
                    placeholder={key === "kraPin" ? "A012345678Z" : undefined}
                    autoCapitalize={key === "kraPin" ? "characters" : undefined}
                    onChange={(e) =>
                      setV({ ...v, [String(key)]: e.target.value })
                    }
                    type={String(type)}
                    required={Boolean(required)}
                    maxLength={
                      String(key) === "phone" ||
                      String(key) === "emergencyPhone"
                        ? 30
                        : 100
                    }
                  />
                  )}
                </div>
              ))}
            </div>
            {step === 1 && (
              <>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="driver-status">Duty status</label>
                    <select
                      id="driver-status"
                      value={v.status}
                      onChange={(e) => setV({ ...v, status: e.target.value })}
                    >
                      {["AVAILABLE", "ON_DUTY", "OFF_DUTY", "INACTIVE"].map(
                        (s) => (
                          <option key={s} value={s}>
                            {label(s)}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="driver-truck">Assigned vehicle</label>
                    <select
                      id="driver-truck"
                      value={v.assignedTruckId}
                      onChange={(e) =>
                        setV({ ...v, assignedTruckId: e.target.value })
                      }
                    >
                      <option value="">Unassigned</option>
                      {data?.trucks.map((t) => (
                        <option value={t.id} key={t.id}>
                          {t.registration}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="driver-account">
                    Linked driver account · optional
                  </label>
                  <select
                    id="driver-account"
                    value={v.userId}
                    onChange={(e) => setV({ ...v, userId: e.target.value })}
                  >
                    <option value="">No sign-in account</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {a.email}
                      </option>
                    ))}
                  </select>
                  <small>
                    A linked driver can view their own profile after signing in.
                  </small>
                </div>
                <div className="field">
                  <label htmlFor="driver-notes">Notes · optional</label>
                  <textarea
                    id="driver-notes"
                    maxLength={2000}
                    value={v.notes}
                    onChange={(e) => setV({ ...v, notes: e.target.value })}
                  />
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="review-heading">
              {shownPhoto ? (
                <DriverAvatar name={v.fullName} photoUrl={shownPhoto} />
              ) : (
                <span className="detail-icon">
                  <ShieldCheck size={20} />
                </span>
              )}
              <div>
                <h3>Review driver profile</h3>
                <p className="muted small">
                  {shownPhoto
                    ? "Confirm contact, licence and assignment details."
                    : "No photo yet. Go back to add one, or save and add it later."}
                </p>
              </div>
            </div>
            <dl className="review-grid">
              {Object.entries(v)
                .filter(([, value]) => value)
                .map(([key, value]) => (
                  <div key={key}>
                    <dt>
                      {(
                        {
                          fullName: "Full name",
                          phone: "Phone",
                          kraPin: "KRA PIN",
                          email: "Email",
                          licenseNumber: "Licence number",
                          licenseClass: "Licence class",
                          licenseExpiry: "Licence expiry",
                          status: "Duty status",
                          assignedTruckId: "Assigned vehicle",
                          userId: "Linked account",
                          emergencyName: "Emergency contact",
                          emergencyPhone: "Emergency phone",
                          notes: "Notes",
                        } as Record<string, string>
                      )[key] || key}
                    </dt>
                    <dd>
                      {key === "assignedTruckId"
                        ? data?.trucks.find((t) => t.id === value)?.registration
                        : key === "userId"
                          ? accounts.find((a) => a.id === value)?.email
                          : key === "status"
                            ? label(value)
                            : value}
                    </dd>
                  </div>
                ))}
            </dl>
          </>
        )}
      </div>
      {error && (
        <div role="alert" className="form-feedback error">
          {error}
        </div>
      )}
      <div className="wizard-footer">
        {step > 0 ? (
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={() => setStep(step - 1)}
          >
            <ArrowLeft size={15} />
            Back
          </button>
        ) : (
          <span />
        )}
        <div>
          <button className="primary-action" disabled={busy}>
            {busy ? (
              <Loader2 size={16} className="spin" />
            ) : step === 2 ? (
              <Check size={16} />
            ) : null}
            {busy ? "Saving…" : step === 2 ? "Save driver" : "Continue"}
          </button>
        </div>
      </div>
    </form>
  );
}
export function Drivers({ detail = false }: { detail?: boolean }) {
  const params = useParams<{ id: string }>(),
    search = useSearchParams(),
    { data, error, loading, reload } = useData<Directory>("/api/drivers");
  // What needs attention for each driver, on the list only. The licence is already on the card.
  const attention = useData<{ drivers: { driverId: string; attention: Pick<DriverFinding, "area" | "level" | "title">[] }[] }>(
    !detail && data?.canManage ? "/api/drivers/health" : null,
  );
  const pointsOf = (id: string) =>
    attention.data?.drivers.find((d) => d.driverId === id)?.attention.filter((f) => f.area !== "LICENCE" || f.title.startsWith("Class")) || [];
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    // ?new=1 (from the setup guide) opens the add form straight away.
    [editing, setEditing] = useState<Driver | true | null>(
      search.get("new") === "1" ? true : null,
    ),
    [busy, setBusy] = useState(false);
  if (loading) return <Loading />;
  if (error || !data)
    return (
      <Failure error={error || "Driver profiles unavailable"} retry={reload} />
    );
  const selected = detail ? data.drivers.find((d) => d.id === params.id) : null;
  const drivers = data.drivers.filter(
    (d) =>
      (status === "all" || d.status === status) &&
      [d.fullName, d.phone, d.licenseNumber, d.assignedTruck?.registration]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageHeader
        subtitle={
          detail
            ? selected?.fullName || "Driver profile"
            : data.drivers.length +
              (data.drivers.length === 1 ? " driver" : " drivers") +
              " · contacts, licences and assignments"
        }
        back={detail ? { href: "/drivers", label: "Back to all drivers" } : undefined}
        actions={
          <>
            {data.canManage && (
              <button
                className="primary-action"
                onClick={() => setEditing(selected || true)}
                aria-label={selected ? "Edit profile" : "Add driver"}
              >
                <Plus size={16} />
                <span className="action-label">
                  {selected ? "Edit profile" : "Add driver"}
                </span>
              </button>
            )}
          </>
        }
      />
      {detail ? (
        selected ? (
          <div className="content-grid">
            <div className="content-main">
            <section className="panel">
              <div className="profile-banner">
                <DriverAvatar name={selected.fullName} photoUrl={selected.photoUrl} />
                <div>
                  <h2>{selected.fullName}</h2>
                  <p className="muted">Driver profile</p>
                  <Status value={selected.status} />
                </div>
              </div>
              {data.canManage && (!selected.photoUrl || !selected.kraPin) && (
                <p className="inline-notice profile-missing">
                  Still needed:{" "}
                  {[!selected.photoUrl && "photo", !selected.kraPin && "KRA PIN"].filter(Boolean).join(" and ")}.{" "}
                  <button type="button" className="text-action" onClick={() => setEditing(selected)}>
                    Add now
                  </button>
                </p>
              )}
              <dl className="review-grid">
                {[
                  ["Phone", selected.phone],
                  ["Email", selected.email],
                  ["KRA PIN", selected.kraPin],
                  ["Licence number", selected.licenseNumber],
                  ["Licence class", selected.licenseClass],
                  ["Licence expiry", date(selected.licenseExpiry)],
                  ["Emergency contact", selected.emergencyName],
                  ["Emergency phone", selected.emergencyPhone],
                ].map(([title, value]) => (
                  <div key={title}>
                    <dt>{title}</dt>
                    <dd>{value || "Not provided"}</dd>
                  </div>
                ))}
              </dl>
              {selected.notes && (
                <>
                  <hr className="section-rule" />
                  <h3>Notes</h3>
                  <p style={{ whiteSpace: "pre-wrap" }}>{selected.notes}</p>
                </>
              )}
            </section>
            <DriverHealth
              key={selected.updatedAt}
              id={selected.id}
              canManage={data.canManage}
              onEdit={() => setEditing(selected)}
            />
            </div>
            <aside>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Vehicle assignment</h2>
                </div>
                {selected.assignedTruck ? (
                  <>
                    <VehicleArt type={selected.assignedTruck.vehicleType} size="md" />
                    <h3>
                      <span className="plate">{selected.assignedTruck.registration}</span>
                    </h3>
                    <p className="muted">
                      {selected.assignedTruck.make}{" "}
                      {selected.assignedTruck.model}
                    </p>
                    <Link
                      className="secondary-action"
                      style={{ marginTop: 20 }}
                      href={"/vehicles?record=" + selected.assignedTruck.id}
                    >
                      View vehicle
                      <ArrowUpRight size={15} />
                    </Link>
                  </>
                ) : (
                  <Empty
                    title="No vehicle assigned"
                    text="A fleet manager can assign a vehicle from Edit profile."
                  />
                )}
              </section>
            </aside>
          </div>
        ) : (
          <Empty
            title="Driver profile unavailable"
            text="This profile was removed or is outside your account permissions."
          />
        )
      ) : (
        <>
          <div className="page-toolbar">
            <label className="search-box driver-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Search drivers</span>
              <input
                placeholder="Search name, licence or vehicle…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              className="filter-select"
              aria-label="Filter duty status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              {["AVAILABLE", "ON_DUTY", "OFF_DUTY", "INACTIVE"].map((s) => (
                <option value={s} key={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </div>
          {drivers.length ? (
            <div className="driver-grid">
              {drivers.map((d) => (
                <Link
                  className="panel driver-card"
                  href={"/drivers/" + d.id}
                  key={d.id}
                >
                  <div className="driver-card-top">
                    <DriverAvatar name={d.fullName} photoUrl={d.photoUrl} />
                    <Status value={d.status} />
                  </div>
                  <h2>{d.fullName}</h2>
                  <p className="driver-phone">
                    <Phone size={12} aria-hidden="true" />
                    {d.phone}
                  </p>
                  <LicenceLine driver={d} />
                  {pointsOf(d.id).map((f) => (
                    <p className="driver-point" key={f.title}>
                      <Status value={f.level} text={f.title} />
                    </p>
                  ))}
                  <footer>
                    {d.assignedTruck ? (
                      <span className="with-art">
                        <VehicleArt type={d.assignedTruck.vehicleType} />
                        <span className="plate">{d.assignedTruck.registration}</span>
                      </span>
                    ) : (
                      <span>No vehicle assigned</span>
                    )}
                    <ArrowUpRight size={16} />
                  </footer>
                </Link>
              ))}
              {data.canManage && drivers.length < 4 && !query && status === "all" && (
                <button
                  type="button"
                  className="driver-card driver-card-add"
                  onClick={() => setEditing(true)}
                >
                  <span className="driver-avatar" aria-hidden="true">
                    <Plus size={20} />
                  </span>
                  <strong>Add a driver</strong>
                  <small>Photo, contacts, licence and the vehicle they drive</small>
                </button>
              )}
            </div>
          ) : (
            <section className="panel">
              <Empty
                title={
                  query || status !== "all"
                    ? "No matching drivers"
                    : "No driver profiles yet"
                }
                text={
                  data.canManage
                    ? "Add a driver to manage contact details, licences and vehicle assignments."
                    : "Ask your fleet manager to link your driver profile to your account."
                }
              />
            </section>
          )}
        </>
      )}
      <FormDialog
        open={!!editing}
        onClose={() => setEditing(null)}
        busy={busy}
        noun={editing !== true && editing ? "change" : "driver"}
        title={editing !== true && editing ? "Edit driver profile" : "Add a driver"}
        description="Keep your team’s details accurate and ready for the road."
      >
        {(markDirty) =>
          editing && (
            <DriverEditor
              driver={editing === true ? undefined : editing}
              accounts={data.accounts || []}
              onBusy={setBusy}
              onDirtyChange={markDirty}
              onSaved={() => {
                setEditing(null);
                reload();
              }}
            />
          )
        }
      </FormDialog>
    </>
  );
}
