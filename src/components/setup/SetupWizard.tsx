"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { ArrowLeft, ArrowRight, Check, Compass, Loader2, TriangleAlert } from "lucide-react";
import { Toaster, toast } from "sonner";
import { Brand } from "@/components/auth/AuthScreen";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { WorkspacePreferences } from "@/components/workspace/WorkspacePreferences";
import { Failure, Loading, useData } from "@/components/workspace/shared";
import type { SetupState } from "./SetupBanner";
import { FleetProfileForm } from "./FleetProfileForm";
import { DocumentsStep, DriversStep, PreferencesStep, ReadyStep, VehiclesStep } from "./SetupSteps";

const steps = [
  { title: "Your fleet", heading: "Tell us about your fleet", text: "Your fleet's name appears across the workspace and on printed reports.", optional: false },
  { title: "Vehicles", heading: "Add your vehicles", text: "Start with one, or add them all. Copy each odometer reading carefully, because fuel economy is measured from it.", optional: false },
  { title: "Documents", heading: "Put their documents on file", text: "This is how m-fleet knows which vehicles can legally work today, and warns you before anything expires. Add what you have with you.", optional: true },
  { title: "Drivers", heading: "Add your drivers", text: "We track each licence's expiry and link drivers to the vehicle they use.", optional: true },
  { title: "Preferences", heading: "Make it yours", text: "These are for you, not the whole fleet. Alerts and layout follow your account; the theme stays on this device.", optional: true },
  { title: "Ready", heading: "Your fleet is ready", text: "Here is where things stand. You can change anything later.", optional: false },
];
const FORM = "setup-form";
const LAST = steps.length - 1;

async function record(body: Record<string, unknown>) {
  const res = await fetch("/api/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "This was not saved. Please try again.");
}

// First-run setup. Every item saves as it is added, so leaving part-way loses nothing and
// coming back resumes at the same step.
export function SetupWizard({ firstName }: { firstName?: string }) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const { data, error, loading, reload } = useData<SetupState>("/api/setup");
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const named = !!data?.fleet?.name && !!data.fleet.operation;
  const completed = !!data?.fleet?.setupCompletedAt;
  const step = chosen ?? (named ? Math.min(data!.fleet!.setupStep, LAST) : 0);
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    heading.current?.focus();
  }, [step]);
  // A closing tab is the one exit the wizard cannot ask about itself.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function go(next: number) {
    moved.current = true;
    setDirty(false);
    setAsking(null);
    setNotice("");
    setChosen(next);
    reload();
    // Only the resume point: losing it costs a click, so it never blocks moving on.
    record({ action: "progress", step: next }).catch(() => {});
  }
  // Anything typed but not saved is asked about before it is left behind.
  const leave = (action: () => void) => (dirty ? setAsking(() => action) : action());
  async function finish(action: "defer" | "complete", href: string) {
    setBusy(true);
    setNotice("");
    try {
      if (!completed) await record({ action });
      router.push(href);
      router.refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Connection lost. Try again.");
      setBusy(false);
    }
  }
  function next() {
    if (step === 1 && !data?.counts.vehicles)
      return setNotice("Add at least one vehicle to continue. You can add the rest later.");
    leave(() => go(step + 1));
  }

  const current = steps[step];
  const ownForm = step === 0 || step === 4;
  // An optional step reads as "Skip" until something has been added in it.
  const skipping = (step === 2 && !data?.counts.onFile) || (step === 3 && !data?.counts.drivers);
  return (
    <div className="onb">
      <WorkspacePreferences />
      <a href="#setup-main" className="skip-link">Skip to setup</a>
      <header className="onb-top">
        <Brand tagline={data?.fleet?.name || undefined} />
        <div>
          <ThemeToggle />
          <button type="button" className="secondary-action" disabled={busy || !data} onClick={() => leave(() => finish("defer", "/dashboard"))}>
            {completed ? "Close setup" : "Finish later"}
          </button>
        </div>
      </header>
      <div className="onb-body">
        <nav className="onb-rail" aria-label="Setup steps">
          <p className="onb-rail-count">Step {step + 1} of {steps.length} <strong>{current.title}</strong></p>
          <div className="onb-meter" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
            <span style={{ width: ((step + 1) / steps.length) * 100 + "%" }} />
          </div>
          <ol>
            {steps.map((s, i) => {
              const done = !!data && [named, data.counts.vehicles > 0, data.counts.required > 0 && data.counts.onFile === data.counts.required, data.counts.drivers > 0, step > 4 || completed, completed][i];
              const reachable = i === 0 || (named && (i === 1 || !!data?.counts.vehicles));
              return (
                <li key={s.title} data-state={i === step ? "current" : done ? "done" : "next"}>
                  <button type="button" disabled={busy || !reachable} aria-current={i === step ? "step" : undefined} onClick={() => i !== step && leave(() => go(i))}>
                    <span className="onb-mark" aria-hidden="true">{done && i !== step ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
                    <span>
                      {s.title}
                      {s.optional && <small>Optional</small>}
                      {done && i !== step && <span className="sr-only"> (done)</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <main className="panel onb-card" id="setup-main">
          {!data ? (
            loading ? <Loading /> : <Failure error={error || "Setup could not be loaded. Please try again."} retry={reload} />
          ) : (
            <>
              <div className="onb-head">
                <h1 ref={heading} tabIndex={-1}>
                  {step === 0 && firstName && !named ? `Welcome, ${firstName}. ` : ""}{current.heading}
                </h1>
                <p>{current.text}</p>
              </div>
              <div className="onb-step" key={step}>
                {step === 0 && <FleetProfileForm id={FORM} fleet={data.fleet} onBusyChange={setBusy} onDirtyChange={setDirty} onSaved={() => go(1)} />}
                {step === 1 && <VehiclesStep operation={data.fleet?.operation ?? null} onDirtyChange={setDirty} onChanged={() => { setNotice(""); reload(); toast.success("Vehicle saved"); }} />}
                {step === 2 && <DocumentsStep onDirtyChange={setDirty} onChanged={() => { reload(); toast.success("Document saved"); }} />}
                {step === 3 && <DriversStep onDirtyChange={setDirty} onChanged={() => { reload(); toast.success("Driver saved"); }} />}
                {step === 4 && <PreferencesStep id={FORM} onBusyChange={setBusy} onSaved={() => go(5)} />}
                {step === LAST && <ReadyStep counts={data.counts} />}
              </div>
              {asking && (
                <div className="discard-confirm" role="alertdialog" aria-labelledby="leave-title" aria-describedby="leave-text">
                  <TriangleAlert size={18} aria-hidden="true" />
                  <div>
                    <strong id="leave-title">You have details that are not saved</strong>
                    <span id="leave-text">Save them first, or leave them behind.</span>
                  </div>
                  <div className="discard-actions">
                    <button type="button" className="secondary-action" autoFocus onClick={() => setAsking(null)}>Keep editing</button>
                    <button type="button" className="danger-action" onClick={() => { const run = asking; setAsking(null); setDirty(false); run(); }}>Discard them</button>
                  </div>
                </div>
              )}
              {notice && <div className="form-feedback error" role="alert">{notice}</div>}
              <footer className="onb-foot">
                {step > 0 ? (
                  <button type="button" className="secondary-action" disabled={busy} onClick={() => leave(() => go(step - 1))}>
                    <ArrowLeft size={15} aria-hidden="true" /> Back
                  </button>
                ) : <span />}
                {step === LAST ? (
                  <div>
                    <button type="button" className="secondary-action" disabled={busy} onClick={() => finish("complete", "/dashboard?tour=1")}>
                      <Compass size={15} aria-hidden="true" /> Show me around
                    </button>
                    <button type="button" className="primary-action" disabled={busy} onClick={() => finish("complete", "/dashboard")}>
                      {busy && <Loader2 size={15} className="spin" />} Go to dashboard
                    </button>
                  </div>
                ) : (
                  <button
                    type={ownForm ? "submit" : "button"}
                    form={ownForm ? FORM : undefined}
                    className={skipping ? "secondary-action" : "primary-action"}
                    disabled={busy}
                    onClick={ownForm ? undefined : next}
                  >
                    {skipping ? "Skip for now" : "Continue"}
                    {busy ? <Loader2 size={15} className="spin" /> : <ArrowRight size={15} aria-hidden="true" />}
                  </button>
                )}
              </footer>
            </>
          )}
        </main>
      </div>
      <Toaster position="top-right" closeButton richColors theme={resolvedTheme === "dark" ? "dark" : "light"} />
    </div>
  );
}
