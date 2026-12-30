"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowUpRight, Check, Download, HandCoins, Pencil, Plus, Receipt, Route, Search } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PHONE_QUERY, useMediaQuery } from "@/components/ui/use-media-query";
import { PAYMENT_METHODS, TRIP_COSTS, moveDay, nairobiDay } from "@/lib/income";
import type { TripRow } from "@/lib/trips";
import { FormDialog } from "./FormDialog";
import { TripForm } from "./TripForm";
import { TripMoneyForm } from "./TripMoneyForm";
import { VoidRecord } from "./VoidRecord";
import { Empty, Failure, Loading, Status, date, exportCsv, money, number, useData } from "./shared";

const stateNames = { NO_PRICE: "Needs a price", NO_CHARGE: "No charge", UNPAID: "Not paid", PART_PAID: "Part paid", PAID: "Paid" };
const filters = {
  all: ["All trips", () => true],
  road: ["On the road", (t: TripRow) => !t.deliveredOn],
  price: ["Needs a price", (t: TripRow) => t.money?.state === "NO_PRICE"],
  owed: ["Still to be paid", (t: TripRow) => !!t.money?.left],
} as const;
// Being unpaid is only worth a warning once the load has arrived.
const toneFor = (t: TripRow) => (t.money!.state === "UNPAID" && !t.deliveredOn ? "ON_ROAD" : t.money!.state);
type Filter = keyof typeof filters;
type Open = { kind: "new" } | { kind: "edit" | "deliver" | "payment" | "cost"; trip: TripRow } | null;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function Trips() {
  const params = useSearchParams(), router = useRouter(), pathname = usePathname();
  const { data: session } = useSession();
  const role = session?.user.role || "";
  const manager = ["ADMIN", "MANAGER"].includes(role), canAdd = !!role && role !== "VIEWER";
  const { data, error, loading, reload } = useData<{ trips: TripRow[] }>("/api/trips");
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState<Filter>("all"),
    [selected, setSelected] = useState<string | null>(params.get("record")),
    [open, setOpen] = useState<Open>(null),
    [busy, setBusy] = useState(false);
  const wantsNew = params.get("new") === "1";
  useEffect(() => {
    if (wantsNew) setOpen({ kind: "new" });
  }, [wantsNew]);
  // Only the first load replaces the page; after a save the list stays while it refreshes.
  const trips = data?.trips ?? [];
  const waiting = loading && !data;
  const shown = trips.filter(
    (t) =>
      filters[filter][1](t) &&
      [t.truck.registration, t.driverName, t.customer, t.origin, t.destination, t.cargo, t.deliveryNote].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const chosen = selected ? shown.find((t) => t.id === selected) : shown[0];
  const owed = trips.filter((t) => t.money?.left);
  const since = moveDay(nairobiDay(), -29);
  const recent = trips.filter((t) => t.startedOn >= since);
  const total = (of: TripRow[], what: (t: TripRow) => number | null | undefined) => of.reduce((n, t) => n + (what(t) ?? 0), 0);
  // Closing a form drops ?new=1, so a reload shows the page, not the form.
  function close() {
    setOpen(null);
    if (wantsNew) router.replace(pathname, { scroll: false });
  }
  function saved(message: string) {
    close();
    reload();
    toast.success(message);
  }
  const pickFilter = (value: Filter) => {
    setFilter(value);
    setSelected(null);
  };
  const lines = (t: TripRow) => (
    <>
      {t.money && (
        <>
          <h3 className="money-title">Payments</h3>
          <ul className="money-lines">
            {t.money.payments.map((p) => (
              <li key={p.id}>
                <span>
                  {date(p.paidOn)}
                  <small>{[PAYMENT_METHODS[p.method], p.reference].filter(Boolean).join(" · ")}</small>
                </span>
                <strong>{money(p.amount)}</strong>
                <VoidRecord compact kind="trip-payments" id={p.id} label={`the payment of ${money(p.amount)}`} onVoided={reload} />
              </li>
            ))}
            <li className="money-sum">
              <span>{t.money.state === "NO_PRICE" ? "No price agreed yet" : "Left to pay"}</span>
              {t.money.left !== null && <strong>{money(t.money.left)}</strong>}
            </li>
          </ul>
        </>
      )}
      <h3 className="money-title">Trip costs</h3>
      <ul className="money-lines">
        {t.costs.map((c) => (
          <li key={c.id}>
            <span>
              {TRIP_COSTS[c.kind]}
              {c.note && <small>{c.note}</small>}
            </span>
            <strong>{money(c.amount)}</strong>
            {manager && <VoidRecord compact kind="trip-costs" id={c.id} label={`${TRIP_COSTS[c.kind].toLowerCase()} of ${money(c.amount)}`} onVoided={reload} />}
          </li>
        ))}
        <li className="money-sum">
          <span>{t.costs.length ? "Total, without fuel" : "None recorded"}</span>
          {t.costs.length > 0 && <strong>{money(t.spent)}</strong>}
        </li>
      </ul>
    </>
  );
  const facts = (t: TripRow): [string, string | null][] => [
    ["Customer", t.customer],
    ["Driver", t.driverName],
    ["Left", date(t.startedOn)],
    ["Delivered", t.deliveredOn ? date(t.deliveredOn) : "Still on the road"],
    ["Load", [t.cargo, t.tonnes && number(t.tonnes) + " tonnes"].filter(Boolean).join(" · ") || null],
    ["Distance", t.distanceKm ? number(t.distanceKm) + " km" : null],
    ["Delivery note", t.deliveryNote],
    ["Entered by", t.enteredByName],
    ...(t.money && t.money.price !== null
      ? [["Price", money(t.money.price) + (t.money.priceBasis === "TONNE" ? ` · ${money(t.money.rate)} a tonne` : "")] as [string, string]]
      : []),
  ];
  // On a phone the details open over the list in a bottom sheet; wider screens keep the rail.
  const details = (
    <section className="panel">
      {chosen ? (
        <>
          <div className="panel-heading">
            <span className="detail-icon">
              <Route size={18} aria-hidden="true" />
            </span>
            {chosen.money ? (
              <Status value={toneFor(chosen)} text={stateNames[chosen.money.state]} />
            ) : (
              <Status value={chosen.deliveredOn ? "DELIVERED" : "ON_ROAD"} text={chosen.deliveredOn ? "Delivered" : "On the road"} />
            )}
          </div>
          <h2 className="detail-title">
            <span className="plate plate-lg">{chosen.truck.registration}</span>
          </h2>
          <p className="trip-route">
            {chosen.origin} to {chosen.destination}
          </p>
          <dl className="details-grid">
            {facts(chosen).map(([title, value]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{value ?? "Not recorded"}</dd>
              </div>
            ))}
          </dl>
          {chosen.notes && <p className="small trip-notes">{chosen.notes}</p>}
          <hr className="section-rule" />
          {manager && !!chosen.money?.left && chosen.deliveredOn && (
            <button type="button" className="primary-action rail-action" onClick={() => setOpen({ kind: "payment", trip: chosen })}>
              <HandCoins size={15} aria-hidden="true" />
              Record payment
            </button>
          )}
          {manager && !chosen.deliveredOn && (
            <button type="button" className="primary-action rail-action" onClick={() => setOpen({ kind: "deliver", trip: chosen })}>
              <Check size={15} aria-hidden="true" />
              Record delivery
            </button>
          )}
          {manager && !!chosen.money?.left && !chosen.deliveredOn && (
            <button type="button" className="secondary-action rail-action" onClick={() => setOpen({ kind: "payment", trip: chosen })}>
              <HandCoins size={14} aria-hidden="true" />
              Record payment
            </button>
          )}
          {canAdd && (
            <button type="button" className="secondary-action rail-action" onClick={() => setOpen({ kind: "cost", trip: chosen })}>
              <Receipt size={14} aria-hidden="true" />
              Add cost
            </button>
          )}
          {manager && (
            <button type="button" className="secondary-action rail-action" onClick={() => setOpen({ kind: "edit", trip: chosen })}>
              <Pencil size={14} aria-hidden="true" />
              {chosen.money?.state === "NO_PRICE" ? "Add price or edit" : "Edit trip"}
            </button>
          )}
          {lines(chosen)}
          {manager && (
            <div className="rail-manage">
              <VoidRecord
                kind="trips"
                id={chosen.id}
                label="this trip"
                onVoided={() => {
                  setSelected(null);
                  reload();
                }}
              />
            </div>
          )}
        </>
      ) : (
        <Empty
          title={selected ? "Trip not shown" : "Details at a glance"}
          text={selected ? "This trip is missing or hidden by your filters." : "Choose a trip to see its full details here."}
        />
      )}
    </section>
  );
  const titles = ["Truck / route", "Left", "Customer", manager ? "Price" : "Status"];
  return (
    <>
      <PageHeader
        subtitle={manager ? "Loads, customers and payments for each truck" : "Loads, from pick-up to delivery"}
        actions={
          <>
            <button
              className="secondary-action"
              aria-label="Export trips"
              disabled={!shown.length}
              onClick={() => {
                exportCsv(
                  "trips",
                  ["Truck", "Driver", "Customer", "From", "To", "Left", "Delivered", "Load", "Tonnes", "Distance · km", "Delivery note", "Trip costs", ...(manager ? ["Price", "Paid", "Left to pay"] : [])],
                  shown.map((t) => [
                    t.truck.registration, t.driverName, t.customer, t.origin, t.destination, t.startedOn, t.deliveredOn, t.cargo, t.tonnes, t.distanceKm, t.deliveryNote, t.spent,
                    ...(t.money ? [t.money.price, t.money.paid, t.money.left] : []),
                  ]),
                );
                toast.success("Trips downloaded as a CSV file");
              }}
            >
              <Download size={15} aria-hidden="true" />
              <span className="action-label">Export</span>
            </button>
            {canAdd && (
              <button className="primary-action" aria-label="Record trip" onClick={() => setOpen({ kind: "new" })}>
                <Plus size={16} aria-hidden="true" />
                <span className="action-label">Record trip</span>
              </button>
            )}
          </>
        }
      />
      {manager && trips.length > 0 && (
        <div className="module-stack">
          <section className="panel">
            <div className="metric-hero">
              <div>
                <p className="muted small">Customers still owe you</p>
                <div className="amount">{money(total(owed, (t) => t.money?.left))}</div>
                <p className="caption">
                  {owed.length ? `On ${plural(owed.length, "trip")}` : "Every priced trip is paid"} · {money(total(recent, (t) => t.money?.price))} of trips in the last 30 days
                </p>
              </div>
              <div className="hero-icon">
                <HandCoins size={27} aria-hidden="true" />
              </div>
            </div>
            <div className="metric-row">
              {(
                [
                  ["road", "neutral"],
                  ["price", "warn"],
                  ["owed", "neutral"],
                ] as const
              ).map(([key, tone]) => {
                const count = trips.filter(filters[key][1]).length;
                return (
                  <button type="button" className="metric-tile metric-pick" key={key} data-tone={count ? tone : "neutral"} aria-pressed={filter === key} onClick={() => pickFilter(filter === key ? "all" : key)}>
                    <strong>{count}</strong>
                    <small>{filters[key][0]}</small>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}
      <div className="content-grid">
        <div className="content-main">
          <section className="panel">
            <div className="panel-heading">
              <h2>{role === "DRIVER" ? "Your trips" : "Trip history"}</h2>
              <span className="meta-tag">{trips.length} on file</span>
            </div>
            {trips.length > 0 && (
              <div className="record-filters">
                <label className="search-box">
                  <Search size={16} aria-hidden="true" />
                  <span className="sr-only">Search trips</span>
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search truck, customer or place…" />
                </label>
                <select className="filter-select" aria-label="Filter trips" value={filter} onChange={(e) => pickFilter(e.target.value as Filter)}>
                  {(Object.keys(filters) as Filter[])
                    .filter((f) => manager || f === "all" || f === "road")
                    .map((f) => (
                      <option key={f} value={f}>
                        {filters[f][0]}
                      </option>
                    ))}
                </select>
              </div>
            )}
            {waiting ? (
              <Loading />
            ) : error ? (
              <Failure error={error} retry={reload} />
            ) : !shown.length ? (
              <Empty
                title={trips.length ? "No matching trips" : "No trips recorded yet"}
                text={
                  trips.length
                    ? "Nothing matches this search and filter. Change them or clear both."
                    : manager
                      ? "Record each paid load with its price, so you can see who owes you and what every truck earns."
                      : "Record each load as it leaves. A fleet manager adds the price."
                }
              >
                {trips.length ? (
                  <button className="secondary-action" onClick={() => { setQuery(""); pickFilter("all"); }}>
                    Clear filters
                  </button>
                ) : (
                  canAdd && (
                    <button className="primary-action" onClick={() => setOpen({ kind: "new" })}>
                      <Plus size={16} aria-hidden="true" />
                      Record trip
                    </button>
                  )
                )}
              </Empty>
            ) : (
              <div className="data-table-wrap">
                <table className="data-table stack-on-phone">
                  <thead>
                    <tr>
                      {titles.map((t) => (
                        <th key={t} scope="col">{t}</th>
                      ))}
                      <th>
                        <span className="sr-only">Details</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((t) => (
                      <tr key={t.id} className={chosen?.id === t.id ? "selected" : ""} onClick={() => setSelected(t.id)}>
                        <td>
                          <strong>
                            <span className="plate">{t.truck.registration}</span>
                          </strong>
                          <small>
                            {t.origin} to {t.destination}
                          </small>
                        </td>
                        <td data-label={titles[1]}>{date(t.startedOn)}</td>
                        <td data-label={titles[2]} className="trip-customer">{t.customer ?? "Not recorded"}</td>
                        {t.money ? (
                          <td data-label="Price">
                            <div className="trip-price">
                              {t.money.price !== null && <span>{money(t.money.price)}</span>}
                              <Status value={toneFor(t)} text={stateNames[t.money.state]} />
                            </div>
                          </td>
                        ) : (
                          <td data-label="Status">
                            <Status value={t.deliveredOn ? "DELIVERED" : "ON_ROAD"} text={t.deliveredOn ? "Delivered" : "On the road"} />
                          </td>
                        )}
                        <td>
                          <button
                            className="icon-action row-action"
                            aria-label={`View ${t.truck.registration}, ${t.origin} to ${t.destination}, ${date(t.startedOn)}`}
                            aria-pressed={chosen?.id === t.id}
                            onClick={() => setSelected(t.id)}
                          >
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {shown.length > 0 && (
              <div className="table-footer">
                <span>
                  {shown.length} of {plural(trips.length, "trip")}
                </span>
                <span>Select a row to view details</span>
              </div>
            )}
          </section>
        </div>
        <aside className="content-rail" aria-label="Selected trip details">
          <div className="rail-label">
            Trip details <small>{chosen ? "Selected" : "No selection"}</small>
          </div>
          {!isPhone && details}
        </aside>
      </div>
      <Sheet open={isPhone && !!selected && !!chosen} onOpenChange={(value) => !value && setSelected(null)}>
        <SheetContent side="bottom" className="record-sheet" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Trip details</SheetTitle>
          <span className="sheet-handle" aria-hidden="true" />
          {details}
        </SheetContent>
      </Sheet>
      <FormDialog
        open={!!open && canAdd}
        onClose={close}
        busy={busy}
        noun={open?.kind === "payment" ? "payment" : open?.kind === "cost" ? "cost" : open?.kind === "new" ? "trip" : "change"}
        className={open?.kind === "payment" || open?.kind === "cost" ? "sm:max-w-xl" : undefined}
        title={
          !open || open.kind === "new"
            ? "Record trip"
            : { edit: "Edit trip", deliver: "Record delivery", payment: "Record payment", cost: "Add cost" }[open.kind]
        }
        description={
          !open || open.kind === "new"
            ? "One load, from pick-up to delivery. You can add the rest when the truck returns."
            : `${open.trip.truck.registration} · ${open.trip.origin} to ${open.trip.destination}, ${date(open.trip.startedOn)}`
        }
      >
        {(markDirty) =>
          open?.kind === "payment" || open?.kind === "cost" ? (
            <TripMoneyForm
              kind={open.kind}
              trip={open.trip}
              onBusyChange={setBusy}
              onDirtyChange={markDirty}
              onSuccess={() => saved(open.kind === "payment" ? "Payment saved" : "Cost saved")}
            />
          ) : open ? (
            <TripForm
              trip={open.kind === "new" ? undefined : open.trip}
              delivering={open.kind === "deliver"}
              manager={manager}
              onBusyChange={setBusy}
              onDirtyChange={markDirty}
              onSuccess={() => saved(open.kind === "new" ? "Trip saved" : open.kind === "deliver" ? "Delivery saved" : "Trip updated")}
            />
          ) : null
        }
      </FormDialog>
    </>
  );
}
