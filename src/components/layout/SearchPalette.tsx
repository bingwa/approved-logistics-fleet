"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Truck,
  CornerDownLeft,
  FileText,
  Search,
  UserRound,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { read } from "@/components/workspace/shared";
import { VehiclePicture } from "@/components/workspace/VehiclePicture";

type Result = { href: string; title: string; hint: string; kind: "Page" | "Vehicle" | "Driver"; vehicleType?: string; photoUrl?: string };

// Finds what someone is looking for across the workspace: pages, vehicles by plate, make or
// model, and drivers by name, phone or licence. Records load when the search first opens.
export function SearchPalette({
  pages,
}: {
  pages: { href: string; title: string; hint: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [records, setRecords] = useState<Result[] | null>(null);
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open || records) return;
    let alive = true;
    Promise.all([
      read<{ trucks: Record<string, string>[] }>("/api/trucks").catch(() => null),
      read<{ drivers: Record<string, string>[] }>("/api/drivers").catch(() => null),
    ]).then(([v, d]) => {
      if (!alive) return;
      if (!v && !d) setFailed(true);
      setRecords([
        ...(v?.trucks || []).map((t) => ({
          href: "/vehicles/" + t.id,
          title: t.registration,
          hint: [[t.make, t.model, t.year].filter(Boolean).join(" "), t.chassisNumber].filter(Boolean).join(" · "),
          kind: "Vehicle" as const,
          vehicleType: t.vehicleType,
          photoUrl: t.photoUrl,
        })),
        ...(d?.drivers || []).map((p) => ({
          href: "/drivers/" + p.id,
          title: p.fullName,
          hint: [p.phone, p.licenseNumber].filter(Boolean).join(" · "),
          kind: "Driver" as const,
        })),
      ]);
    });
    return () => {
      alive = false;
    };
  }, [open, records]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, " ");
    const all: Result[] = [...pages.map((p) => ({ ...p, kind: "Page" as const })), ...(records || [])];
    if (!q) return all.filter((r) => r.kind === "Page");
    // Plates are typed with or without the space ("KDA 123A" or "kda123a").
    const flat = (s: string) => s.toLowerCase().replace(/\s+/g, "");
    return all
      .filter((r) => (r.title + " " + r.hint).toLowerCase().includes(q) || flat(r.title).includes(flat(q)))
      .slice(0, 12);
  }, [query, records, pages]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (r: Result | undefined) => {
    if (!r) return;
    setOpen(false);
    setQuery("");
    router.push(r.href);
  };
  const Icon = { Page: FileText, Vehicle: Truck, Driver: UserRound };

  return (
    <>
      <button type="button" className="header-search" data-tour="search" onClick={() => setOpen(true)}>
        <Search size={16} aria-hidden="true" />
        <span className="header-search-text">Search vehicles, drivers and pages…</span>
        <kbd>Ctrl K</kbd>
      </button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) setQuery("");
        }}
      >
        <DialogContent className="search-palette" showCloseButton={false} aria-describedby={undefined}>
          <DialogTitle className="sr-only">Search the workspace</DialogTitle>
          <div className="search-palette-input">
            <Search size={18} aria-hidden="true" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by plate, driver, phone or page"
              aria-label="Search"
              role="combobox"
              aria-expanded="true"
              aria-controls="search-results"
              aria-activedescendant={results[active] ? "search-result-" + active : undefined}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((i) => Math.min(i + 1, results.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  go(results[active]);
                }
              }}
            />
            <kbd>Esc</kbd>
          </div>
          <ul className="search-results" id="search-results" role="listbox" ref={list} aria-label="Results">
            {results.map((r, i) => {
              const I = Icon[r.kind];
              return (
                <li
                  key={r.kind + r.href}
                  id={"search-result-" + i}
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r)}
                >
                  {r.kind === "Vehicle" ? (
                    <VehiclePicture type={r.vehicleType} photoUrl={r.photoUrl} />
                  ) : (
                    <span className="search-result-icon" aria-hidden="true">
                      <I size={16} />
                    </span>
                  )}
                  <span className="search-result-copy">
                    <strong className={r.kind === "Vehicle" ? "plate" : undefined}>{r.title}</strong>
                    {r.hint && <small>{r.hint}</small>}
                  </span>
                  <span className="search-result-kind">{r.kind}</span>
                  {i === active && <CornerDownLeft size={14} className="search-result-enter" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>
          {!results.length && (
            <p className="search-empty">
              {query && !records
                ? "Loading vehicles and drivers…"
                : "Nothing matches “" + query + "”. Try a plate, a driver's name or a page."}
            </p>
          )}
          {failed && (
            <p className="search-empty">Vehicles and drivers could not be loaded. Pages are still searchable.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
