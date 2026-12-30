"use client";
import { VehicleArt } from "./VehicleArt";
import { useEffect, useRef, useState } from "react";
import { Plus, RotateCw } from "lucide-react";
import {
  DOCUMENT_LABELS,
  REQUIRED_DOCUMENTS,
  type CoverageCell,
  type CoverageStatus,
  type VehicleCoverage,
  type VehicleKind,
} from "@/lib/compliance";
import { Empty, Failure, Loading, Status, date } from "./shared";

export type Coverage = {
  vehicles: VehicleCoverage[];
  currentDocumentIds: string[];
  summary: { total: number; covered: number; dueSoon: number; notCovered: number };
};

const kinds: Array<[VehicleKind, string]> = [
  ["MATATU", "Matatus"],
  ["TRUCK", "Trucks"],
];

const days = (n: number) => n + (n === 1 ? " day" : " days");

// What the cell says beneath its status: the date that matters, or what to do.
function detail(cell: CoverageCell) {
  if (cell.state === "MISSING") return "";
  if (cell.state === "NO_EXPIRY") return "Expiry not recorded";
  if (cell.state === "EXPIRED") return days(Math.abs(cell.daysToExpiry!)) + " overdue";
  if (cell.state === "EXPIRING") return "Due in " + days(cell.daysToExpiry!);
  return "Until " + date(cell.expiryDate);
}

const cellLabel: Record<CoverageCell["state"], string> = {
  VALID: "Valid",
  EXPIRING: "Due soon",
  EXPIRED: "Expired",
  MISSING: "Missing",
  NO_EXPIRY: "Check",
};

// The number plate is the row, the required document is the column.
export function ComplianceCoverage({
  coverage,
  loading,
  error,
  reload,
  canAdd,
  focusVehicle,
  onOpenDocument,
  onRecord,
}: {
  coverage: Coverage | null;
  loading: boolean;
  error: string;
  reload: () => void;
  canAdd: boolean;
  focusVehicle: string | null;
  onOpenDocument: (documentId: string) => void;
  onRecord: (vehicleId: string, documentType: string) => void;
}) {
  const [show, setShow] = useState<"all" | CoverageStatus>("all");
  const focused = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (focusVehicle && !loading)
      focused.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusVehicle, loading]);
  const vehicles = (coverage?.vehicles || []).filter(
    (v) => show === "all" || v.status === show,
  );
  return (
    <section className="panel coverage" data-tour="matrix" aria-labelledby="coverage-title">
      <div className="panel-heading">
        <h2 id="coverage-title">Vehicle coverage</h2>
        <select
          className="filter-select"
          aria-label="Show vehicles"
          value={show}
          onChange={(e) => setShow(e.target.value as typeof show)}
        >
          <option value="all">All vehicles</option>
          <option value="NOT_COVERED">Not covered</option>
          <option value="DUE_SOON">Due soon</option>
          <option value="COVERED">Covered</option>
        </select>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <Failure error={error} retry={reload} />
      ) : !coverage?.vehicles.length ? (
        <Empty
          title="Add a vehicle to track its documents"
          text="Matatus need a PSV licence, speed governor certificate, NTSA inspection and insurance. Trucks need a TGL licence, NTSA inspection, insurance and a commercial licence."
        />
      ) : !vehicles.length ? (
        <Empty
          title="No vehicles in this view"
          text="No vehicle has this coverage status. Choose another status to see the rest of the fleet."
        >
          <button className="secondary-action" onClick={() => setShow("all")}>
            Show all vehicles
          </button>
        </Empty>
      ) : (
        kinds.map(([kind, title]) => {
          const rows = vehicles.filter((v) => v.vehicleType === kind);
          if (!rows.length) return null;
          return (
            <div className="coverage-group" key={kind}>
              <h3 className="coverage-group-title">
                {title} <span className="meta-tag">{rows.length}</span>
              </h3>
              <div className="data-table-wrap">
                <table className="data-table coverage-table">
                  <thead>
                    <tr>
                      <th scope="col">Vehicle</th>
                      <th scope="col">Coverage</th>
                      {REQUIRED_DOCUMENTS[kind].map((t) => (
                        <th scope="col" key={t}>
                          {DOCUMENT_LABELS[t]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((v) => (
                      <tr
                        key={v.truckId}
                        ref={v.truckId === focusVehicle ? focused : undefined}
                        className={v.truckId === focusVehicle ? "selected" : ""}
                      >
                        <th scope="row">
                          <strong>
                            <VehicleArt type={v.vehicleType} />
                            <span className="plate">{v.registration}</span>
                          </strong>
                          <small>{[v.make, v.model].join(" ")}</small>
                        </th>
                        <td data-label="Coverage">
                          <Status value={v.status} />
                        </td>
                        {v.cells.map((cell) => {
                          const name = DOCUMENT_LABELS[cell.documentType];
                          const action =
                            canAdd &&
                            (cell.state === "MISSING" ||
                              cell.state === "EXPIRED" ||
                              cell.state === "EXPIRING");
                          return (
                            <td key={cell.documentType} data-label={name}>
                              <div className="coverage-cell">
                                {cell.documentId ? (
                                  <button
                                    type="button"
                                    className="coverage-open"
                                    onClick={() => onOpenDocument(cell.documentId!)}
                                    aria-label={`${name} for ${v.registration}: ${cellLabel[cell.state]}${detail(cell) ? ", " + detail(cell) : ""}. View document`}
                                  >
                                    <Status value={cell.state} text={cellLabel[cell.state]} />
                                  </button>
                                ) : (
                                  <Status value={cell.state} text={cellLabel[cell.state]} />
                                )}
                                {detail(cell) && <small>{detail(cell)}</small>}
                                {action && (
                                  <button
                                    type="button"
                                    className="text-action coverage-action"
                                    onClick={() => onRecord(v.truckId, cell.documentType)}
                                    aria-label={`${cell.state === "MISSING" ? "Add" : "Record renewal of"} ${name} for ${v.registration}`}
                                  >
                                    {cell.state === "MISSING" ? (
                                      <Plus size={14} aria-hidden="true" />
                                    ) : (
                                      <RotateCw size={14} aria-hidden="true" />
                                    )}
                                    {cell.state === "MISSING" ? "Add" : "Renew"}
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}
