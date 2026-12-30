"use client";
import { ArrowLeft, Loader2 } from "lucide-react";

// What the income forms share: one labelled box, the row of buttons, and sending the entry.
export type Problem = { field: string | null; message: string } | null;
export type Values = Record<string, string>;

export function EntryField({
  form,
  name,
  title,
  values,
  problem,
  onChange,
  options,
  suggestions,
  hint,
  type = "text",
  required = false,
  wide = false,
  ...rest
}: {
  form: string;
  name: string;
  title: string;
  values: Values;
  problem: Problem;
  onChange: (name: string, value: string) => void;
  options?: [string, string][];
  suggestions?: string[];
  hint?: React.ReactNode;
  type?: "text" | "number" | "date" | "textarea";
  required?: boolean;
  wide?: boolean;
  min?: number | string;
  max?: number | string;
  step?: number;
  maxLength?: number;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const id = form + "-" + name;
  const wrong = problem?.field === name ? problem.message : "";
  const common = {
    id,
    name,
    value: values[name] ?? "",
    required,
    "aria-invalid": !!wrong || undefined,
    "aria-describedby": wrong ? id + "-error" : hint ? id + "-hint" : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange(name, e.target.value),
  };
  return (
    <div className={"field" + (wide ? " field-wide" : "")}>
      <label htmlFor={id}>
        {title}
        {!required && <span className="muted"> · optional</span>}
      </label>
      {options ? (
        <select {...common} disabled={rest.disabled}>
          {options.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea {...common} disabled={rest.disabled} maxLength={rest.maxLength ?? 500} />
      ) : (
        <input
          {...common}
          {...rest}
          type={type}
          // Phones show the number pad.
          inputMode={type === "number" ? "decimal" : undefined}
          list={suggestions?.length ? id + "-list" : undefined}
          autoComplete="off"
        />
      )}
      {!!suggestions?.length && (
        <datalist id={id + "-list"}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      {hint && !wrong && <small id={id + "-hint"}>{hint}</small>}
      {wrong && (
        <small className="field-error" id={id + "-error"}>
          {wrong}
        </small>
      )}
    </div>
  );
}

export function EntryFooter({
  busy,
  label,
  icon,
  onBack,
  extra,
}: {
  busy: boolean;
  label: string;
  icon: React.ReactNode;
  onBack?: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="wizard-footer">
      {onBack ? (
        <button type="button" className="secondary-action" disabled={busy} onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" />
          Back
        </button>
      ) : (
        <span />
      )}
      <div>
        {extra}
        <button type="submit" className="primary-action" disabled={busy}>
          {busy ? <Loader2 className="spin" size={16} aria-hidden="true" /> : icon}
          {busy ? "Saving…" : label}
        </button>
      </div>
    </div>
  );
}

export const numeric = (v?: string) => (v?.trim() ? Number(v) : null);

export class Refused extends Error {
  constructor(message: string, readonly field: string | null = null) {
    super(message);
  }
}
export async function send(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  }).catch(() => {
    // Saving again is safe: each form carries its own number, so nothing is recorded twice.
    throw new Refused("The connection was lost. Your entry is still here, so try saving it again.");
  });
  const reply = await res.json().catch(() => ({}));
  if (!res.ok) throw new Refused(reply.error || "This was not saved. Please try again.", reply.field ?? null);
  return reply;
}
// A number for the entry, made once per form. Older browsers go without, and the server makes one.
export const entryId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined);
export const focusField = (form: string, field: string | null) =>
  window.setTimeout(() => field && document.getElementById(form + "-" + field)?.focus(), 50);
