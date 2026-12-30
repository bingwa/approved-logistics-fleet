"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Plus, Trash2 } from "lucide-react";
import { TRIP_COSTS, ksh, nairobiDay, tripPrice, tripSchema, tripUpdateSchema } from "@/lib/income";
import type { TripRow } from "@/lib/trips";
import { EntryField, EntryFooter, Refused, entryId, focusField, numeric, send, type Problem, type Values } from "./EntryField";
import { Empty, Failure, Loading, useData } from "./shared";
import { Stepper } from "./Stepper";

type Options = {
  trucks: { id: string; registration: string; make: string; model: string }[];
  drivers: { id: string; fullName: string; assignments: { truckId: string; startedAt: string; endedAt: string | null }[] }[];
  customers: string[];
  places: string[];
  cargo: string[];
  routes: { origin: string; destination: string; distanceKm: number }[];
};
const firstStep = ["truckId", "startedOn", "driverId", "customer", "origin", "destination", "distanceKm"];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const show = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function TripForm({
  trip,
  delivering = false,
  manager,
  onSuccess,
  onBusyChange,
  onDirtyChange,
}: {
  // The trip being changed; none when it is a new one.
  trip?: TripRow;
  // Opens at the delivery details, with today filled in.
  delivering?: boolean;
  manager: boolean;
  onSuccess: () => void;
  onBusyChange?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { data, error: loadError, loading, reload } = useData<Options>("/api/trips/options");
  const [id] = useState(entryId);
  const [step, setStep] = useState(delivering ? 1 : 0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [problem, setProblem] = useState<Problem>(null),
    [picked, setPicked] = useState({ driver: !!trip, distance: !!trip }),
    [costs, setCosts] = useState<{ kind: string; amount: string }[]>([]);
  const [values, setValues] = useState<Values>({
    truckId: trip?.truck.id ?? "",
    driverId: trip ? trip.driverId ?? "none" : "",
    startedOn: trip?.startedOn ?? nairobiDay(),
    customer: show(trip?.customer),
    origin: show(trip?.origin),
    destination: show(trip?.destination),
    distanceKm: show(trip?.distanceKm),
    cargo: show(trip?.cargo),
    tonnes: show(trip?.tonnes),
    deliveredOn: trip?.deliveredOn ?? (delivering ? nairobiDay() : ""),
    deliveryNote: show(trip?.deliveryNote),
    priceBasis: trip?.money?.priceBasis ?? "TRIP",
    rate: show(trip?.money?.rate),
    notes: show(trip?.notes),
  });
  const people = data?.drivers;
  // Suggest whoever had the truck that day, unless someone has already been chosen.
  useEffect(() => {
    if (!people || picked.driver) return;
    const had = people.filter((d) =>
      d.assignments.some(
        (a) =>
          a.truckId === values.truckId &&
          nairobiDay(new Date(a.startedAt)) <= values.startedOn &&
          (!a.endedAt || values.startedOn <= nairobiDay(new Date(a.endedAt))),
      ),
    );
    setValues((v) => ({ ...v, driverId: had.length === 1 ? had[0].id : "" }));
  }, [people, picked.driver, values.truckId, values.startedOn]);
  // A route driven before already has its distance.
  useEffect(() => {
    if (picked.distance) return;
    const known = data?.routes.find((r) => same(r.origin, values.origin) && same(r.destination, values.destination));
    setValues((v) => ({ ...v, distanceKm: show(known?.distanceKm) }));
  }, [data, picked.distance, values.origin, values.destination]);

  if (loading) return <Loading />;
  if (loadError || !data) return <Failure error={loadError} retry={reload} />;
  if (!data.trucks.length && !trip)
    return (
      <Empty title="Add a truck first" text="Trips are recorded against a truck. A fleet manager adds trucks under Vehicles.">
        <Link href="/vehicles" className="secondary-action">
          View vehicles
        </Link>
      </Empty>
    );
  const trucks = trip && !data.trucks.some((t) => t.id === trip.truck.id) ? [trip.truck, ...data.trucks] : data.trucks;
  const change = (name: string, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (name === "driverId") setPicked((p) => ({ ...p, driver: true }));
    if (name === "distanceKm") setPicked((p) => ({ ...p, distance: true }));
    setProblem((p) => (p?.field === name ? null : p));
    setError("");
    onDirtyChange?.(true);
  };
  const changeCost = (i: number, next: Partial<{ kind: string; amount: string }>) => {
    setCosts((c) => c.map((v, j) => (j === i ? { ...v, ...next } : v)));
    setError("");
    onDirtyChange?.(true);
  };
  const entry = () => ({
    truckId: values.truckId,
    driverId: values.driverId && values.driverId !== "none" ? values.driverId : null,
    customer: values.customer,
    startedOn: values.startedOn,
    deliveredOn: values.deliveredOn || null,
    origin: values.origin,
    destination: values.destination,
    distanceKm: numeric(values.distanceKm),
    cargo: values.cargo,
    tonnes: numeric(values.tonnes),
    deliveryNote: values.deliveryNote,
    priceBasis: values.priceBasis,
    rate: manager ? numeric(values.rate) : null,
    notes: values.notes,
    ...(trip ? {} : { id, costs: costs.map((c) => ({ kind: c.kind, amount: numeric(c.amount) })) }),
  });
  function stopAt(field: string | null, message: string) {
    if (!field || field === "costs") {
      setError(field === "costs" ? "Choose what each cost was for and enter its amount." : message);
      if (field === "costs") setStep(1);
      return;
    }
    setStep(firstStep.includes(field) ? 0 : 1);
    setProblem({ field, message });
    focusField("trip", field);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const issues = (trip ? tripUpdateSchema : tripSchema).safeParse(entry()).error?.issues ?? [];
    if (data!.drivers.length && !values.driverId)
      issues.push({ code: "custom", path: ["driverId"], message: "Choose who was driving, or Not known.", input: "" });
    const here = issues.find((i) => step === 1 || firstStep.includes(String(i.path[0])));
    if (here) return stopAt(String(here.path[0]), here.message);
    if (step === 0) return setStep(1);
    setBusy(true);
    onBusyChange?.(true);
    try {
      await send(trip ? "/api/trips/" + trip.id : "/api/trips", entry(), trip ? "PUT" : "POST");
      onSuccess();
    } catch (e) {
      if (e instanceof Refused) stopAt(e.field, e.message);
      else setError("This was not saved. Please try again.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  const field = (name: string, title: string, more: Partial<React.ComponentProps<typeof EntryField>> = {}) => (
    <EntryField key={name} form="trip" name={name} title={title} values={values} problem={problem} onChange={change} disabled={busy} {...more} />
  );
  const perTonne = values.priceBasis === "TONNE";
  const price = tripPrice({ priceBasis: perTonne ? "TONNE" : "TRIP", rate: numeric(values.rate), tonnes: numeric(values.tonnes) });
  return (
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <Stepper steps={["The trip", manager ? "Load & price" : "Load & costs"]} current={step} onStep={busy ? undefined : setStep} />
      <div className="wizard-body" key={step}>
        {step === 0 ? (
          <div className="details-grid">
            {field("truckId", "Truck", {
              required: true,
              options: [["", "Select a truck"], ...trucks.map((t) => [t.id, `${t.registration} · ${t.make} ${t.model}`] as [string, string])],
            })}
            {field("startedOn", "Date it left", { required: true, type: "date", max: nairobiDay() })}
            {data.drivers.length > 0 &&
              field("driverId", "Driver", {
                required: true,
                options: [["", "Who was driving?"], ...data.drivers.map((d) => [d.id, d.fullName] as [string, string]), ["none", "Not known"]],
              })}
            {field("customer", "Customer", { suggestions: data.customers, maxLength: 100 })}
            {field("origin", "From", { required: true, suggestions: data.places, maxLength: 100, placeholder: "e.g. Mombasa" })}
            {field("destination", "To", { required: true, suggestions: data.places, maxLength: 100, placeholder: "e.g. Nairobi" })}
            {field("distanceKm", "Distance · km", {
              type: "number", min: 1, max: 5000, step: 1,
              hint: "One way, with the load. Filled in for you once a route is known.",
            })}
          </div>
        ) : (
          <>
            <div className="details-grid">
              {field("cargo", "Load", { suggestions: data.cargo, maxLength: 100, placeholder: "e.g. Cement" })}
              {field("tonnes", "Weight · tonnes", { type: "number", min: 0.01, max: 200, step: 0.01, required: manager && perTonne && !!values.rate })}
              {manager &&
                field("priceBasis", "Price agreed", { required: true, options: [["TRIP", "For the whole trip"], ["TONNE", "Per tonne"]] })}
              {manager &&
                field("rate", perTonne ? "Price per tonne · KSh" : "Price · KSh", {
                  type: "number", min: 0, step: 0.01,
                  hint: perTonne && price !== null
                    ? `Comes to ${ksh(price)} for ${values.tonnes} tonnes.`
                    : "All the customer will pay you. Leave blank if it is not agreed yet.",
                })}
              {field("deliveredOn", "Date delivered", {
                type: "date", min: values.startedOn, max: nairobiDay(), hint: "Leave blank while the truck is on the road.",
              })}
              {field("deliveryNote", "Delivery note number", { maxLength: 60 })}
              {field("notes", "Notes", { type: "textarea", wide: true })}
            </div>
            {!trip && (
              <>
                <div className="panel-heading trip-costs-heading">
                  <div>
                    <h3>Trip costs</h3>
                    <p>Fuel and repairs have their own records. Do not add them here.</p>
                  </div>
                  <button type="button" className="secondary-action" disabled={busy || costs.length >= 20} onClick={() => setCosts([...costs, { kind: "ALLOWANCE", amount: "" }])}>
                    <Plus size={15} aria-hidden="true" />
                    Add cost
                  </button>
                </div>
                {costs.map((c, i) => (
                  <div className="cost-row" key={i}>
                    <select aria-label={`Cost ${i + 1}: what it was for`} value={c.kind} disabled={busy} onChange={(e) => changeCost(i, { kind: e.target.value })}>
                      {Object.entries(TRIP_COSTS).map(([v, t]) => (
                        <option key={v} value={v}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label={`Cost ${i + 1}: amount in KSh`} type="number" inputMode="decimal" min={0} step={0.01} placeholder="Amount · KSh"
                      value={c.amount} disabled={busy} onChange={(e) => changeCost(i, { amount: e.target.value })}
                    />
                    <button type="button" className="icon-action" aria-label={`Remove cost ${i + 1}`} disabled={busy} onClick={() => setCosts(costs.filter((_, j) => j !== i))}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>
      {error && (
        <div role="alert" className="form-feedback error">
          {error}
        </div>
      )}
      <EntryFooter
        busy={busy}
        onBack={step ? () => { setStep(0); setError(""); } : undefined}
        label={step ? (trip ? "Save changes" : "Save trip") : "Continue"}
        icon={step ? <Check size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
      />
    </form>
  );
}
