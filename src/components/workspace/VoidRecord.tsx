"use client";
import { useState } from "react";
import { Ban, Loader2 } from "lucide-react";
import { FormDialog } from "./FormDialog";
import { toast } from "sonner";

// Voiding keeps the record for audit and removes it from every list, figure and alert.
export function VoidRecord({
  kind,
  id,
  label,
  onVoided,
}: {
  kind: "fuel" | "maintenance" | "compliance";
  id: string;
  label: string;
  onVoided: () => void;
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (reason.trim().length < 5) {
      setError("Give a reason of at least 5 characters.");
      document.getElementById("void-reason")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/${kind}/${encodeURIComponent(id)}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not void this record. Try again.");
      setOpen(false);
      setReason("");
      toast.success("Record voided");
      onVoided();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection lost. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="text-action danger-text" onClick={() => setOpen(true)}>
        <Ban size={14} aria-hidden="true" />
        Void record
      </button>
      <FormDialog
        open={open}
        onClose={() => {
          setOpen(false);
          setReason("");
          setError("");
        }}
        busy={busy}
        noun="void"
        className="sm:max-w-md"
        title={"Void " + label + "?"}
        description="It leaves every list, figure and alert. It is kept, with your reason, for the audit trail."
      >
        {(markDirty) => (
          <form onSubmit={submit} noValidate aria-busy={busy}>
            <div className="field">
              <label htmlFor="void-reason">Reason</label>
              <textarea
                id="void-reason"
                value={reason}
                maxLength={500}
                placeholder="e.g. Odometer typed as 52,450 instead of 25,450"
                aria-invalid={!!error || undefined}
                aria-describedby={error ? "void-reason-error" : undefined}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError("");
                  markDirty(!!e.target.value);
                }}
              />
              {error && (
                <small className="field-error" id="void-reason-error">
                  {error}
                </small>
              )}
            </div>
            <div className="wizard-footer">
              <span />
              <div>
                <button type="submit" className="danger-action" disabled={busy}>
                  {busy ? <Loader2 size={16} className="spin" /> : <Ban size={16} />}
                  {busy ? "Voiding…" : "Void record"}
                </button>
              </div>
            </div>
          </form>
        )}
      </FormDialog>
    </>
  );
}
