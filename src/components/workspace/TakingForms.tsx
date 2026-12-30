"use client";
import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { TAKINGS_REASONS, ksh, takingSchema, termsSchema, type TakingState, type TakingsBasis, type TakingsReason, type Terms } from "@/lib/income";
import { EntryField, EntryFooter, Refused, entryId, focusField, numeric, send, type Problem, type Values } from "./EntryField";
import { money } from "./shared";

export type Matatu = {
  id: string;
  registration: string;
  make: string;
  model: string;
  status: string;
  photoUrl: string | null;
  terms: Terms | null;
  suggestedDriverId: string | null;
  lastConductor: string | null;
  taking: {
    id: string;
    worked: boolean;
    basis: TakingsBasis;
    crewBuysFuel: boolean;
    target: number | null;
    amount: number;
    crewPay: number;
    fees: number;
    state: TakingState;
    driverName: string | null;
    conductor: string | null;
    reason: TakingsReason | null;
    note: string | null;
    enteredByName: string | null;
  } | null;
};
type Shared = { onBusyChange?: (busy: boolean) => void; onDirtyChange?: (dirty: boolean) => void };

function useEntry(form: string, first: Values, { onBusyChange, onDirtyChange }: Shared) {
  const [values, setValues] = useState<Values>(first);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [problem, setProblem] = useState<Problem>(null);
  const change = (name: string, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setProblem(null);
    setError("");
    onDirtyChange?.(true);
  };
  const stopAt = (field: string | null, message: string) => {
    if (!field || !document.getElementById(form + "-" + field)) return setError(message);
    setProblem({ field, message });
    focusField(form, field);
  };
  async function save(work: () => Promise<void>) {
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    try {
      await work();
    } catch (e) {
      stopAt(e instanceof Refused ? e.field : null, e instanceof Refused ? e.message : "This was not saved. Please try again.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  return { values, busy, error, problem, change, stopAt, save, setError };
}

// How one matatu hands over its money: asked once, and changed only when the agreement changes.
export function TermsForm({ vehicle, othersUnset, then, onSuccess, ...shared }: Shared & {
  vehicle: Matatu;
  // Other matatus that have no terms yet.
  othersUnset: number;
  // Said on the button when recording follows.
  then: boolean;
  onSuccess: (others: number, terms: Terms) => void;
}) {
  const t = vehicle.terms;
  const { values, busy, error, problem, change, stopAt, save } = useEntry("terms", {
    basis: t?.basis ?? "",
    dailyTarget: t?.dailyTarget ? String(t.dailyTarget) : "",
    // Left for the person to choose: the two are equally common, and a wrong guess makes every profit wrong.
    fuel: t ? (t.crewBuysFuel ? "crew" : "owner") : "",
  }, shared);
  const [forOthers, setForOthers] = useState(false);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const parsed = termsSchema.safeParse({
      truckId: vehicle.id, basis: values.basis, dailyTarget: numeric(values.dailyTarget),
      crewBuysFuel: values.fuel ? values.fuel === "crew" : undefined, forOthers,
    });
    if (!parsed.success) {
      const { path, message } = parsed.error.issues[0];
      return stopAt(path[0] === "crewBuysFuel" ? "fuel" : String(path[0]), message);
    }
    void save(async () => onSuccess((await send("/api/takings/terms", parsed.data, "PUT")).others, parsed.data));
  }
  const field = (name: string, title: string, more: Partial<React.ComponentProps<typeof EntryField>> = {}) => (
    <EntryField form="terms" name={name} title={title} values={values} problem={problem} onChange={change} disabled={busy} required {...more} />
  );
  return (
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <div className="details-grid">
        {field("basis", "What the crew hands over", {
          options: [["", "Choose one"], ["TARGET", "A fixed daily target"], ["ALL", "All the fares"]],
          hint: values.basis === "TARGET" ? "The crew keeps what is left above it." : values.basis === "ALL" ? "You pay the crew out of it." : undefined,
        })}
        {values.basis === "TARGET" && field("dailyTarget", "Daily target · KSh", { type: "number", min: 0, step: 50 })}
        {field("fuel", "Who pays for fuel", {
          options: [["", "Choose one"], ["crew", "The crew, from the fares"], ["owner", "You, the owner"]],
          hint: "Decides whether fuel counts as your cost.",
        })}
      </div>
      {othersUnset > 0 && (
        <label className="check-row">
          <input type="checkbox" checked={forOthers} disabled={busy} onChange={(e) => setForOthers(e.target.checked)} />
          <span>
            <strong>Use this for {othersUnset === 1 ? "the other matatu" : `the other ${othersUnset} matatus`} not set yet</strong>
            <small>You can still change each one on its own.</small>
          </span>
        </label>
      )}
      {t && <p className="muted small">This applies from now on. Days already recorded stay as they were.</p>}
      {error && <div role="alert" className="form-feedback error">{error}</div>}
      <EntryFooter busy={busy} label={then ? "Save and continue" : "Save"} icon={then ? <ArrowRight size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} />
    </form>
  );
}

// What one matatu handed over on one day.
export function TakingForm({ vehicle, day, drivers, hasNext, onSuccess, ...shared }: Shared & {
  vehicle: Matatu & { terms: Terms };
  day: string;
  drivers: { id: string; fullName: string }[];
  // Another matatu is waiting, so entering a stack of them needs no clicking back and forth.
  hasNext: boolean;
  onSuccess: (next: boolean) => void;
}) {
  const { basis, dailyTarget, crewBuysFuel } = vehicle.terms;
  const underTarget = basis === "TARGET";
  const [id] = useState(entryId);
  const { values, busy, error, problem, change, stopAt, save } = useEntry("taking", {
    worked: "yes",
    target: dailyTarget ? String(dailyTarget) : "",
    amount: "", crewPay: "", fees: "",
    driverId: vehicle.suggestedDriverId ?? "",
    conductor: vehicle.lastConductor ?? "",
    reason: "", note: "",
  }, shared);
  const worked = values.worked === "yes";
  const amount = numeric(values.amount), target = numeric(values.target);
  const gap = underTarget && worked && amount !== null && target !== null ? target - amount : 0;
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const next = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "next";
    const body = {
      id, truckId: vehicle.id, day, worked, target, amount,
      crewPay: numeric(values.crewPay), fees: numeric(values.fees),
      driverId: values.driverId, conductor: values.conductor, reason: values.reason || null, note: values.note,
    };
    const issue = takingSchema(basis).safeParse(body).error?.issues[0];
    if (issue) return stopAt(String(issue.path[0]), issue.message);
    void save(async () => {
      await send("/api/takings", body);
      onSuccess(next);
    });
  }
  const field = (name: string, title: string, more: Partial<React.ComponentProps<typeof EntryField>> = {}) => (
    <EntryField form="taking" name={name} title={title} values={values} problem={problem} onChange={change} disabled={busy} {...more} />
  );
  const cash = { type: "number", min: 0, step: 0.01 } as const;
  return (
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <div className="segmented" role="group" aria-label="Did it work that day?">
        {([["yes", "It worked"], ["no", "It did not work"]] as const).map(([value, name]) => (
          <button key={value} type="button" aria-pressed={values.worked === value} disabled={busy} onClick={() => change("worked", value)}>
            {name}
          </button>
        ))}
      </div>
      <div className="details-grid taking-fields">
        {worked && field("amount", "Handed over · KSh", { ...cash, required: true, autoFocus: true })}
        {underTarget && field("target", "Target that day · KSh", { ...cash, required: true, hint: "Change it if this day had a different target." })}
        {worked && !underTarget && field("crewPay", "Paid to the crew · KSh", { ...cash, hint: "Taken out of the fares above." })}
        {worked && !underTarget && field("fees", "Stage, SACCO and parking · KSh", { ...cash, hint: "Taken out of the fares above." })}
        {(!worked || gap > 0) &&
          field("reason", worked ? "Why it was short" : "Why it did not work", {
            required: true, options: [["", "Choose the reason"], ...Object.entries(TAKINGS_REASONS)],
            hint: gap > 0 ? `${ksh(gap)} below the target.` : undefined,
          })}
        {worked && drivers.length > 0 && field("driverId", "Driver", { options: [["", "Not known"], ...drivers.map((d) => [d.id, d.fullName] as [string, string])] })}
        {worked && field("conductor", "Conductor", { maxLength: 100 })}
        {field("note", "Note", { maxLength: 300, required: values.reason === "OTHER" && (!worked || gap > 0) })}
      </div>
      {worked && !underTarget && amount !== null && (numeric(values.crewPay) || numeric(values.fees)) ? (
        <div className="cost-summary">
          <span>Left for you{crewBuysFuel ? "" : ", before fuel"}</span>
          <strong>{money(amount - (numeric(values.crewPay) ?? 0) - (numeric(values.fees) ?? 0))}</strong>
        </div>
      ) : null}
      {error && <div role="alert" className="form-feedback error">{error}</div>}
      <EntryFooter
        busy={busy}
        label="Save"
        icon={<Check size={16} aria-hidden="true" />}
        extra={hasNext && (
          <button type="submit" value="next" className="secondary-action" disabled={busy}>
            Save and next
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      />
    </form>
  );
}
