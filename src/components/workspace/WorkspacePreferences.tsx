"use client";
import { useEffect } from "react";
export function WorkspacePreferences() {
  useEffect(() => {
    let active = true;
    async function apply() {
      try {
        const res = await fetch("/api/settings");
        if (!res.ok) return;
        const body = await res.json();
        if (!active) return;
        document.documentElement.dataset.density =
          body.settings.appearance.density;
        document.documentElement.dataset.motion = body.settings.appearance
          .reducedMotion
          ? "reduced"
          : "default";
      } catch {
        /* Keep the accessible defaults when offline. */
      }
    }
    apply();
    window.addEventListener("mfleet-preferences", apply);
    return () => {
      active = false;
      window.removeEventListener("mfleet-preferences", apply);
      delete document.documentElement.dataset.density;
      delete document.documentElement.dataset.motion;
    };
  }, []);
  return null;
}
