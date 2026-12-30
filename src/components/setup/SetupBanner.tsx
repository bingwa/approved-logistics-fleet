"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Compass, X } from "lucide-react";
import { useData } from "@/components/workspace/shared";
import type { FleetProfile } from "./FleetProfileForm";

export type SetupState = {
  fleet: FleetProfile | null;
  counts: { vehicles: number; required: number; onFile: number; drivers: number };
};

const hiddenKey = (userId: string) => "mfleet-setup-hidden:v2:" + userId;

// On the dashboard while setup is unfinished: one line back to where it stopped.
export function SetupBanner({ userId }: { userId: string }) {
  const router = useRouter();
  const { data } = useData<SetupState>("/api/setup");
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(hiddenKey(userId)) === "1");
    } catch {
      setHidden(false);
    }
  }, [userId]);
  if (hidden || !data || data.fleet?.setupCompletedAt) return null;
  const { counts, fleet } = data;
  const left = [
    !fleet?.name && "your fleet's name",
    !counts.vehicles && "vehicles",
    (!counts.required || counts.onFile < counts.required) && "documents",
    !counts.drivers && "drivers",
  ].filter(Boolean) as string[];
  return (
    <section className="panel setup-banner" aria-label="Fleet setup">
      <span className="menu-item-icon" aria-hidden="true"><Compass size={16} /></span>
      <div>
        <strong>Finish setting up your fleet</strong>
        <small>
          {left.length ? "Still to add: " + left.join(", ") + "." : "Everything is in. Check it over and finish."}
        </small>
      </div>
      <button type="button" className="secondary-action" onClick={() => router.push("/setup")}>
        Continue setup <ArrowRight size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon-action"
        aria-label="Hide setup reminder"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(hiddenKey(userId), "1");
          } catch {
            // Without storage the reminder simply returns next visit.
          }
        }}
      >
        <X size={16} />
      </button>
    </section>
  );
}
