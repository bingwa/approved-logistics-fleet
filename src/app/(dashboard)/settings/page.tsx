"use client";
import { PageHeader } from "@/components/layout/PageHeader";
import { useState } from "react";
import { useSession } from "next-auth/react";
import {
  Settings as SettingsIcon,
  Globe as GlobeIcon,
  Bell,
  Building2,
  Users,
  Loader2,
  ShieldCheck,
  Check,
} from "lucide-react";
import {
  useData,
  Loading,
  Failure,
  Empty,
  date,
} from "@/components/workspace/shared";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { FormDialog } from "@/components/workspace/FormDialog";
import { FleetProfileForm, type FleetProfile } from "@/components/setup/FleetProfileForm";
import { OPERATIONS } from "@/lib/fleet-profile";
type Preferences = {
  push: boolean;
  maintenance: boolean;
  compliance: boolean;
  fuel: boolean;
  email: boolean;
};
// The details given in setup, editable afterwards by the people who run the fleet.
function FleetDetails() {
  const router = useRouter();
  const { data, error, reload } = useData<{ fleet: FleetProfile | null }>("/api/setup");
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const fleet = data?.fleet;
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Fleet details</h2>
        <Building2 size={20} />
      </div>
      <p>
        Your fleet&apos;s name and type, with the contact and registration details
        printed on reports.
      </p>
      <footer>
        <span className="settings-summary">
          {error
            ? "Could not be loaded"
            : fleet?.name
              ? fleet.name + " · " + (OPERATIONS.find((o) => o.value === fleet.operation)?.title || "")
              : data
                ? "Not added yet"
                : "Loading…"}
        </span>
        <button className="secondary-action" disabled={!data} onClick={() => setOpen(true)}>
          {fleet?.name ? "Edit details" : "Add details"}
        </button>
      </footer>
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        busy={busy}
        noun="change"
        title="Fleet details"
        description="Shown across the workspace and on printed reports."
      >
        {(markDirty) => (
          <>
            <FleetProfileForm
              id="fleet-details"
              fleet={fleet ?? null}
              onBusyChange={setBusy}
              onDirtyChange={markDirty}
              onSaved={() => {
                setOpen(false);
                reload();
                router.refresh();
                toast.success("Fleet details saved");
              }}
            />
            <div className="wizard-footer">
              <span />
              <div>
                <button className="primary-action" form="fleet-details" disabled={busy}>
                  {busy ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                  {busy ? "Saving…" : "Save details"}
                </button>
              </div>
            </div>
          </>
        )}
      </FormDialog>
    </section>
  );
}
type Access = { id: string; name: string; email: string; createdAt: string };
function AccessRequests() {
  const { data, error, loading, reload } = useData<{ requests: Access[] }>(
    "/api/access-requests",
  );
  const [selected, setSelected] = useState<Access | null>(null),
    [role, setRole] = useState("VIEWER"),
    [busy, setBusy] = useState(false),
    [saveError, setSaveError] = useState("");
  async function approve() {
    if (!selected || busy) return;
    setBusy(true);
    setSaveError("");
    try {
      const res = await fetch("/api/access-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selected.id, role }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not approve request");
      setSelected(null);
      reload();
      toast.success("Access approved. This person can now sign in.");
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : "Unable to connect. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Account requests</h2>
        <Users size={18} />
      </div>
      <p className="muted small" style={{ marginBottom: 20 }}>
        Approve only people who should have access to this fleet. New accounts
        stay inactive until you approve them.
      </p>
      {loading ? (
        <Loading />
      ) : error ? (
        <Failure error={error} retry={reload} />
      ) : !data?.requests.length ? (
        <Empty
          title="You're all caught up"
          text="New account requests will appear here for your review."
        />
      ) : (
        data.requests.map((r) => (
          <div className="toggle-row" key={r.id}>
            <div>
              <strong>{r.name}</strong>
              <small>
                {r.email} · {date(r.createdAt)}
              </small>
            </div>
            <button
              className="secondary-action"
              onClick={() => {
                setSelected(r);
                setRole("VIEWER");
                setSaveError("");
              }}
            >
              Review
            </button>
          </div>
        ))
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(v) => {
          if (!v && !busy) setSelected(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve account access</DialogTitle>
            <DialogDescription>
              {selected?.name} · {selected?.email}
            </DialogDescription>
          </DialogHeader>
          <div className="inline-notice">
            This grants access to the entire fleet workspace. Confirm you
            recognise this person before continuing.
          </div>
          <div className="field">
            <label htmlFor="access-role">Permission level</label>
            <select
              id="access-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              disabled={busy}
            >
              <option value="VIEWER">Viewer — view records and reports</option>
              <option value="DRIVER">
                Driver — view and add activity records
              </option>
              <option value="MANAGER">
                Manager — manage vehicles and activity
              </option>
            </select>
          </div>
          {saveError && (
            <div className="form-feedback error" role="alert">
              {saveError}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <button
              className="secondary-action"
              disabled={busy}
              onClick={() => setSelected(null)}
            >
              Cancel
            </button>
            <button
              className="primary-action"
              disabled={busy}
              onClick={approve}
            >
              {busy ? (
                <Loader2 className="spin" size={15} />
              ) : (
                <Check size={15} />
              )}{" "}
              {busy ? "Approving…" : "Approve access"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

type Appearance = {
  density: "comfortable" | "compact";
  reducedMotion: boolean;
};
export default function Page() {
  const { data: session } = useSession();
  const { data, error, loading, reload } = useData<{
    settings: { notifications: Preferences; appearance: Appearance; delivery: { email: boolean } };
  }>("/api/settings");
  const [editor, setEditor] = useState<"notifications" | "appearance" | null>(
      null,
    ),
    [prefs, setPrefs] = useState<Preferences | null>(null),
    [appearance, setAppearance] = useState<Appearance>({
      density: "comfortable",
      reducedMotion: false,
    }),
    [busy, setBusy] = useState(false),
    [saveError, setSaveError] = useState("");
  function edit(kind: "notifications" | "appearance") {
    if (!data) return;
    setPrefs({ ...data.settings.notifications });
    setAppearance({ ...data.settings.appearance });
    setSaveError("");
    setEditor(kind);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaveError("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editor === "notifications"
            ? { notifications: prefs }
            : { appearance },
        ),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      window.dispatchEvent(new Event("mfleet-preferences"));
      toast.success("Preferences saved");
      setEditor(null);
      reload();
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : "Connection lost. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Loading />;
  if (error || !data)
    return <Failure error={error || "Settings unavailable"} retry={reload} />;
  return (
    <>
      <PageHeader subtitle="Account, alerts and viewing preferences" />
      <div className="settings-cards">
        {["ADMIN", "MANAGER"].includes(session?.user.role || "") && <FleetDetails />}
        <section className="panel">
          <div className="panel-heading">
            <h2>Notifications</h2>
            <Bell size={20} />
          </div>
          <p>
            Choose the activity you see in your notification inbox. Read and
            cleared alerts stay that way across visits.
          </p>
          <footer>
            <span className="settings-summary">
              In-app alerts {data.settings.notifications.push ? "on" : "paused"}
            </span>
            <button
              className="secondary-action"
              onClick={() => edit("notifications")}
            >
              Manage alerts
            </button>
          </footer>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>Display & accessibility</h2>
            <SettingsIcon />
          </div>
          <p>
            Choose a comfortable or compact layout and reduce interface motion.
            Preferences follow your account.
          </p>
          <footer>
            <span className="settings-summary">
              {data.settings.appearance.density === "compact"
                ? "Compact"
                : "Comfortable"}{" "}
              layout
            </span>
            <button
              className="secondary-action"
              onClick={() => edit("appearance")}
            >
              Customize
            </button>
          </footer>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>Account & security</h2>
            <ShieldCheck size={20} />
          </div>
          <p>
            Update your name and manage your password. Password resets
            invalidate existing sessions.
          </p>
          <footer>
            <span className="settings-summary">
              {session?.user.role?.toLowerCase()} access
            </span>
            <a className="secondary-action" href="/profile">
              Manage profile
            </a>
          </footer>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>Regional defaults</h2>
            <GlobeIcon />
          </div>
          <p>
            Shared defaults keep financial records and dates consistent across
            your fleet.
          </p>
          <dl className="review-grid">
            <div>
              <dt>Time zone</dt>
              <dd>Africa/Nairobi · EAT</dd>
            </div>
            <div>
              <dt>Currency</dt>
              <dd>Kenyan shilling · KES</dd>
            </div>
            <div>
              <dt>Language</dt>
              <dd>English</dd>
            </div>
            <div>
              <dt>Date format</dt>
              <dd>23 Oct 2026</dd>
            </div>
          </dl>
        </section>
      </div>
      {session?.user.role === "ADMIN" && (
        <div style={{ marginTop: 24 }}>
          <AccessRequests />
        </div>
      )}
      <Dialog
        open={!!editor}
        onOpenChange={(v) => {
          if (!v && !busy) setEditor(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editor === "notifications"
                ? "Notification preferences"
                : "Display & accessibility"}
            </DialogTitle>
            <DialogDescription>
              Changes are saved to your account.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save}>
            {editor === "notifications" && prefs ? (
              <>
                {(
                  [
                    [
                      "push",
                      "In-app notifications",
                      "Show alerts in your workspace inbox.",
                    ],
                    [
                      "maintenance",
                      "Maintenance",
                      "Services due, repairs that keep coming back and rising costs.",
                    ],
                    [
                      "compliance",
                      "Compliance",
                      "Vehicle documents and driving licences to renew.",
                    ],
                    ["fuel", "Fuel", "Vehicles and drivers using more fuel than usual."],
                    ...(data.settings.delivery.email
                      ? ([["email", "Morning email", "What is new, sent about 6 am. Nothing new, no email."]] as const)
                      : []),
                  ] as const
                ).map(([key, title, description]) => (
                  <div className="toggle-row" key={key}>
                    <div>
                      <strong id={"pref-" + key}>{title}</strong>
                      <small>{description}</small>
                    </div>
                    <Switch
                      aria-labelledby={"pref-" + key}
                      checked={prefs[key]}
                      disabled={busy || (key !== "push" && !prefs.push)}
                      onCheckedChange={(value) =>
                        setPrefs({ ...prefs, [key]: value })
                      }
                    />
                  </div>
                ))}
                <p className="inline-notice">
                  {data.settings.delivery.email
                    ? "SMS alerts are not available yet."
                    : "Email and SMS alerts are not set up for this workspace yet."}
                </p>
              </>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="density">Content density</label>
                  <select
                    id="density"
                    value={appearance.density}
                    disabled={busy}
                    onChange={(e) =>
                      setAppearance({
                        ...appearance,
                        density: e.target.value as Appearance["density"],
                      })
                    }
                  >
                    <option value="comfortable">
                      Comfortable — more breathing room
                    </option>
                    <option value="compact">
                      Compact — more records on screen
                    </option>
                  </select>
                </div>
                <div className="toggle-row">
                  <div>
                    <strong id="motion-label">Reduce motion</strong>
                    <small>Minimize animations and smooth scrolling.</small>
                  </div>
                  <Switch
                    aria-labelledby="motion-label"
                    checked={appearance.reducedMotion}
                    disabled={busy}
                    onCheckedChange={(v) =>
                      setAppearance({ ...appearance, reducedMotion: v })
                    }
                  />
                </div>
                <p className="inline-notice">
                  Your device’s reduced-motion preference is also respected.
                </p>
              </>
            )}
            {saveError && (
              <div role="alert" className="form-feedback error">
                {saveError}
              </div>
            )}
            <div className="wizard-footer">
              <button
                type="button"
                className="secondary-action"
                disabled={busy}
                onClick={() => setEditor(null)}
              >
                Cancel
              </button>
              <button className="primary-action" disabled={busy}>
                {busy && <Loader2 size={16} className="spin" />}
                {busy ? "Saving…" : "Save preferences"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
