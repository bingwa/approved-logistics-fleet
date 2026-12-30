"use client";
import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowUpRight, Check, Download, Fuel, Wrench } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import type { EntryCheck } from "@/lib/entry-checks";
import { VoidRecord } from "./VoidRecord";
import { Empty, Failure, Loading, Status, date, money, number, useData } from "./shared";

type Entry = {
  id: string;
  kind: "fuel" | "maintenance";
  recordId: string;
  registration: string;
  date: string;
  createdAt: string;
  enteredByName: string | null;
  driverName: string | null;
  liters: number | null;
  odometer: number | null;
  total: number | null;
  place: string | null;
  receiptNumber: string | null;
  receiptUrl: string | null;
  checks: EntryCheck[];
  note: string | null;
  outcome: "CONFIRMED" | "VOIDED" | null;
  reviewedAt: string | null;
  reviewedByName: string | null;
  voidReason: string | null;
};

// Entries someone saved although a check questioned them. A manager says each is right, or voids it.
export function ReviewList() {
  const { data: session, status } = useSession();
  const manager = ["ADMIN", "MANAGER"].includes(session?.user.role || "");
  const { data, error, reload } = useData<{ open: Entry[]; checked: Entry[] }>(manager ? "/api/review" : null);
  const [view, setView] = useState<"open" | "checked">("open");
  const [busy, setBusy] = useState("");
  async function mark(entry: Entry, correct: boolean) {
    if (busy) return;
    setBusy(entry.id);
    try {
      const res = await fetch("/api/review/" + encodeURIComponent(entry.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ correct }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "This entry could not be updated. Try again.");
      if (correct)
        toast.success(entry.registration + " marked as correct", {
          action: { label: "Undo", onClick: () => mark(entry, false) },
        });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Connection lost. Try again.");
    } finally {
      setBusy("");
      reload();
    }
  }
  const header = <PageHeader subtitle="Entries saved with a warning, for you to check" />;
  if (status === "loading") return <>{header}<section className="panel"><Loading /></section></>;
  if (!manager)
    return (
      <>
        {header}
        <section className="panel">
          <Empty title="For fleet managers" text="A fleet manager checks entries that were saved with a warning." />
        </section>
      </>
    );
  const items = data?.[view] || [];
  return (
    <>
      {header}
      <section className="panel">
        <div className="segmented review-tabs" role="group" aria-label="Show entries">
          {(
            [
              ["open", "To check"],
              ["checked", "Checked"],
            ] as const
          ).map(([value, name]) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>
              {name}
              {data && <span className="segmented-count">{data[value].length}</span>}
            </button>
          ))}
        </div>
        {error ? (
          <Failure error={error} retry={reload} />
        ) : !data ? (
          <Loading />
        ) : !items.length ? (
          <Empty
            title={view === "open" ? "Nothing to check" : "Nothing checked yet"}
            text={
              view === "open"
                ? "When someone saves a fill-up or service that looks unusual, it appears here with the reason."
                : "Entries you mark as correct or void are kept here."
            }
          />
        ) : (
          <ul className="review-list">
            {items.map((r) => {
              const Icon = r.kind === "fuel" ? Fuel : Wrench;
              const facts: [string, string | null][] = [
                ...(r.kind === "fuel" ? [["Litres", number(r.liters) + " L"] as [string, string]] : []),
                ["Total", money(r.total)],
                ["Odometer", r.odometer ? number(r.odometer) + " km" : null],
                [r.kind === "fuel" ? "Filled at" : "Done by", r.place],
                ["Driver", r.driverName],
                ["Receipt", r.receiptNumber],
              ];
              return (
                <li key={r.id}>
                  <div className="review-head">
                    <span className="detail-icon">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <div>
                      <h2>
                        <span className="plate">{r.registration}</span>
                        {r.kind === "fuel" ? "Fill-up" : "Service"} on {date(r.date)}
                      </h2>
                      <p>
                        Entered by {r.enteredByName || "someone no longer on the list"} on {date(r.createdAt)}
                      </p>
                    </div>
                    {r.outcome && (
                      <Status value={r.outcome} text={r.outcome === "CONFIRMED" ? "Correct" : "Voided"} />
                    )}
                  </div>
                  <ul className="review-checks">
                    {r.checks.map((c) => (
                      <li key={c.code}>{c.message}</li>
                    ))}
                  </ul>
                  {r.note && <p className="review-note">“{r.note}”</p>}
                  <dl className="review-facts">
                    {facts
                      .filter(([, v]) => v)
                      .map(([name, value]) => (
                        <div key={name}>
                          <dt>{name}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                  </dl>
                  {r.outcome && (
                    <p className="review-by">
                      {r.outcome === "CONFIRMED" ? "Marked correct" : "Voided"} by {r.reviewedByName || "a fleet manager"} on{" "}
                      {date(r.reviewedAt)}
                      {r.voidReason ? ": " + r.voidReason : ""}
                    </p>
                  )}
                  <div className="review-actions">
                    {!r.outcome && (
                      <button type="button" className="primary-action" disabled={!!busy} onClick={() => mark(r, true)}>
                        <Check size={15} aria-hidden="true" />
                        Mark as correct
                      </button>
                    )}
                    {r.receiptUrl && (
                      <a className="secondary-action" href={r.receiptUrl} target="_blank" rel="noopener noreferrer">
                        <Download size={14} aria-hidden="true" />
                        {r.kind === "fuel" ? "Receipt" : "Invoice"}
                      </a>
                    )}
                    {r.outcome !== "VOIDED" && (
                      <>
                        <Link className="secondary-action" href={`/${r.kind}?record=${encodeURIComponent(r.recordId)}`}>
                          Open record
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </Link>
                        <VoidRecord
                          kind={r.kind}
                          id={r.recordId}
                          label={r.kind === "fuel" ? "this fill-up" : "this service record"}
                          onVoided={reload}
                        />
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
