"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Banknote, ChevronLeft, ChevronRight, Download, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { TAKINGS_REASONS, moveDay, nairobiDay, type Terms } from "@/lib/income";
import { FormDialog } from "./FormDialog";
import { TakingForm, TermsForm, type Matatu } from "./TakingForms";
import { VehiclePicture } from "./VehiclePicture";
import { VoidRecord } from "./VoidRecord";
import { Empty, Failure, Loading, Status, exportCsv, money, useData } from "./shared";

const stateNames = { NOT_WORKED: "Did not work", SHORT: "Short", MET: "Target met", RECORDED: "Recorded" };
const longDay = (v: string) =>
  new Date(v + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
type Open = { kind: "terms"; vehicle: Matatu; then: boolean } | { kind: "taking"; vehicle: Matatu & { terms: Terms } } | null;

export function Takings() {
  const { data: session, status } = useSession();
  const manager = ["ADMIN", "MANAGER"].includes(session?.user.role || "");
  const params = useSearchParams(), router = useRouter(), pathname = usePathname();
  const today = nairobiDay();
  const asked = params.get("day");
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= today ? asked : today;
  const { data, error, loading, reload } = useData<{ day: string; vehicles: Matatu[]; drivers: { id: string; fullName: string }[] }>(
    manager ? "/api/takings?day=" + day : null,
  );
  const [open, setOpen] = useState<Open>(null),
    [busy, setBusy] = useState(false);
  // Never show one day's money under another day's name.
  const ready = data?.day === day ? data : null;
  const vehicles = ready?.vehicles ?? [];
  const goTo = (value: string) => {
    if (!value || value > today) return;
    router.replace(pathname + (value === today ? "" : "?day=" + value), { scroll: false });
  };
  useEffect(() => setOpen(null), [day]);
  const record = (vehicle: Matatu) =>
    setOpen(vehicle.terms ? { kind: "taking", vehicle: { ...vehicle, terms: vehicle.terms } } : { kind: "terms", vehicle, then: true });
  const waiting = vehicles.filter((v) => !v.taking);
  const nextAfter = (id: string) => {
    const at = vehicles.findIndex((v) => v.id === id);
    return [...vehicles.slice(at + 1), ...vehicles.slice(0, at)].find((v) => !v.taking);
  };
  const header = (
    <PageHeader
      subtitle="What each matatu handed over, day by day"
      actions={
        manager && (
          <button
            className="secondary-action"
            aria-label="Export this day"
            disabled={!vehicles.length}
            onClick={() => {
              exportCsv(
                "takings-" + day,
                ["Day", "Matatu", "Status", "Handed over", "Target", "Paid to crew", "Fees", "Fuel paid by", "Driver", "Conductor", "Reason", "Note"],
                vehicles.map(({ registration, taking: t }) => [
                  day, registration, t ? stateNames[t.state] : "Not recorded", t?.amount, t?.target, t?.crewPay, t?.fees,
                  t && (t.crewBuysFuel ? "Crew" : "Owner"), t?.driverName, t?.conductor, t?.reason && TAKINGS_REASONS[t.reason], t?.note,
                ]),
              );
              toast.success("Takings downloaded as a CSV file");
            }}
          >
            <Download size={15} aria-hidden="true" />
            <span className="action-label">Export</span>
          </button>
        )
      }
    />
  );
  if (status === "loading") return <>{header}<section className="panel"><Loading /></section></>;
  if (!manager)
    return (
      <>
        {header}
        <section className="panel">
          <Empty title="For fleet managers" text="A fleet manager records what each matatu hands over." />
        </section>
      </>
    );
  const count = (state: string) => vehicles.filter((v) => v.taking?.state === state).length;
  const handed = vehicles.reduce((n, v) => n + (v.taking?.amount ?? 0), 0);
  const targets = vehicles.reduce((n, v) => n + (v.taking?.target ?? 0), 0);
  const recorded = vehicles.length - waiting.length;
  return (
    <>
      {header}
      <section className="panel">
        <div className="day-bar">
          <h2 aria-live="polite">{day === today ? "Today, " : day === moveDay(today, -1) ? "Yesterday, " : ""}{longDay(day)}</h2>
          <div className="day-picker">
            <button type="button" className="icon-action" aria-label="Day before" onClick={() => goTo(moveDay(day, -1))}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <label className="field">
              <span className="sr-only">Choose a day</span>
              <input type="date" value={day} max={today} onChange={(e) => goTo(e.target.value)} />
            </label>
            <button type="button" className="icon-action" aria-label="Day after" disabled={day === today} onClick={() => goTo(moveDay(day, 1))}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        {error ? (
          <Failure error={error} retry={reload} />
        ) : !ready ? (
          <Loading />
        ) : !vehicles.length ? (
          <Empty title="No matatus yet" text="Add a matatu under Vehicles, then record what it hands over each day.">
            <Link href="/vehicles?new=1" className="primary-action">
              <Plus size={16} aria-hidden="true" />
              Add vehicle
            </Link>
          </Empty>
        ) : (
          <>
            <div className="metric-hero">
              <div>
                <p className="muted small">Handed over</p>
                <div className="amount">{money(handed)}</div>
                <p className="caption">
                  {targets > 0 && <>of {money(targets)} in targets · </>}
                  {recorded} of {vehicles.length} recorded
                </p>
              </div>
              <div className="hero-icon">
                <Banknote size={27} aria-hidden="true" />
              </div>
            </div>
            <div className="metric-row takings-tiles">
              {([["Not recorded", waiting.length, "neutral"], ["Short", count("SHORT"), "warn"], ["Did not work", count("NOT_WORKED"), "neutral"]] as const).map(([name, value, tone]) => (
                <div className="metric-tile" key={name} data-tone={value ? tone : "neutral"}>
                  <strong>{value}</strong>
                  <small>{name}</small>
                </div>
              ))}
            </div>
            <div className="data-table-wrap" aria-busy={loading}>
              <table className="data-table stack-on-phone takings-table">
                <thead>
                  <tr>
                    <th scope="col">Matatu</th>
                    <th scope="col">Handed over</th>
                    <th scope="col">Agreement</th>
                    <th scope="col">Status</th>
                    <th><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {vehicles.map((v) => {
                    const t = v.taking, terms = t ? { basis: t.basis, dailyTarget: t.target, crewBuysFuel: t.crewBuysFuel } : v.terms;
                    const why = t && [t.reason && TAKINGS_REASONS[t.reason], t.note].filter(Boolean).join(": ");
                    return (
                      <tr key={v.id}>
                        <td>
                          <strong>
                            <VehiclePicture type="MATATU" photoUrl={v.photoUrl ?? undefined} />
                            <span className="plate">{v.registration}</span>
                          </strong>
                          <small>{(t && [t.driverName, t.conductor].filter(Boolean).join(" · ")) || `${v.make} ${v.model}`}</small>
                        </td>
                        <td data-label="Handed over">
                          <div>
                            {t ? (t.worked ? money(t.amount) : "None") : "Not recorded"}
                            {why && <small>{why}</small>}
                            {!!t && t.crewPay + t.fees > 0 && <small>{money(t.amount - t.crewPay - t.fees)} after crew and fees</small>}
                          </div>
                        </td>
                        <td data-label="Agreement">
                          <div>
                            {!terms ? "Not set" : terms.basis === "ALL" ? "All the fares" : "Target " + money(terms.dailyTarget)}
                            {terms && <small>{terms.crewBuysFuel ? "Crew buys fuel" : "You buy fuel"}</small>}
                          </div>
                        </td>
                        <td data-label="Status">
                          <Status value={t?.state ?? "NOT_RECORDED"} text={t ? stateNames[t.state] : "Not recorded"} />
                        </td>
                        <td>
                          <div className="taking-actions">
                            {t ? (
                              <VoidRecord compact kind="takings" id={t.id} label={`the takings of ${v.registration} on ${longDay(day)}`} onVoided={reload} />
                            ) : (
                              <button type="button" className="secondary-action" onClick={() => record(v)} aria-label={"Record " + v.registration}>
                                Record
                              </button>
                            )}
                            {v.terms && (
                              <button type="button" className="icon-action" aria-label={`Change what ${v.registration} hands over`} title="Change the agreement" onClick={() => setOpen({ kind: "terms", vehicle: v, then: false })}>
                                <Pencil size={14} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>To correct a day, void it and record it again.</span>
            </div>
          </>
        )}
      </section>
      <FormDialog
        open={!!open}
        onClose={() => setOpen(null)}
        busy={busy}
        noun="entry"
        className="sm:max-w-xl"
        title={open?.kind === "terms" ? "How " + open.vehicle.registration + " hands over money" : "Takings for " + (open?.vehicle.registration ?? "")}
        description={open?.kind === "terms" ? "What you agreed with the crew." : longDay(day)}
      >
        {(markDirty) =>
          open?.kind === "terms" ? (
            <TermsForm
              vehicle={open.vehicle}
              othersUnset={vehicles.filter((v) => !v.terms && v.id !== open.vehicle.id).length}
              then={open.then}
              onBusyChange={setBusy}
              onDirtyChange={markDirty}
              onSuccess={(others, terms) => {
                toast.success(others ? `Saved for ${open.vehicle.registration} and ${others} more` : "Saved for " + open.vehicle.registration);
                markDirty(false);
                setOpen(open.then ? { kind: "taking", vehicle: { ...open.vehicle, terms } } : null);
                reload();
              }}
            />
          ) : open ? (
            <TakingForm
              // A fresh form for each matatu, so nothing carries over from the one before.
              key={open.vehicle.id}
              vehicle={open.vehicle}
              day={day}
              drivers={ready?.drivers ?? []}
              hasNext={waiting.some((v) => v.id !== open.vehicle.id)}
              onBusyChange={setBusy}
              onDirtyChange={markDirty}
              onSuccess={(next) => {
                toast.success("Takings saved for " + open.vehicle.registration);
                markDirty(false);
                const following = next && nextAfter(open.vehicle.id);
                if (following) record(following);
                else setOpen(null);
                reload();
              }}
            />
          ) : null
        }
      </FormDialog>
    </>
  );
}
