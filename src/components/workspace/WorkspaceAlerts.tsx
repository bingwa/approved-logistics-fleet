"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Fuel,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Failure, read, toneOf, useData } from "./shared";
import { toast } from "sonner";
type Alert = {
  id: string;
  type: string;
  title: string;
  message: string;
  actionUrl: string;
  priority: string;
  isRead: boolean;
  createdAt: string;
};
const typeIcons: Record<string, typeof Bell> = {
  COMPLIANCE: ShieldAlert,
  MAINTENANCE: Wrench,
  FUEL: Fuel,
};
// Short relative time: "Just now", "12 min ago", "3 h ago", "2 d ago", then the date.
function ago(value: string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 1440) return Math.round(minutes / 60) + " h ago";
  if (minutes < 10080) return Math.round(minutes / 1440) + " d ago";
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Nairobi",
  });
}
function AlertPanel({
  close,
  onUnread,
}: {
  close: () => void;
  onUnread: (n: number) => void;
}) {
  const { data, error, loading, reload } = useData<{
      notifications: Alert[];
      paused: boolean;
    }>("/api/notifications"),
    router = useRouter();
  const [busy, setBusy] = useState(false),
    [view, setView] = useState<"unread" | "all">("unread"),
    [actionError, setActionError] = useState(""),
    [cleared, setCleared] = useState<string[]>([]);
  const all = data?.notifications || [],
    unread = all.filter((a) => !a.isRead),
    items = view === "unread" ? unread : all;
  useEffect(() => {
    if (data) onUnread(unread.length);
  }, [data, unread.length, onUnread]);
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
      if (!res.ok) throw new Error("Could not update notifications. Try again.");
      if (action === "clear") setCleared(ids);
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
      <header className="notif-head">
        <h2 id="notifications-title">Notifications</h2>
        <div className="notif-tools">
          <button
            type="button"
            className="notif-tool"
            aria-label="Refresh notifications"
            title="Refresh"
            disabled={loading || busy}
            onClick={reload}
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            className="notif-tool"
            aria-label="Mark all as read"
            title="Mark all as read"
            disabled={busy || !unread.length}
            onClick={async () => {
              if (await act("read", unread.map((a) => a.id)))
                toast.success("All notifications marked as read");
            }}
          >
            <CheckCheck size={17} />
          </button>
          <PopoverClose
            className="notif-tool"
            aria-label="Close notifications"
            title="Close"
          >
            <X size={17} />
          </PopoverClose>
        </div>
      </header>
      <div className="segmented" role="tablist" aria-label="Show notifications">
        {(
          [
            ["unread", "Unread", unread.length],
            ["all", "All", all.length],
          ] as const
        ).map(([value, name, count]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={view === value}
            onClick={() => setView(value)}
          >
            {name}
            {!loading && <span className="segmented-count">{count}</span>}
          </button>
        ))}
      </div>
      {actionError && (
        <div className="notif-error" role="alert">
          {actionError}
        </div>
      )}
      <div className="notif-body" role="tabpanel" aria-busy={loading}>
        {loading ? (
          <div className="notif-skeleton" aria-label="Loading notifications">
            <span />
            <span />
            <span />
          </div>
        ) : error ? (
          <Failure error={error} retry={reload} />
        ) : !items.length ? (
          <div className="notif-empty">
            <span className="notif-empty-icon">
              {data?.paused ? <BellOff size={22} /> : <Bell size={22} />}
            </span>
            <strong>
              {data?.paused
                ? "Notifications are paused"
                : view === "unread"
                  ? "All caught up!"
                  : "No notifications yet"}
            </strong>
            <p>
              {data?.paused ? (
                <>
                  Turn on in-app reminders in{" "}
                  <Link href="/settings" onClick={close}>
                    Settings
                  </Link>
                  .
                </>
              ) : view === "unread" ? (
                "No unread notifications at the moment."
              ) : (
                "Document and service reminders will appear here."
              )}
            </p>
          </div>
        ) : (
          <ul className="notif-list">
            {items.map((a) => {
              const Icon = typeIcons[a.type] || Bell;
              return (
                <li
                  className="notif-item"
                  data-unread={!a.isRead || undefined}
                  key={a.id}
                >
                  <span className="notif-icon" data-tone={toneOf(a.priority)}>
                    <Icon size={17} aria-hidden="true" />
                  </span>
                  <button
                    type="button"
                    className="notif-main"
                    onClick={() => open(a)}
                    disabled={busy}
                  >
                    <strong>{a.title}</strong>
                    <span>{a.message}</span>
                    <time dateTime={a.createdAt}>
                      {!a.isRead && <i className="unread-dot" aria-label="Unread" />}
                      {ago(a.createdAt)}
                    </time>
                  </button>
                  <div className="notif-item-tools">
                    <button
                      type="button"
                      className="notif-tool"
                      aria-label={(a.isRead ? "Mark unread: " : "Mark as read: ") + a.title}
                      title={a.isRead ? "Mark unread" : "Mark as read"}
                      disabled={busy}
                      onClick={() => act(a.isRead ? "unread" : "read", [a.id])}
                    >
                      <Check size={15} />
                    </button>
                    <button
                      type="button"
                      className="notif-tool"
                      aria-label={"Clear: " + a.title}
                      title="Clear"
                      disabled={busy}
                      onClick={() => act("clear", [a.id])}
                    >
                      <X size={15} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <footer className="notif-foot">
        {cleared.length > 0 ? (
          <button
            type="button"
            className="notif-foot-action"
            onClick={() => act("restore", cleared)}
            disabled={busy}
          >
            <Undo2 size={15} />
            Undo clear
          </button>
        ) : (
          <button
            type="button"
            className="notif-foot-action"
            disabled={busy || !all.length}
            onClick={() => act("clear", all.map((a) => a.id))}
          >
            <Trash2 size={15} />
            Clear history
          </button>
        )}
      </footer>
    </>
  );
}
export function WorkspaceAlerts() {
  const [open, setOpen] = useState(false),
    [unread, setUnread] = useState(0);
  // The bell carries the unread count; refresh it on load and when the window regains focus.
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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="header-tool bell-action"
          data-tour="alerts"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell size={16} />
          {unread > 0 && (
            <span className="bell-count" aria-hidden="true">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="notif-panel"
        aria-labelledby="notifications-title"
      >
        <AlertPanel close={() => setOpen(false)} onUnread={setUnread} />
      </PopoverContent>
    </Popover>
  );
}
