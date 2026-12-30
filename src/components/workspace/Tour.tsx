"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, ArrowRight, Check, Compass, MousePointerClick, X } from "lucide-react";
import { toast } from "sonner";
import { useMediaQuery, PHONE_QUERY } from "@/components/ui/use-media-query";

type Step = {
  // The page this step belongs to; the tour goes there if needed.
  path?: string;
  // data-tour names, first visible one wins (a phone shows the menu button, not the sidebar).
  target: string[];
  title: string;
  text: string;
  // Something to try. The step completes itself once it is done; Next always works too.
  task?: { hint: string; opens?: boolean; goesTo?: string };
  hideFor?: string[];
};
const tour: Step[] = [
  {
    path: "/dashboard",
    target: ["coverage"],
    title: "Start with what can legally work",
    text: "This card counts vehicles with a missing or expired document. Green means every vehicle is covered today; red means at least one is not.",
  },
  {
    path: "/dashboard",
    target: ["new-record"],
    title: "Record anything from here",
    text: "Fill-ups, services and documents all start with this button.",
    task: { hint: "Open the menu to see the choices, then close it.", opens: true },
    hideFor: ["VIEWER"],
  },
  {
    target: ["nav", "menu"],
    title: "Everything has its own page",
    text: "Fleet holds vehicles and drivers. Records holds fuel, maintenance and compliance.",
    task: { hint: "Open Records, then choose Compliance.", goesTo: "/compliance" },
  },
  {
    path: "/compliance",
    target: ["matrix"],
    title: "Every document at a glance",
    text: "Each vehicle is a row, and each paper it must carry is a column. Gaps and expiry dates show up here first.",
  },
  {
    target: ["search"],
    title: "Find anything fast",
    text: "Search by number plate, driver, phone number or page. On a computer, Ctrl K opens it from anywhere.",
    task: { hint: "Open the search, then close it.", opens: true },
  },
  {
    target: ["alerts"],
    title: "Alerts come to you",
    text: "Documents due within 30 days and upcoming services appear here. The number shows what you have not read.",
  },
  {
    target: ["account"],
    title: "Your account, and this tour",
    text: "Change your profile, alerts and display here. You can also take this tour again whenever you like.",
  },
];
const OPEN_LAYER = '[role="dialog"][data-state="open"], [role="menu"][data-state="open"]';
const START = "mfleet-tour-start";
export const startTour = () => window.dispatchEvent(new Event(START));

type Box = { top: number; left: number; width: number; height: number };
function find(names: string[]): HTMLElement | null {
  for (const name of names)
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) return el;
    }
  return null;
}

// A guided walk through the real workspace. It points at live controls and lets people use
// them; it is offered once per person, never blocks the way out, and can be replayed.
export function Tour() {
  const router = useRouter();
  const path = usePathname();
  const phone = useMediaQuery(PHONE_QUERY);
  const { data: session } = useSession();
  const role = session?.user?.role || "";
  const steps = tour.filter((s) => !s.hideFor?.includes(role));
  const [index, setIndex] = useState<number | null>(null);
  const [offer, setOffer] = useState(false);
  const [box, setBox] = useState<Box | null>(null);
  const [covered, setCovered] = useState(false);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const step = index === null ? null : steps[index];
  const last = index === steps.length - 1;

  const markSeen = useCallback(() => {
    setOffer(false);
    fetch("/api/tour", { method: "POST" }).catch(() => {});
  }, []);
  const start = useCallback(() => {
    setOffer(false);
    setIndex(0);
  }, []);
  const end = useCallback((finished: boolean) => {
    setIndex(null);
    markSeen();
    toast.success(finished ? "That's the tour. You're ready to go." : "Tour closed", {
      description: "Replay it from your account menu.",
    });
  }, [markSeen]);
  const move = useCallback((to: number) => {
    if (to >= steps.length) end(true);
    else setIndex(Math.max(0, to));
  }, [steps.length, end]);

  useEffect(() => {
    let alive = true;
    fetch("/api/tour", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => alive && body && !body.seen && setOffer(true))
      .catch(() => {});
    window.addEventListener(START, start);
    return () => {
      alive = false;
      window.removeEventListener(START, start);
    };
  }, [start]);
  // Setup's last screen hands over with ?tour=1.
  useEffect(() => {
    if (path !== "/dashboard" || new URLSearchParams(window.location.search).get("tour") !== "1") return;
    window.history.replaceState(null, "", "/dashboard");
    start();
  }, [path, start]);

  useEffect(() => {
    opened.current = false;
    setBox(null);
    setPlace(null);
    if (step?.path && step.path !== path) router.push(step.path);
    // Only when the step changes: the page may move on by itself during a task.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);
  useEffect(() => {
    if (index !== null && step?.task?.goesTo && path.startsWith(step.task.goesTo)) move(index + 1);
  }, [path, index, step, move]);

  // Follow the target: pages load, sections move, and menus open over it.
  useEffect(() => {
    if (!step || index === null) return;
    let shown: HTMLElement | null = null;
    const track = () => {
      const layer = !!document.querySelector(OPEN_LAYER);
      setCovered(layer);
      if (step.task?.opens) {
        if (layer) opened.current = true;
        else if (opened.current) return move(index + 1);
      }
      const el = find(step.target);
      if (el && el !== shown) {
        shown = el;
        const r = el.getBoundingClientRect();
        if (r.top < 70 || r.bottom > window.innerHeight - 20) el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "center" });
      }
      const r = el?.getBoundingClientRect();
      const top = r ? Math.max(r.top - 6, 4) : 0;
      // A tall target (the sidebar, a long table) is outlined only as far as the screen goes.
      const next = r && { top, left: Math.max(r.left - 6, 4), width: Math.min(r.width + 12, window.innerWidth - 8), height: Math.min(r.bottom + 6, window.innerHeight - 4) - top };
      setBox((b) => (!next ? null : b && b.top === next.top && b.left === next.left && b.width === next.width && b.height === next.height ? b : next));
    };
    track();
    const timer = window.setInterval(track, 150);
    window.addEventListener("resize", track);
    window.addEventListener("scroll", track, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", track);
      window.removeEventListener("scroll", track, true);
    };
  }, [step, index, move]);

  // The card goes beside its target, wherever there is room for it.
  useLayoutEffect(() => {
    const el = card.current;
    if (!el || phone) return setPlace(null);
    const { offsetWidth: w, offsetHeight: h } = el, gap = 14, vw = window.innerWidth, vh = window.innerHeight;
    const clamp = (v: number, max: number) => Math.max(12, Math.min(v, max - 12));
    if (!box) return setPlace({ top: (vh - h) / 2, left: (vw - w) / 2 });
    const middle = clamp(box.left + box.width / 2 - w / 2, vw - w);
    if (box.top + box.height + gap + h < vh) setPlace({ top: box.top + box.height + gap, left: middle });
    else if (box.left + box.width + gap + w < vw) setPlace({ top: clamp(box.top, vh - h), left: box.left + box.width + gap });
    else if (box.top - gap - h > 0) setPlace({ top: box.top - gap - h, left: middle });
    else setPlace({ top: vh - h - 24, left: vw - w - 24 });
  }, [box, index, phone, covered]);

  const visible = !!step && !covered;
  useEffect(() => {
    if (visible) card.current?.focus({ preventScroll: true });
  }, [visible, index]);
  useEffect(() => {
    if (!visible || index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, index, end]);

  if (offer && index === null && path === "/dashboard")
    return (
      <aside className="tour-offer" aria-label="Workspace tour">
        <span className="menu-item-icon" aria-hidden="true"><Compass size={16} /></span>
        <div>
          <strong>New to m-fleet?</strong>
          <p>See where everything is in {steps.length} short steps. You can stop at any time.</p>
          <div>
            <button type="button" className="primary-action" onClick={start}>Take the tour</button>
            <button type="button" className="text-action" onClick={markSeen}>No thanks</button>
          </div>
        </div>
      </aside>
    );
  if (!step || index === null || covered) return null;

  // Four panels dim the page and leave the target itself clear and clickable.
  const shade = box
    ? [
        { top: 0, left: 0, right: 0, height: box.top },
        { top: box.top + box.height, left: 0, right: 0, bottom: 0 },
        { top: box.top, left: 0, width: box.left, height: box.height },
        { top: box.top, left: box.left + box.width, right: 0, height: box.height },
      ]
    : [{ inset: 0 }];
  const lower = !!box && box.top + box.height / 2 > (typeof window === "undefined" ? 0 : window.innerHeight / 2);
  return (
    <div className="tour">
      {shade.map((s, i) => <div className="tour-shade" key={i} style={s} />)}
      {box && <div className="tour-ring" style={box} />}
      <div
        className="tour-card"
        ref={card}
        role="dialog"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        data-edge={phone ? (lower ? "top" : "bottom") : undefined}
        style={phone ? undefined : place ? { top: place.top, left: place.left } : { visibility: "hidden" }}
      >
        <div className="tour-head">
          <span>{index + 1} of {steps.length}</span>
          <button type="button" className="icon-action" aria-label="Close the tour" onClick={() => end(false)}><X size={16} /></button>
        </div>
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-text">{step.text}</p>
        {step.task && (
          <p className="tour-task"><MousePointerClick size={15} aria-hidden="true" /> <span><b>Try it:</b> {step.task.hint}</span></p>
        )}
        <div className="tour-foot">
          <button type="button" className="text-action" onClick={() => end(false)} hidden={last}>Skip tour</button>
          <div>
            {index > 0 && (
              <button type="button" className="secondary-action" aria-label="Previous step" onClick={() => move(index - 1)}><ArrowLeft size={15} /></button>
            )}
            <button
              type="button"
              className={step.task ? "secondary-action" : "primary-action"}
              onClick={() => (step.task?.goesTo ? router.push(step.task.goesTo) : move(index + 1))}
            >
              {last ? <>Finish <Check size={15} aria-hidden="true" /></> : <>Next <ArrowRight size={15} aria-hidden="true" /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
