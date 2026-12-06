"use client";
import { WorkspacePreferences } from "@/components/workspace/WorkspacePreferences";
import { WorkspaceAlerts } from "@/components/workspace/WorkspaceAlerts";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  LayoutDashboard,
  Truck,
  CarFront,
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
  ChevronsUpDown,
  PanelLeftClose,
  PanelLeftOpen,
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
        ["/vehicles", "Vehicles", CarFront],
        ["/drivers", "Drivers", UsersRound],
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
      ],
    },
  },
  { link: ["/reports", "Reports", ChartNoAxesCombined] },
];
const navigation = nav.flatMap((e) => ("link" in e ? [e.link] : e.group.items));
const titles: Record<string, string> = { "/settings": "Settings", "/profile": "Your profile" };
const roleNames: Record<string, string> = {
  ADMIN: "Administrator",
  MANAGER: "Fleet manager",
  DRIVER: "Driver",
  VIEWER: "Viewer",
  USER: "Team member",
};
const isActive = (path: string, href: string) => path === href || path.startsWith(href + "/");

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
          <group.icon size={19} aria-hidden="true" />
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
            <Icon size={17} aria-hidden="true" />
            {label}
          </Link>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export function AppLayout({ children }: { children: React.ReactNode }) {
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
  const userName = session?.user?.name || "Your account";
  const userEmail = session?.user?.email || "";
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
  const profileMenu = (collapsed: boolean, location: "desktop" | "mobile") => (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="user-card"
          aria-label={`Account menu for ${userName}`}
          title={collapsed ? `${userName} · ${userRole}` : undefined}
          data-active={path === "/profile" || path === "/settings" ? "true" : undefined}
        >
          <span className="avatar" aria-hidden="true">
            {userInitials}
          </span>
          <span className="user-card-copy">
            <strong>{userName}</strong>
            <small>{userRole}</small>
          </span>
          <ChevronsUpDown size={16} className="profile-chevron" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="profile-menu"
        side={collapsed && location === "desktop" ? "right" : "top"}
        align={collapsed && location === "desktop" ? "end" : "start"}
      >
        <DropdownMenuLabel className="profile-menu-head">
          <span className="avatar avatar-lg" aria-hidden="true">
            {userInitials}
          </span>
          <span>
            <strong>{userName}</strong>
            {userEmail && <small>{userEmail}</small>}
            <span className="role-badge">{userRole}</span>
          </span>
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
      <Icon size={sub ? 17 : 19} aria-hidden="true" />
      <span className="nav-label-text">{label}</span>
    </Link>
  );
  const renderSidebar = (collapsed: boolean, location: "desktop" | "mobile") => (
    <>
      <div className="sidebar-brand-row">
        <Brand />
        {location === "desktop" && (
          <button
            type="button"
            className="sidebar-collapse-toggle"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-controls="main-navigation-desktop"
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => updateSidebarCollapsed(!collapsed)}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        )}
      </div>
      <nav id={`main-navigation-${location}`} aria-label="Main navigation">
        {nav.map((entry) => {
          if ("link" in entry) return navLink(entry.link, collapsed);
          const group = entry.group;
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
                <group.icon size={19} aria-hidden="true" />
                <span className="nav-label-text">{group.label}</span>
                <ChevronDown size={16} className="nav-chevron" aria-hidden="true" />
              </button>
              <div className="nav-group-items" id={listId} inert={!expanded}>
                <div>{group.items.map((item) => navLink(item, collapsed, true))}</div>
              </div>
            </div>
          );
        })}
      </nav>
      <div className="sidebar-bottom">{profileMenu(collapsed, location)}</div>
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
            data-collapsed={sidebarCollapsed ? "true" : "false"}
          >
            {renderSidebar(sidebarCollapsed, "desktop")}
          </aside>
          <div className="workspace">
            <header className="workspace-header">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild>
                  <button className="mobile-menu icon-action" aria-label="Open navigation">
                    <Menu size={20} />
                  </button>
                </SheetTrigger>
                <SheetContent side="left" className="mobile-sidebar">
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  {renderSidebar(false, "mobile")}
                </SheetContent>
              </Sheet>
              <div className="header-back" ref={setBackSlot} />
              <div className="header-titles">
                <h1>{title}</h1>
                <p className="header-subtitle" ref={setSubtitleSlot} />
              </div>
              <div className="header-right">
                <div className="header-actions" ref={setActionsSlot} />
                <WorkspaceAlerts />
              </div>
            </header>
            <main
              ref={contentRef}
              id="main-content"
              className="workspace-content"
              tabIndex={-1}
              aria-label={title}
            >
              {children}
            </main>
          </div>
        </div>
        <Toaster position="bottom-right" closeButton richColors />
      </div>
    </HeaderSlotContext.Provider>
  );
}
