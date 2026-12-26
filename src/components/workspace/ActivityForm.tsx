"use client";
import { useEffect, useRef, useState } from "react";
import {
  DOCUMENT_LABELS,
  REQUIRED_DOCUMENTS,
  type RequiredDocument,
} from "@/lib/compliance";
import Link from "next/link";
import { Stepper } from "./Stepper";
import {
  Loader2,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Check,
  Paperclip,
  Camera,
  X,
} from "lucide-react";
import { compressImage } from "@/lib/compress-image";
import type { EntryCheck } from "@/lib/entry-checks";
import { WORK_AREAS, workAreaKeys, workAreaNames, type WorkArea } from "@/lib/work-areas";
import {
  useData,
  Loading,
  Failure,
  Empty,
  money,
  type RecordRow,
} from "./shared";
type Kind = "fuel" | "maintenance" | "compliance";
type Field = {
  name: string;
  title: string;
  type?: string;
  required?: boolean;
  options?: [string, string][];
  min?: number | string;
  max?: number | string;
  step?: number;
  hint?: string;
  suggestions?: string[];
};
type FuelOptions = {
  ownFuelTank: boolean;
  stations: string[];
  drivers: {
    id: string;
    fullName: string;
    assignments: { truckId: string; startedAt: string; endedAt: string | null }[];
  }[];
};
// The review step reads like the record will: dates in words, figures grouped, money in KSh.
const reviewValue = (f: Field, value: string) => {
  if (f.type === "date")
    return new Date(value + "T00:00:00+03:00").toLocaleDateString("en-KE", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Africa/Nairobi",
    });
  if (f.type === "datetime-local")
    return new Date(value).toLocaleString("en-KE", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  if (f.type === "number")
    return f.title.includes("KSh")
      ? money(Number(value))
      : Number(value).toLocaleString("en-KE", { maximumFractionDigits: 2 });
  return value;
};
const nowLocal = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
export function ActivityForm({
  kind,
  onSuccess,
  onBusyChange,
  initialVehicle,
  initialDocumentType,
  onDirtyChange,
}: {
  kind: Kind;
  onSuccess: () => void;
  onBusyChange?: (v: boolean) => void;
  initialVehicle?: string;
  initialDocumentType?: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const {
    data,
    error: loadError,
    loading,
    reload,
  } = useData<{ trucks: RecordRow[] }>("/api/trucks");
  const choices = useData<FuelOptions>(kind === "fuel" ? "/api/fuel/options" : null);
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null),
    [checks, setChecks] = useState<EntryCheck[]>([]),
    [checking, setChecking] = useState(false),
    [checked, setChecked] = useState(false),
    [note, setNote] = useState(""),
    [touched, setTouched] = useState(false),
    [stage, setStage] = useState(""),
    [full, setFull] = useState(false),
    [file, setFile] = useState<File | null>(null),
    [preparing, setPreparing] = useState(false);
  const asked = useRef(0);
  const uploaded = useRef<{ file: File; url: string } | null>(null);
  // Photos are shrunk on the device before they are kept, so the upload is small on mobile data.
  const pickFile = async (input: HTMLInputElement) => {
    const picked = input.files?.[0] || null;
    input.value = "";
    if (!picked) return;
    setPreparing(true);
    setFile(await compressImage(picked));
    setPreparing(false);
  };
  const [values, setValues] = useState<Record<string, string>>({
    truckId: initialVehicle || "",
    when: kind === "fuel" ? nowLocal() : nowLocal().slice(0, 10),
    serviceType: "SERVICE",
    category: "PREVENTIVE",
    type: initialDocumentType || "",
    cost: "0",
    source: "STATION",
  });
  const [areas, setAreas] = useState<WorkArea[]>([]);
  const [pickedDriver, setPickedDriver] = useState(false);
  const [parts, setParts] = useState<
    Array<{ name: string; quantity: string; price: string }>
  >([]);
  const selected = data?.trucks.find((t) => t.id === values.truckId);
  const people = choices.data?.drivers;
  const ownTank = values.source === "OWN_TANK";
  const km = (n?: number | null) => Number(n || 0).toLocaleString("en-KE") + " km";
  // A receipt found late belongs before a fill-up already recorded, so today's odometer is no guide.
  const filledAt = new Date(values.when);
  const late = kind === "fuel" && !!selected?.lastFillAt && filledAt < new Date(selected.lastFillAt);
  const beforeAdded = kind === "fuel" && !!selected?.createdAt && filledAt < new Date(selected.createdAt);
  const lowest = late || beforeAdded ? 0 : Number(selected?.currentMileage || 0);
  // Suggest whoever had the vehicle on that day, unless someone has already been chosen.
  useEffect(() => {
    if (!people || pickedDriver) return;
    const on = new Date(values.when);
    const had = people.filter((d) =>
      d.assignments.some(
        (a) =>
          a.truckId === values.truckId &&
          new Date(a.startedAt).setHours(0, 0, 0, 0) <= on.getTime() &&
          (!a.endedAt || on <= new Date(a.endedAt)),
      ),
    );
    setValues((v) => ({ ...v, driver: had.length === 1 ? had[0].id : "" }));
  }, [people, pickedDriver, values.truckId, values.when]);
  // Only the documents this vehicle type requires can be recorded against it.
  const documentTypes = REQUIRED_DOCUMENTS[selected?.vehicleType || "TRUCK"];
  useEffect(() => {
    if (kind === "compliance" && !documentTypes.includes(values.type as RequiredDocument))
      setValues((v) => ({ ...v, type: documentTypes[0] }));
  }, [kind, documentTypes, values.type]);
  const steps =
    kind === "fuel"
      ? ["Fill-up details", "Fuel & cost", "Review & save"]
      : kind === "maintenance"
        ? ["Service details", "Provider & parts", "Review & save"]
        : ["Certificate", "Validity & cost", "Review & save"];
  const basics: Field[] = [
    {
      name: "truckId",
      title: "Vehicle",
      required: true,
      options: [
        ["", "Select a vehicle"],
        // Fuel can only be recorded for a vehicle on the road; services and papers for any.
        ...(data?.trucks || [])
          .filter((t) => kind !== "fuel" || !t.status || t.status === "ACTIVE")
          .map(
          (t) =>
            [t.id, t.registration + " · " + t.make + " " + t.model] as [
              string,
              string,
            ],
        ),
      ],
    },
    ...((kind === "fuel"
      ? [
          {
            name: "when",
            title: "Fill-up date & time",
            type: "datetime-local",
            required: true,
            max: nowLocal(),
          },
          {
            name: "odometer",
            title: "Odometer · km",
            type: "number",
            required: true,
            min: lowest,
            max: 2147483647,
            step: 1,
          },
          ...(people?.length
            ? [
                {
                  name: "driver",
                  title: "Driver",
                  required: true,
                  options: [
                    ["", "Who was driving?"],
                    ...people.map((d) => [d.id, d.fullName]),
                    ["none", "Not known"],
                  ],
                },
              ]
            : []),
        ]
      : kind === "maintenance"
        ? [
            {
              name: "when",
              title: "Service date",
              type: "date",
              required: true,
              max: nowLocal().slice(0, 10),
            },
            {
              name: "serviceType",
              title: "Service type",
              required: true,
              options: [
                ["SERVICE", "Routine service"],
                ["MAINTENANCE", "Maintenance / repair"],
              ],
            },
            {
              name: "category",
              title: "Category",
              required: true,
              options: [
                ["PREVENTIVE", "Preventive"],
                ["CORRECTIVE", "Corrective"],
                ["EMERGENCY", "Emergency"],
              ],
            },
            {
              name: "description",
              title: "Work completed",
              type: "textarea",
              required: true,
            },
          ]
        : [
            {
              name: "type",
              title: "Document type",
              required: true,
              options: documentTypes.map((t) => [t, DOCUMENT_LABELS[t]]),
            },
            {
              name: "certificate",
              title: "Certificate number",
              required: true,
            },
            { name: "authority", title: "Issuing authority", required: true },
          ]) as Field[]),
  ];
  const details: Field[] =
    kind === "fuel"
      ? [
          // Asked only of fleets that have said they keep fuel of their own.
          ...(choices.data?.ownFuelTank
            ? [
                {
                  name: "source",
                  title: "Filled from",
                  required: true,
                  options: [
                    ["STATION", "Filling station"],
                    ["OWN_TANK", "Our own tank"],
                  ] as [string, string][],
                },
              ]
            : []),
          {
            name: "litres",
            title: "Litres dispensed",
            type: "number",
            min: 0.01,
            max: 2000,
            step: 0.01,
            required: true,
          },
          {
            name: "rate",
            title: ownTank ? "Cost per litre · KSh" : "Price per litre · KSh",
            type: "number",
            min: 0,
            max: 1000,
            step: 0.01,
            required: true,
          },
          ownTank
            ? { name: "attendant", title: "Issued by" }
            : { name: "station", title: "Filling station", suggestions: choices.data?.stations },
          { name: "receipt", title: ownTank ? "Voucher number" : "Receipt number" },
          { name: "route", title: "Route" },
        ]
      : kind === "maintenance"
        ? [
            { name: "vendor", title: "Service provider", required: true },
            {
              name: "labor",
              title: "Labour cost · KSh",
              type: "number",
              min: 0,
              max: 100000000,
              step: 0.01,
              required: true,
            },
            { name: "location", title: "Provider location" },
            { name: "technician", title: "Technician" },
            {
              name: "odometer",
              title: "Odometer at service · km",
              type: "number",
              min: 0,
              max: 2147483647,
              step: 1,
              hint: "Needed for reminders by distance.",
            },
            {
              name: "nextService",
              title: "Next service date",
              type: "date",
              min: values.when,
            },
            {
              name: "nextServiceKm",
              title: "Next service odometer · km",
              type: "number",
              min: 0,
              max: 2147483647,
              step: 1,
              hint:
                values.serviceType === "SERVICE" && selected?.serviceIntervalKm
                  ? `Leave blank to use this vehicle's ${km(selected.serviceIntervalKm)} interval${values.odometer ? " (" + km(Number(values.odometer) + selected.serviceIntervalKm) + ")" : ""}.`
                  : "The reminder comes at the date or the odometer, whichever is first.",
            },
          ]
        : [
            {
              name: "issued",
              title: "Issue date",
              type: "date",
              required: true,
              max: nowLocal().slice(0, 10),
            },
            {
              name: "expires",
              title: "Expiry date",
              type: "date",
              required: true,
              min: values.issued,
            },
            {
              name: "cost",
              title: "Certificate cost · KSh",
              type: "number",
              required: true,
              min: 0,
              step: 0.01,
            },
            { name: "notes", title: "Notes", type: "textarea" },
          ];
  const total =
    kind === "fuel"
      ? Number(values.litres || 0) * Number(values.rate || 0)
      : kind === "maintenance"
        ? Number(values.labor || 0) +
          parts.reduce((n, p) => n + Number(p.quantity) * Number(p.price), 0)
        : Number(values.cost || 0);
  const change = (name: string, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setError("");
    setFieldError((e) => (e?.field === name ? null : e));
    setChecked(false);
    if (!touched) {
      setTouched(true);
      onDirtyChange?.(true);
    }
  };
  const required: Record<string, string> = {
    truckId: "Choose the vehicle.",
    odometer: "Enter the odometer reading in km.",
    litres: "Enter how many litres were dispensed.",
    rate: "Enter the price per litre.",
    driver: "Choose who was driving, or Not known.",
    vendor: "Enter who did the work.",
    description: "Describe the work that was done.",
    certificate: "Enter the certificate number.",
    authority: "Enter who issued the document.",
    issued: "Enter the issue date.",
    expires: "Enter the expiry date.",
  };
  function validate(
    fields: Field[],
    values: Record<string, string>,
  ): { field: string; message: string } | null {
    const at = (field: string, message: string) => ({ field, message });
    for (const f of fields) {
      const v = values[f.name] || "";
      if (f.required && !v.trim())
        return at(f.name, required[f.name] || "Enter " + f.title.toLowerCase() + ".");
      if (!v || f.type !== "number") continue;
      const n = Number(v);
      if (!Number.isFinite(n)) return at(f.name, f.title + " must be a number.");
      if (kind === "fuel" && f.name === "odometer" && n < lowest)
        return at(
          f.name,
          `Enter at least ${km(lowest)}. That is the last recorded reading for this vehicle.`,
        );
      if (f.step === 1 && !Number.isInteger(n)) return at(f.name, f.title + " must be a whole number.");
      if (n < Number(f.min ?? 0))
        return at(f.name, f.title + " must be at least " + Number(f.min ?? 0).toLocaleString("en-KE") + ".");
      if (n > Number(f.max ?? Number.MAX_VALUE))
        return at(f.name, f.title + " looks too large. Check the figure.");
    }
    for (const f of fields)
      if (
        values[f.name] &&
        f.max &&
        ["date", "datetime-local"].includes(f.type || "") &&
        values[f.name] > String(f.max)
      )
        return at(f.name, f.title + " cannot be in the future.");
    const names = fields.map((f) => f.name);
    if (kind === "maintenance" && names.includes("description") && values.description && values.description.trim().length < 10)
      return at("description", "Describe the work in at least 10 characters.");
    if (kind === "compliance" && names.includes("expires") && values.expires && values.expires <= values.issued)
      return at("expires", "Expiry must be after the issue date.");
    if (kind === "maintenance" && names.includes("nextService") && values.nextService && values.nextService <= values.when)
      return at("nextService", "The next service must be after this service.");
    if (kind === "maintenance" && names.includes("nextServiceKm") && values.nextServiceKm && values.odometer && Number(values.nextServiceKm) <= Number(values.odometer))
      return at("nextServiceKm", "This must be higher than the odometer at this service.");
    if (kind === "maintenance" && names.includes("category") && !areas.length)
      return at("areas", "Choose what was worked on.");
    if (
      step >= 1 &&
      kind === "maintenance" &&
      parts.some(
        (p) =>
          !p.name.trim() ||
          !Number.isInteger(Number(p.quantity)) ||
          Number(p.quantity) < 1 ||
          p.price === "" ||
          Number(p.price) < 0,
      )
    )
      return at("parts", "Complete every part name, whole quantity and unit cost.");
    return null;
  }
  function entry(v: Record<string, string>, url: string | null) {
    const asDate = (s: string) => new Date(s + "T00:00:00+03:00").toISOString();
    return kind === "fuel"
        ? {
            truckId: v.truckId,
            date: new Date(v.when).toISOString(),
            liters: Number(v.litres),
            costPerLiter: Number(v.rate),
            odometerReading: Number(v.odometer),
            fullTank: full,
            route: v.route || null,
            source: v.source,
            stationName: ownTank ? null : v.station || null,
            attendantName: ownTank ? v.attendant || null : null,
            driverId: v.driver && v.driver !== "none" ? v.driver : null,
            receiptNumber: v.receipt || null,
            receiptUrl: url,
          }
        : kind === "maintenance"
          ? {
              truckId: v.truckId,
              serviceDate: asDate(v.when),
              serviceType: v.serviceType,
              maintenanceCategory: v.category,
              description: v.description,
              laborCost: Number(v.labor),
              vendorName: v.vendor,
              vendorLocation: v.location || null,
              technicianName: v.technician || null,
              mileageAtService: v.odometer ? Number(v.odometer) : null,
              nextServiceDue: v.nextService ? asDate(v.nextService) : null,
              nextServiceMileage: v.nextServiceKm ? Number(v.nextServiceKm) : null,
              workAreas: areas,
              receiptUrl: url,
              spareParts: parts.map((p) => ({
                name: p.name,
                quantity: Number(p.quantity),
                unitPrice: Number(p.price),
                totalPrice: Number(p.quantity) * Number(p.price),
              })),
            }
          : {
              truckId: v.truckId,
              documentType: v.type,
              certificateNumber: v.certificate,
              issueDate: asDate(v.issued),
              expiryDate: asDate(v.expires),
              cost: Number(v.cost),
              issuingAuthority: v.authority,
              notes: v.notes || null,
              documentUrl: url,
            };
  }
  // Asks the server what looks unlikely, so it can be put right before saving. If the connection
  // drops here, saving asks again.
  async function check(v: Record<string, string>) {
    setChecks([]);
    setChecked(false);
    if (kind === "compliance") return;
    const turn = ++asked.current;
    setChecking(true);
    try {
      const res = await fetch("/api/" + kind + "?check=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry(v, null)),
      });
      const result = await res.json();
      if (turn !== asked.current) return;
      if (res.ok) setChecks(result.checks);
      else setError(result.error || "");
    } catch {
      // Saving runs the same checks.
    } finally {
      if (turn === asked.current) setChecking(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const submitted = new FormData(e.currentTarget as HTMLFormElement);
    const nextValues = { ...values };
    for (const field of step === 0 ? basics : step === 1 ? details : []) {
      const value = submitted.get(field.name);
      if (typeof value === "string") nextValues[field.name] = value;
    }
    setValues(nextValues);
    const problem = validate(
      step === 0 ? basics : step === 1 ? details : [...basics, ...details],
      nextValues,
    );
    if (problem) {
      // Show the step that holds the problem and put focus on the field.
      const onBasics = problem.field === "areas" || basics.some((b) => b.name === problem.field);
      if (step === 2) setStep(onBasics ? 0 : 1);
      if (problem.field === "parts") {
        setError(problem.message);
        return;
      }
      setFieldError(problem);
      setError("");
      window.setTimeout(() => document.getElementById("activity-" + problem.field)?.focus(), 50);
      return;
    }
    if (step === 2 && checks.length && !checked) {
      setError("Confirm the figures flagged above before saving.");
      return;
    }
    if (step < 2) {
      setStep(step + 1);
      setError("");
      if (step === 1) void check(nextValues);
      return;
    }
    if (file && file.size > 10 * 1024 * 1024) {
      setError("Choose a file smaller than 10 MB.");
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    try {
      let url: string | null = null;
      // Kept between tries, so a photo is never sent twice on a slow connection.
      if (file && uploaded.current?.file === file) url = uploaded.current.url;
      else if (file) {
        setStage("Uploading attachment…");
        const body = new FormData();
        body.set("file", file);
        body.set("type", kind);
        const res = await fetch("/api/upload", { method: "POST", body });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error);
        url = result.url as string;
        uploaded.current = { file, url };
      }
      const body = {
        ...entry(nextValues, url),
        ...(kind === "compliance" ? {} : { confirmed: checked ? checks.map((c) => c.code) : [], note: note.trim() || null }),
      };
      setStage("Saving record…");
      const res = await fetch("/api/" + kind, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      if (res.status === 422 && result.checks) {
        setChecks(result.checks);
        setChecked(false);
      }
      if (!res.ok)
        throw new Error(result.error || "Could not save this record.");
      onSuccess();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Connection lost. Check your records before retrying.",
      );
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  function field(f: Field) {
    const common = {
      id: "activity-" + f.name,
      name: f.name,
      value: values[f.name] || "",
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => {
        if (f.name === "driver") setPickedDriver(true);
        change(f.name, e.target.value);
      },
      required: f.required,
      disabled: busy,
      "aria-invalid": fieldError?.field === f.name || undefined,
      "aria-describedby": fieldError?.field === f.name ? "activity-" + f.name + "-error" : f.hint ? "activity-" + f.name + "-hint" : undefined,
    };
    return (
      <div
        className={"field " + (f.type === "textarea" ? "field-wide" : "")}
        key={f.name}
      >
        <label htmlFor={common.id}>
          {f.title}
          {!f.required && <span className="muted"> · optional</span>}
        </label>
        {f.options ? (
          <select {...common}>
            {f.options.map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        ) : f.type === "textarea" ? (
          <textarea {...common} maxLength={5000} />
        ) : (
          <input
            {...common}
            type={f.type || "text"}
            min={f.min}
            max={f.max}
            step={f.step}
            maxLength={200}
            list={f.suggestions?.length ? common.id + "-list" : undefined}
          />
        )}
        {!!f.suggestions?.length && (
          <datalist id={common.id + "-list"}>
            {f.suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
        {f.hint && fieldError?.field !== f.name && <small id={"activity-" + f.name + "-hint"}>{f.hint}</small>}
        {fieldError?.field === f.name && (
          <small className="field-error" id={"activity-" + f.name + "-error"}>
            {fieldError.message}
          </small>
        )}
      </div>
    );
  }
  if (loading || choices.loading) return <Loading />;
  if (loadError) return <Failure error={loadError} retry={reload} />;
  if (choices.error) return <Failure error={choices.error} retry={choices.reload} />;
  if (!data?.trucks.length)
    return (
      <Empty
        title="Add a vehicle first"
        text="A fleet manager needs to add a vehicle before activity can be recorded."
      >
        <Link href="/vehicles" className="secondary-action">
          View vehicles
        </Link>
      </Empty>
    );
  return (
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <Stepper
        steps={steps}
        current={step}
        onStep={busy ? undefined : (i) => setStep(i)}
      />
      <div className="wizard-body" key={step}>
        {step === 0 ? (
          <>
            <div className="details-grid">{basics.map(field)}</div>
            {kind === "maintenance" && (
              <fieldset
                className="field choice-field"
                disabled={busy}
                aria-describedby={fieldError?.field === "areas" ? "activity-areas-error" : undefined}
              >
                <legend>What was worked on?</legend>
                <div className="area-grid">
                  {workAreaKeys.map((a, i) => (
                    <label className="area-choice" key={a}>
                      <input
                        id={i ? undefined : "activity-areas"}
                        type="checkbox"
                        checked={areas.includes(a)}
                        onChange={(e) => {
                          setAreas(e.target.checked ? [...areas, a] : areas.filter((x) => x !== a));
                          change("areas", "");
                        }}
                      />
                      {WORK_AREAS[a]}
                    </label>
                  ))}
                </div>
                {fieldError?.field === "areas" && (
                  <small className="field-error" id="activity-areas-error">
                    {fieldError.message}
                  </small>
                )}
              </fieldset>
            )}
            {kind === "fuel" && selected && (
              <div className="inline-notice">
                {late
                  ? `A later fill-up, on ${reviewValue({ name: "", title: "", type: "date" }, new Date(new Date(selected.lastFillAt!).getTime() + 3 * 3600000).toISOString().slice(0, 10))}, is already recorded. This one will be placed before it and fuel economy worked out again.`
                  : beforeAdded
                    ? `This is before the vehicle was added at ${km(selected.startingMileage)}, so a lower odometer is expected.`
                    : `Last recorded odometer: ${km(selected.currentMileage)}.`}
              </div>
            )}
          </>
        ) : step === 1 ? (
          <>
            <div className="details-grid">{details.map(field)}</div>
            {kind === "fuel" && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={full}
                  onChange={(e) => setFull(e.target.checked)}
                />
                <span>
                  <strong>Filled to a full tank</strong>
                  <small>
                    Use full-to-full fills to measure fuel efficiency
                    accurately.
                  </small>
                </span>
              </label>
            )}
            {kind === "maintenance" && (
              <>
                <div className="panel-heading">
                  <h3>Parts & materials</h3>
                  <button
                    type="button"
                    className="secondary-action"
                    onClick={() =>
                      setParts([
                        ...parts,
                        { name: "", quantity: "1", price: "" },
                      ])
                    }
                  >
                    <Plus size={15} />
                    Add part
                  </button>
                </div>
                {parts.map((p, i) => (
                  <div className="part-row" key={i}>
                    <input
                      aria-label={"Part " + (i + 1) + " name"}
                      placeholder="Part name"
                      value={p.name}
                      onChange={(e) =>
                        setParts(
                          parts.map((v, j) =>
                            j === i ? { ...v, name: e.target.value } : v,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label={"Part " + (i + 1) + " quantity"}
                      type="number"
                      min={1}
                      step={1}
                      value={p.quantity}
                      onChange={(e) =>
                        setParts(
                          parts.map((v, j) =>
                            j === i ? { ...v, quantity: e.target.value } : v,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label={"Part " + (i + 1) + " unit cost"}
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="Unit cost"
                      value={p.price}
                      onChange={(e) =>
                        setParts(
                          parts.map((v, j) =>
                            j === i ? { ...v, price: e.target.value } : v,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="icon-action"
                      aria-label={"Remove part " + (i + 1)}
                      onClick={() => setParts(parts.filter((_, j) => j !== i))}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <div className="review-heading">
              <span className="detail-icon">
                <Check size={20} />
              </span>
              <div>
                <h3>Ready to save</h3>
                <p className="muted small">
                  Check the details before adding this to fleet history.
                </p>
              </div>
            </div>
            <dl className="review-grid">
              {[...basics, ...details]
                .filter((f) => values[f.name])
                .map((f) => (
                  <div key={f.name}>
                    <dt>{f.title}</dt>
                    <dd>
                      {f.name === "truckId"
                        ? selected?.registration
                        : f.options
                          ? f.options.find(([v]) => v === values[f.name])?.[1]
                          : reviewValue(f, values[f.name])}
                    </dd>
                  </div>
                ))}
              {areas.length > 0 && (
                <div>
                  <dt>Worked on</dt>
                  <dd>{workAreaNames(areas)}</dd>
                </div>
              )}
            </dl>
            {parts.length > 0 && (
              <p className="small">
                {parts.length} parts ·{" "}
                {money(total - Number(values.labor || 0))}
              </p>
            )}
            <div className="attachment-field">
              <span className="attachment-title" id="attachment-title">
                <Paperclip size={16} aria-hidden="true" />
                {kind === "fuel" ? "Receipt" : kind === "compliance" ? "Document copy" : "Invoice or job card"}{" "}
                · optional
              </span>
              {file ? (
                <div className="attachment-chosen">
                  <span>
                    <strong>{file.name}</strong>
                    <small>{(file.size / 1024 / 1024).toFixed(1)} MB</small>
                  </span>
                  <button
                    type="button"
                    className="icon-action"
                    aria-label={"Remove " + file.name}
                    disabled={busy}
                    onClick={() => setFile(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <div className="attachment-actions" role="group" aria-labelledby="attachment-title">
                  {/* Opens the rear camera on phones; hidden where there is no touch screen. */}
                  <label className="secondary-action attachment-camera">
                    <Camera size={16} aria-hidden="true" />
                    Take photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      disabled={busy || preparing}
                      onChange={(e) => pickFile(e.currentTarget)}
                    />
                  </label>
                  <label className="secondary-action">
                    <Paperclip size={16} aria-hidden="true" />
                    Choose file
                    <input
                      id="activity-file"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,image/jpeg,image/png"
                      className="sr-only"
                      disabled={busy || preparing}
                      onChange={(e) => pickFile(e.currentTarget)}
                    />
                  </label>
                </div>
              )}
              <small aria-live="polite">
                {preparing
                  ? "Preparing photo…"
                  : "Photo, PDF or Word · up to 10 MB. Photos are reduced before upload."}
              </small>
            </div>
            <div className="cost-summary">
              <span>Total recorded cost</span>
              <strong>{money(total)}</strong>
            </div>
            <p className="muted small" role="status">
              {checking ? "Checking the figures…" : ""}
            </p>
            {checks.length > 0 && (
              <div className="plausibility" role="group" aria-labelledby="plausibility-title">
                <strong id="plausibility-title">Check these figures before saving</strong>
                <ul>
                  {checks.map((c) => (
                    <li key={c.code}>{c.message}</li>
                  ))}
                </ul>
                <label className="plausibility-confirm">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={busy}
                    onChange={(e) => {
                      setChecked(e.target.checked);
                      setError("");
                    }}
                  />
                  The figures are correct
                </label>
                {checked && (
                  <div className="field">
                    <label htmlFor="activity-note">
                      Why is this right?<span className="muted"> · optional</span>
                    </label>
                    <input
                      id="activity-note"
                      value={note}
                      maxLength={500}
                      disabled={busy}
                      placeholder="e.g. Filled two jerrycans for the generator"
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>
                )}
                <small>A fleet manager will see this entry on the review list.</small>
              </div>
            )}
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
            onClick={() => {
              setStep(step - 1);
              setError("");
            }}
          >
            <ArrowLeft size={15} />
            Back
          </button>
        ) : (
          <span />
        )}
        <div>
          <button type="submit" className="primary-action" disabled={busy || preparing}>
            {busy ? (
              <Loader2 className="spin" size={16} />
            ) : step === 2 ? (
              <Check size={16} />
            ) : (
              <ArrowRight size={16} />
            )}{" "}
            {busy
              ? stage
              : step === 2
                ? "Save " + (kind === "compliance" ? "document" : "record")
                : "Continue"}
          </button>
        </div>
      </div>
    </form>
  );
}
