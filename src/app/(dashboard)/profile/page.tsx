"use client";
import { PageHeader } from "@/components/layout/PageHeader";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { UserRound, ShieldCheck, ArrowUpRight, Loader2 } from "lucide-react";
import { useData, Loading, Failure, date } from "@/components/workspace/shared";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
type Profile = {
  user: {
    name: string;
    email: string;
    createdAt: string;
    stats: { maintenanceRecords: number; complianceDocuments: number };
  };
};
export default function Page() {
  const { data, error, loading, reload } = useData<Profile>("/api/profile"),
    { data: session, update } = useSession();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [saveError, setSaveError] = useState("");
  useEffect(() => {
    if (data) setName(data.user.name || "");
  }, [data]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !data) return;
    setBusy(true);
    setSaveError("");
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: data.user.email }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not save profile");
      await update();
      toast.success("Your profile has been updated");
      setOpen(false);
      reload();
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : "Connection lost. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <section className="panel">
        <Loading />
      </section>
    );
  if (error || !data)
    return <Failure error={error || "Profile unavailable"} retry={reload} />;
  return (
    <>
      <PageHeader subtitle="Your name, contact details and password" />
      <div className="content-grid">
        <section className="panel">
          <div className="panel-heading">
            <h2>Personal details</h2>
            <span className="detail-icon">
              <UserRound size={18} />
            </span>
          </div>
          <dl className="review-grid">
            <div>
              <dt>Full name</dt>
              <dd>{data.user.name}</dd>
            </div>
            <div>
              <dt>Email address</dt>
              <dd>{data.user.email}</dd>
            </div>
          </dl>
          <button
            className="primary-action"
            onClick={() => {
              setName(data.user.name);
              setSaveError("");
              setOpen(true);
            }}
          >
            Edit profile
          </button>
          <Dialog
            open={open}
            onOpenChange={(v) => {
              if (!busy) setOpen(v);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit personal details</DialogTitle>
                <DialogDescription>
                  Keep your name up to date across the workspace.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={save} style={{ maxWidth: 520 }} aria-busy={busy}>
                <div className="field">
                  <label htmlFor="name">Full name</label>
                  <input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="name"
                    disabled={busy}
                  />
                </div>
                <div className="field">
                  <label htmlFor="email">Email address</label>
                  <input
                    id="email"
                    value={data.user.email}
                    readOnly
                    aria-describedby="email-help"
                  />
                  <small id="email-help">
                    Contact your administrator to change your sign-in email.
                  </small>
                </div>
                {saveError && (
                  <div className="form-feedback error" role="alert">
                    {saveError}
                  </div>
                )}
                <button
                  className="primary-action"
                  disabled={
                    busy ||
                    name.trim() === data.user.name ||
                    name.trim().length < 2
                  }
                >
                  {busy && <Loader2 size={16} className="spin" />}
                  {busy ? "Saving…" : "Save changes"}
                </button>
              </form>
            </DialogContent>
          </Dialog>
        </section>
        <aside className="content-rail">
          <section className="panel">
            <div className="panel-heading">
              <h2>Account & security</h2>
              <ShieldCheck size={19} />
            </div>
            <dl className="details-grid">
              <div>
                <dt>Access level</dt>
                <dd style={{ textTransform: "capitalize" }}>
                  {session?.user.role?.toLowerCase()}
                </dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{date(data.user.createdAt)}</dd>
              </div>
            </dl>
            <hr className="section-rule" />
            <p className="muted small" style={{ marginBottom: 18 }}>
              Use a secure email link to change your password. Existing sessions
              will be signed out.
            </p>
            <Link className="secondary-action" href="/auth/forgot-password">
              Reset password <ArrowUpRight size={15} />
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
