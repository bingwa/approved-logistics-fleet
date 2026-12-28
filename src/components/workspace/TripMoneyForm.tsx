"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { PAYMENT_METHODS, TRIP_COSTS, ksh, nairobiDay, tripCostSchema, tripPaymentSchema } from "@/lib/income";
import type { TripRow } from "@/lib/trips";
import { EntryField, EntryFooter, Refused, entryId, focusField, numeric, send, type Problem, type Values } from "./EntryField";

// A payment from the customer, or a cost of the trip, added to a trip already recorded.
export function TripMoneyForm({
  kind,
  trip,
  onSuccess,
  onBusyChange,
  onDirtyChange,
}: {
  kind: "payment" | "cost";
  trip: TripRow;
  onSuccess: () => void;
  onBusyChange?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const payment = kind === "payment";
  const left = trip.money?.left ?? null;
  const [id] = useState(entryId);
  const [values, setValues] = useState<Values>(
    // Most customers pay a trip at once, so the full amount is offered first.
    payment ? { amount: left ? String(left) : "", paidOn: nairobiDay(), method: "MPESA" } : { kind: "ALLOWANCE" },
  );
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
    if (!field) return setError(message);
    setProblem({ field, message });
    focusField("trip-money", field);
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const amount = numeric(values.amount);
    const body = payment
      ? { id, amount, paidOn: values.paidOn, method: values.method, reference: values.reference }
      : { id, amount, kind: values.kind, note: values.note };
    const issue = (payment ? tripPaymentSchema : tripCostSchema).safeParse(body).error?.issues[0];
    if (issue) return stopAt(String(issue.path[0]), issue.message);
    if (payment && left !== null && amount! > left) return stopAt("amount", `Only ${ksh(left)} is left to pay on this trip.`);
    setBusy(true);
    onBusyChange?.(true);
    try {
      await send(`/api/trips/${trip.id}/${payment ? "payments" : "costs"}`, body);
      onSuccess();
    } catch (e) {
      stopAt(e instanceof Refused ? e.field : null, e instanceof Refused ? e.message : "This was not saved. Please try again.");
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  const field = (name: string, title: string, more: Partial<React.ComponentProps<typeof EntryField>> = {}) => (
    <EntryField form="trip-money" name={name} title={title} values={values} problem={problem} onChange={change} disabled={busy} {...more} />
  );
  return (
    <form onSubmit={submit} noValidate aria-busy={busy}>
      <div className="details-grid">
        {!payment && field("kind", "What it was for", { required: true, options: Object.entries(TRIP_COSTS) })}
        {field("amount", "Amount · KSh", {
          type: "number", min: 0, step: 0.01, required: true,
          hint: payment && left !== null ? `${ksh(left)} is left to pay. Change this if they paid part of it.` : undefined,
        })}
        {payment && field("paidOn", "Date paid", { type: "date", required: true, max: nairobiDay() })}
        {payment && field("method", "How it was paid", { required: true, options: Object.entries(PAYMENT_METHODS) })}
        {payment
          ? field("reference", values.method === "MPESA" ? "M-Pesa code" : "Reference", { maxLength: 100 })
          : field("note", "Note", { maxLength: 200 })}
      </div>
      {error && (
        <div role="alert" className="form-feedback error">
          {error}
        </div>
      )}
      <EntryFooter busy={busy} label={payment ? "Save payment" : "Save cost"} icon={<Check size={16} aria-hidden="true" />} />
    </form>
  );
}
