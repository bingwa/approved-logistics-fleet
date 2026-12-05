"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  ArrowUpRight,
  CheckCheck,
  Check,
  Trash2,
  RefreshCw,
  Undo2,
} from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useData, Loading, Failure, Empty, Status, read } from "./shared";
import { toast } from "sonner";
type Alert = {
  id: string;
  title: string;
  message: string;
  actionUrl: string;
  priority: string;
  isRead: boolean;
};
function AlertList({ close }: { close: () => void }) {
  const { data, error, loading, reload } = useData<{
      notifications: Alert[];
      paused: boolean;
    }>("/api/notifications"),
    router = useRouter();
  const [busy, setBusy] = useState(false),
    [filter, setFilter] = useState("all"),
    [actionError, setActionError] = useState(""),
    [cleared, setCleared] = useState<string[]>([]);
  const all = data?.notifications || [],
    items = all.filter((a) => filter !== "unread" || !a.isRead);
  async function act(action: string, ids: string[]) {
    if (busy || !ids.length) return false;
    setBusy(true);
    setActionError("");
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ids }),
      });
      if (!res.ok)
        throw new Error("Could not update notifications. Try again.");
      if (action === "clear") {
        setCleared(ids);
        toast.success(
          ids.length === 1 ? "Notification cleared" : "Notifications cleared",
        );
      }
      if (action === "restore") setCleared([]);
      reload();
      return true;
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Connection lost");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function open(a: Alert) {
    if (!a.isRead) await act("read", [a.id]);
    const url = new URL(a.actionUrl, window.location.origin);
    if (url.origin !== window.location.origin) return;
    close();
    router.push(url.pathname + url.search);
  }
  return (
    <>
      <div className="notification-toolbar">
        <div className="notification-segment">
          <button
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            All {all.length}
          </button>
          <button
            aria-pressed={filter === "unread"}
            onClick={() => setFilter("unread")}
          >
            Unread {all.filter((a) => !a.isRead).length}
          </button>
        </div>
        <button
          className="icon-action"
          aria-label="Refresh notifications"
          disabled={loading || busy}
          onClick={reload}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      {actionError && (
        <div className="form-feedback error" role="alert">
          {actionError}
        </div>
      )}
      {loading ? (
        <Loading />
      ) : error ? (
        <Failure error={error} retry={reload} />
      ) : !items.length ? (
        <Empty
          title={
            data?.paused
              ? "Notifications are paused"
              : filter === "unread"
                ? "You’re all caught up"
                : "Your inbox is clear"
          }
          text={
            data?.paused
              ? "Enable in-app notifications in Settings to see fleet reminders."
              : "Important fleet updates will appear here."
          }
        />
      ) : (
        <div className="notification-list">
          {items.map((a) => (
            <article
              className={"notification-item " + (!a.isRead ? "unread" : "")}
              key={a.id}
            >
              <div className="notification-title">
                <Status value={a.priority} />
                {!a.isRead && (
                  <span className="unread-dot" aria-label="Unread" />
                )}
              </div>
              <h3>{a.title}</h3>
              <p>{a.message}</p>
              <div className="notification-actions">
                <button
                  className="text-action"
                  onClick={() => open(a)}
                  disabled={busy}
                >
                  Open record <ArrowUpRight size={14} />
                </button>
                <button
                  className="icon-action"
                  aria-label={
                    (a.isRead ? "Mark unread: " : "Mark as read: ") + a.title
                  }
                  title={a.isRead ? "Mark unread" : "Mark as read"}
                  disabled={busy}
                  onClick={() => act(a.isRead ? "unread" : "read", [a.id])}
                >
                  <Check size={15} />
                </button>
                <button
                  className="icon-action"
                  aria-label={"Clear: " + a.title}
                  title="Clear notification"
                  disabled={busy}
                  onClick={() => act("clear", [a.id])}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="wizard-footer">
        {cleared.length > 0 ? (
          <button
            className="text-action"
            onClick={() => act("restore", cleared)}
            disabled={busy}
          >
            <Undo2 size={15} />
            Undo clear
          </button>
        ) : (
          <span className="muted small">Your notifications</span>
        )}
        <div>
          <button
            className="secondary-action"
            disabled={busy || !all.some((a) => !a.isRead)}
            onClick={() =>
              act(
                "read",
                all.filter((a) => !a.isRead).map((a) => a.id),
              )
            }
          >
            <CheckCheck size={15} />
            Read all
          </button>
          <button
            className="secondary-action"
            disabled={busy || !all.length}
            onClick={() =>
              act(
                "clear",
                all.map((a) => a.id),
              )
            }
          >
            <Trash2 size={15} />
            Clear all
          </button>
        </div>
      </div>
    </>
  );
}
export function WorkspaceAlerts() {
  const [open, setOpen] = useState(false),
    [unread, setUnread] = useState(0);
  // The bell carries the unread count; refresh it on load, when the inbox closes and on focus.
  useEffect(() => {
    if (open) return;
    let active = true;
    const refresh = () =>
      read<{ notifications: Alert[] }>("/api/notifications")
        .then((d) => {
          if (active) setUnread(d.notifications.filter((a) => !a.isRead).length);
        })
        .catch(() => {});
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          className="icon-action bell-action"
          aria-label={
            unread ? `Notifications, ${unread} unread` : "Notifications"
          }
        >
          <Bell size={19} />
          {unread > 0 && (
            <span className="bell-count" aria-hidden="true">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Notifications</DialogTitle>
          <DialogDescription>
            Review updates, act on a record, or clear your inbox.
          </DialogDescription>
        </DialogHeader>
        {open && <AlertList close={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
