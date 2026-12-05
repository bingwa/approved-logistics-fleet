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
  UsersRound,
  Fuel,
  Wrench,
  ShieldCheck,
  ChartNoAxesCombined,
  Settings,
  Menu,
  LogOut,
  UserRound,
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
import { HeaderSlotContext } from "./PageHeader";
import { Toaster } from "sonner";
type NavItem = readonly [string, string, typeof Truck];
// Grouped by what the user is doing: the fleet itself, the records kept on it, and what they show.
const groups: Array<{ label: string | null; items: NavItem[] }> = [
  { label: null, items: [["/dashboard", "Overview", LayoutDashboard]] },
  {
    label: "Fleet",
    items: [
      ["/vehicles", "Vehicles", Truck],
      ["/drivers", "Drivers", UsersRound],
    ],
  },
  {
    label: "Records",
    items: [
      ["/fuel", "Fuel records", Fuel],
      ["/maintenance", "Maintenance", Wrench],
      ["/compliance", "Compliance", ShieldCheck],
    ],
  },
  {
    label: "Insights",
    items: [["/reports", "Reports", ChartNoAxesCombined]],
  },
  { label: "Workspace", items: [["/settings", "Settings", Settings]] },
];
const navigation = groups.flatMap((g) => g.items);
const roleNames: Record<string, string> = {
  ADMIN: "Administrator",
  MANAGER: "Fleet manager",
  DRIVER: "Driver",
  VIEWER: "Viewer",
  USER: "Team member",
};
export function AppLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const contentRef = useRef<HTMLElement>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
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
    navigation.find((item) => path.startsWith(item[0]))?.[1] || "Your profile";
  const profileMenu = (collapsed: boolean, location: "desktop" | "mobile") => (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="user-card"
          aria-label={`Account menu for ${userName}`}
          title={collapsed ? `${userName} · ${userRole}` : undefined}
          data-active={path === "/profile" ? "true" : undefined}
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
        {groups.map((group) => (
          <div className="nav-group" key={group.label || "home"}>
            {group.label && (
              <p className="nav-group-label" aria-hidden={collapsed || undefined}>
                {group.label}
              </p>
            )}
            {group.items.map(([href, label, Icon]) => (
              <Link
                key={href}
                href={href}
                aria-current={path.startsWith(href) ? "page" : undefined}
                title={collapsed ? label : undefined}
                onClick={() => setOpen(false)}
              >
                <Icon size={19} aria-hidden="true" />
                <span className="nav-label-text">{label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-bottom">{profileMenu(collapsed, location)}</div>
    </>
  );
  return (
    <HeaderSlotContext.Provider
      value={{ subtitle: subtitleSlot, actions: actionsSlot }}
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
