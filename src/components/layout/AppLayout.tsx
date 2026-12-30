"use client";
import { WorkspacePreferences } from "@/components/workspace/WorkspacePreferences";
import { WorkspaceAlerts } from "@/components/workspace/WorkspaceAlerts";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useTheme } from "next-themes";
import {
  LayoutDashboard,
  Truck,
  UsersRound,
  FolderOpen,
  Fuel,
  Wrench,
  ShieldCheck,
  ChartNoAxesCombined,
  Settings,
  Menu,
  LogOut,
  UserRound,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Maximize2,
  Minimize2,
  Compass,
  House,
  ClipboardCheck,
  Route,
  Banknote,
} from "lucide-react";
import { Brand } from "@/components/auth/AuthScreen";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { HeaderSlotContext } from "./PageHeader";
import { SearchPalette } from "./SearchPalette";
import { ThemeToggle } from "./ThemeToggle";
import { Tour, startTour } from "@/components/workspace/Tour";
import { Toaster } from "sonner";
type NavLink = readonly [string, string, typeof Truck];
type NavGroup = { id: string; label: string; icon: typeof Truck; items: NavLink[] };
type NavEntry = { link: NavLink } | { group: NavGroup };
// Overview and Reports stand alone; the fleet and its records open into their pages.
const nav: NavEntry[] = [
  { link: ["/dashboard", "Overview", LayoutDashboard] },
  {
    group: {
      id: "fleet",
      label: "Fleet",
      icon: Truck,
      items: [
        ["/vehicles", "Vehicles", Truck],
        ["/drivers", "Drivers", UsersRound],
      ],
    },
  },
  {
    group: {
      id: "income",
      label: "Income",
      icon: Banknote,
      items: [
        ["/trips", "Trips", Route],
        ["/takings", "Daily takings", Banknote],
      ],
    },
  },
  {
    group: {
      id: "records",
      label: "Records",
      icon: FolderOpen,
      items: [
        ["/fuel", "Fuel records", Fuel],
        ["/maintenance", "Maintenance", Wrench],
        ["/compliance", "Compliance", ShieldCheck],
        ["/review", "Review list", ClipboardCheck],
      ],
    },
  },
  { link: ["/reports", "Reports", ChartNoAxesCombined] },
];
// Only fleet managers check entries and see what matatus hand over.
const managerPages = ["/review", "/takings"];
// Trucks earn by the trip and matatus by the day, so a fleet of one kind is not shown the other's page.
const pagesNotFor: Record<string, string> = { LOGISTICS: "/takings", SACCO: "/trips" };
const navigation = nav.flatMap((e) => ("link" in e ? [e.link] : e.group.items));
const titles: Record<string, string> = { "/settings": "Settings", "/profile": "Your profile" };
const pageHints: Record<string, string> = {
  "/dashboard": "Fleet status, costs and what needs attention",
  "/vehicles": "Fleet register, road status and compliance",
  "/drivers": "Contacts, licences and assignments",
  "/trips": "Loads, customers and deliveries",
  "/takings": "What each matatu hands over",
  "/fuel": "Fill-ups, fuel economy and cost",
  "/maintenance": "Services, repairs and schedules",
  "/compliance": "Documents, expiry and coverage",
  "/review": "Entries saved with a warning",
  "/reports": "Period figures and exports",
  "/settings": "Workspace preferences and access",
  "/profile": "Your name, contact details and password",
};
const searchPages = [
  ...navigation.map(([href, title]) => ({ href, title, hint: pageHints[href] || "" })),
  ...Object.entries(titles).map(([href, title]) => ({ href, title, hint: pageHints[href] || "" })),
];
const detailNames: Record<string, string> = { "/vehicles": "Vehicle profile", "/drivers": "Driver profile" };
const roleNames: Record<string, string> = {
  ADMIN: "Administrator",
  MANAGER: "Fleet manager",
  DRIVER: "Driver",
  VIEWER: "Viewer",
  USER: "Team member",
};
const isActive = (path: string, href: string) => path === href || path.startsWith(href + "/");

// Where the page sits: Home, then its group, its section, and a detail page beneath it.
function crumbsFor(path: string): { label: string; href?: string }[] {
  for (const entry of nav) {
    const links = "link" in entry ? [entry.link] : entry.group.items;
    const link = links.find(([href]) => isActive(path, href));
    if (!link) continue;
    const [href, label] = link;
    const trail: { label: string; href?: string }[] = [];
    if ("group" in entry) trail.push({ label: entry.group.label });
    if (path === href) trail.push({ label });
    else trail.push({ label, href }, { label: detailNames[href] || "Details" });
    return trail;
  }
  return [{ label: titles[path] || "Your profile" }];
}

// Collapsed sidebar: a group's pages open beside its icon on hover, focus or click.
function NavFlyout({ group, path }: { group: NavGroup; path: string }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const byHover = useRef(false);
  const show = () => {
    window.clearTimeout(timer.current);
    byHover.current = true;
    setOpen(true);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), 160);
  };
  useEffect(() => setOpen(false), [path]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const active = group.items.some(([href]) => isActive(path, href));
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        byHover.current = false;
        setOpen(value);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="nav-group-toggle"
          data-active={active || undefined}
          aria-label={group.label}
          onMouseEnter={show}
          onMouseLeave={hide}
        >
          <group.icon size={18} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={14}
        className="nav-flyout"
        onMouseEnter={show}
        onMouseLeave={hide}
        // Hover only reveals the pages; keyboard and click users get focus inside.
        onOpenAutoFocus={(e) => {
          if (byHover.current) e.preventDefault();
        }}
      >
        <p className="nav-flyout-label">{group.label}</p>
        {group.items.map(([href, label, Icon]) => (
          <Link
            key={href}
            href={href}
            className="nav-flyout-link"
            aria-current={isActive(path, href) ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function FullscreenToggle() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  return (
    <button
      type="button"
      className="header-tool header-tool-wide"
      aria-label={full ? "Exit full screen" : "Enter full screen"}
      title={full ? "Exit full screen" : "Full screen"}
      onClick={() => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => {});
      }}
    >
      {full ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
    </button>
  );
}

export function AppLayout({
  children,
  fleetName,
  operation,
}: {
  children: React.ReactNode;
  fleetName?: string | null;
  operation?: string | null;
}) {
  const path = usePathname();
  const router = useRouter();
  const contentRef = useRef<HTMLElement>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [backSlot, setBackSlot] = useState<HTMLElement | null>(null);
  const [subtitleSlot, setSubtitleSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    try {
      setSidebarCollapsed(
        window.localStorage.getItem("mfleet-sidebar-collapsed") === "true",
      );
    } catch {
      // Keep the expanded sidebar when browser storage is unavailable.
    }
  }, []);
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
    setOpen(false);
    // The group holding the current page opens; groups the user opened stay open.
    const current = nav.find(
      (e) => "group" in e && e.group.items.some(([href]) => isActive(path, href)),
    );
    if (current && "group" in current)
      setOpenGroups((g) => ({ ...g, [current.group.id]: true }));
  }, [path]);
  const { data: session } = useSession();
  const { resolvedTheme } = useTheme();
  const userName = session?.user?.name || "Your account";
  const userEmail = session?.user?.email || "";
  const manager = ["ADMIN", "MANAGER"].includes(session?.user?.role || "");
  const allowed = (href: string) =>
    (manager || !managerPages.includes(href)) && pagesNotFor[operation || ""] !== href;
  const userRole = roleNames[session?.user?.role || ""] || "Team member";
  const userInitials =
    (session?.user?.name || "m fleet")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "MF";
  function updateSidebarCollapsed(collapsed: boolean) {
    setSidebarCollapsed(collapsed);
    try {
      window.localStorage.setItem("mfleet-sidebar-collapsed", String(collapsed));
    } catch {
      // The current session still keeps the selected width.
    }
  }
  const title =
    navigation.find(([href]) => isActive(path, href))?.[1] || titles[path] || "Your profile";
  const crumbs = crumbsFor(path);
  const profileMenu = (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="user-chip"
          data-tour="account"
          aria-label={`Account menu for ${userName}`}
          data-active={path === "/profile" || path === "/settings" ? "true" : undefined}
        >
          <span className="user-chip-avatar" aria-hidden="true">
            {userInitials}
          </span>
          <span className="user-chip-copy">
            <strong>{userName}</strong>
            <small>
              <ShieldCheck size={12} aria-hidden="true" />
              {userRole}
            </small>
          </span>
          <ChevronDown size={14} className="profile-chevron" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="profile-menu" side="bottom" align="end" sideOffset={8}>
        <DropdownMenuLabel className="profile-menu-head">
          <strong>{userName}</strong>
          {userEmail && <small>{userEmail}</small>}
          <span className="role-badge">{userRole}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/profile")}>
          <UserRound size={16} aria-hidden="true" />
          Your profile
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push("/settings")}>
          <Settings size={16} aria-hidden="true" />
          Workspace settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => window.setTimeout(startTour)}>
          <Compass size={16} aria-hidden="true" />
          Take the tour
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="menu-item-danger"
          onSelect={() => signOut({ callbackUrl: "/auth/signin" })}
        >
          <LogOut size={16} aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const navLink = ([href, label, Icon]: NavLink, collapsed: boolean, sub = false) => (
    <Link
      key={href}
      href={href}
      className={sub ? "nav-sublink" : undefined}
      aria-current={isActive(path, href) ? "page" : undefined}
      title={collapsed ? label : undefined}
      onClick={() => setOpen(false)}
    >
      {!sub && <Icon size={18} aria-hidden="true" />}
      <span className="nav-label-text">{label}</span>
    </Link>
  );
  const renderSidebar = (collapsed: boolean, location: "desktop" | "mobile") => (
    <>
      <div className="sidebar-brand-row">
        <Brand tagline={fleetName || undefined} />
      </div>
      <nav id={`main-navigation-${location}`} aria-label="Main navigation" data-tour="nav">
        <p className="nav-section-label">
          <span className="nav-label-text">Workspace</span>
        </p>
        {nav.map((entry) => {
          if ("link" in entry) return navLink(entry.link, collapsed);
          const group = { ...entry.group, items: entry.group.items.filter(([href]) => allowed(href)) };
          if (!group.items.length) return null;
          if (collapsed && location === "desktop")
            return <NavFlyout key={group.id} group={group} path={path} />;
          const expanded = !!openGroups[group.id];
          const active = group.items.some(([href]) => isActive(path, href));
          const listId = `nav-${group.id}-${location}`;
          return (
            <div className="nav-group" key={group.id} data-open={expanded || undefined}>
              <button
                type="button"
                className="nav-group-toggle"
                data-active={active || undefined}
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() =>
                  setOpenGroups((g) => ({ ...g, [group.id]: !g[group.id] }))
                }
              >
                <group.icon size={18} aria-hidden="true" />
                <span className="nav-label-text">{group.label}</span>
                <ChevronDown size={15} className="nav-chevron" aria-hidden="true" />
              </button>
              <div className="nav-group-items" id={listId} inert={!expanded}>
                <div>{group.items.map((item) => navLink(item, collapsed, true))}</div>
              </div>
            </div>
          );
        })}
      </nav>
    </>
  );
  return (
    <HeaderSlotContext.Provider
      value={{ back: backSlot, subtitle: subtitleSlot, actions: actionsSlot }}
    >
      <div className="app-canvas">
        <WorkspacePreferences />
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <div
          className="app-frame"
          data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}
        >
          <aside
            className="desktop-sidebar"
            id="main-sidebar"
            data-collapsed={sidebarCollapsed ? "true" : "false"}
          >
            {renderSidebar(sidebarCollapsed, "desktop")}
          </aside>
          <div className="workspace">
            <header className="workspace-header">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild>
                  <button className="header-tool mobile-menu" data-tour="menu" aria-label="Open navigation">
                    <Menu size={18} />
                  </button>
                </SheetTrigger>
                <SheetContent side="left" className="mobile-sidebar">
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  {renderSidebar(false, "mobile")}
                </SheetContent>
              </Sheet>
              <button
                type="button"
                className="header-tool sidebar-collapse-toggle"
                aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-controls="main-sidebar"
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                onClick={() => updateSidebarCollapsed(!sidebarCollapsed)}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
              </button>
              <SearchPalette pages={searchPages.filter((p) => allowed(p.href))} />
              <div className="header-right">
                <FullscreenToggle />
                <ThemeToggle />
                <WorkspaceAlerts />
                {profileMenu}
              </div>
            </header>
            <main
              ref={contentRef}
              id="main-content"
              className="workspace-content"
              tabIndex={-1}
              aria-label={title}
            >
              <div className="page-head">
                <nav className="breadcrumb" aria-label="Breadcrumb">
                  <Link href="/dashboard" aria-label="Home">
                    <House size={14} aria-hidden="true" />
                  </Link>
                  {crumbs.map((c, i) => (
                    <span key={c.label + i}>
                      <ChevronRight size={14} aria-hidden="true" />
                      {i === crumbs.length - 1 ? (
                        <span aria-current="page">{c.label}</span>
                      ) : c.href ? (
                        <Link href={c.href}>{c.label}</Link>
                      ) : (
                        <span>{c.label}</span>
                      )}
                    </span>
                  ))}
                </nav>
                <div className="page-head-row">
                  <div className="header-back" ref={setBackSlot} />
                  <div className="header-titles">
                    <h1>{title}</h1>
                    <p className="header-subtitle" ref={setSubtitleSlot} />
                  </div>
                  <div className="header-actions" ref={setActionsSlot} />
                </div>
              </div>
              {children}
              <footer className="app-footer">
                <span>
                  © {new Date().getFullYear()} m-fleet · Fleet operations for Kenyan transport
                </span>
                <p>
                  Designed &amp; developed by{" "}
                  <a href="https://datadropx.net" target="_blank" rel="noopener">
                    DataDropX
                  </a>
                </p>
              </footer>
            </main>
          </div>
        </div>
        <Tour />
        <Toaster position="top-right" closeButton richColors theme={resolvedTheme === "dark" ? "dark" : "light"} />
      </div>
    </HeaderSlotContext.Provider>
  );
}
