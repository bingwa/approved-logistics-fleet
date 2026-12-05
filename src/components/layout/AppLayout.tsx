"use client";
import { WorkspacePreferences } from "@/components/workspace/WorkspacePreferences";
import { WorkspaceAlerts } from "@/components/workspace/WorkspaceAlerts";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  ChevronDown,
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
import { Toaster } from "sonner";
const navigation = [
  ["/dashboard", "Overview", LayoutDashboard],
  ["/vehicles", "Vehicles", Truck],
  ["/drivers", "Drivers", UsersRound],
  ["/fuel", "Fuel records", Fuel],
  ["/maintenance", "Maintenance", Wrench],
  ["/compliance", "Compliance", ShieldCheck],
  ["/reports", "Reports", ChartNoAxesCombined],
] as const;
export function AppLayout({
  children,
}: {
  children: React.ReactNode;
  isDemoMode?: boolean;
}) {
  const path = usePathname();
  const contentRef = useRef<HTMLElement>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [open, setOpen] = useState(false);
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
    setProfileExpanded(false);
  }, [path]);
  const { data: session } = useSession();
  const userName = session?.user?.name || "Your account";
  const userRole = session?.user?.role?.toLowerCase() || "Team member";
  const userInitials =
    session?.user?.name?.slice(0, 2).toUpperCase() || "MF";
  function updateSidebarCollapsed(collapsed: boolean) {
    setSidebarCollapsed(collapsed);
    try {
      window.localStorage.setItem("mfleet-sidebar-collapsed", String(collapsed));
    } catch {
      // The current session still keeps the selected width.
    }
  }
  const title =
    navigation.find((item) => path.startsWith(item[0]))?.[1] ||
    (path === "/settings" ? "Workspace settings" : "Your profile");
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
            onClick={() => {
              updateSidebarCollapsed(!collapsed);
              setProfileExpanded(false);
            }}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>
        )}
      </div>
      <nav id={`main-navigation-${location}`} aria-label="Main navigation">
        {navigation.map(([href, label, Icon]) => (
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
      </nav>
      <div className="sidebar-bottom">
        <Link
          className={
            path === "/settings" ? "settings-link active" : "settings-link"
          }
          title={collapsed ? "Settings" : undefined}
          href="/settings"
          onClick={() => setOpen(false)}
        >
          <Settings size={19} aria-hidden="true" />
          <span className="nav-label-text">Settings</span>
        </Link>
        <button
          type="button"
          className="user-card"
          aria-expanded={profileExpanded}
          aria-controls={`sidebar-profile-actions-${location}`}
          aria-label={`${profileExpanded ? "Hide" : "Show"} account actions for ${userName}`}
          title={collapsed ? `${userName} · ${userRole}` : undefined}
          data-active={path === "/profile" ? "true" : undefined}
          onClick={() => {
            if (collapsed) updateSidebarCollapsed(false);
            setProfileExpanded((expanded) => !expanded);
          }}
        >
          <span className="avatar" aria-hidden="true">
            {userInitials}
          </span>
          <span className="user-card-copy">
            <strong>{userName}</strong>
            <small>{userRole}</small>
          </span>
          <ChevronDown
            size={16}
            className={
              profileExpanded ? "profile-chevron is-open" : "profile-chevron"
            }
            aria-hidden="true"
          />
        </button>
        <div
          id={`sidebar-profile-actions-${location}`}
          className="sidebar-profile-actions"
          data-state={profileExpanded ? "open" : "closed"}
          hidden={!profileExpanded}
        >
          <Link
            href="/profile"
            className="profile-action"
            onClick={() => {
              setOpen(false);
              setProfileExpanded(false);
            }}
          >
            <UserRound size={16} aria-hidden="true" /> Your profile
          </Link>
          <button
            type="button"
            className="signout"
            onClick={() => signOut({ callbackUrl: "/auth/signin" })}
          >
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </div>
      </div>
    </>
  );
  return (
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
                <button
                  className="mobile-menu icon-action"
                  aria-label="Open navigation"
                >
                  <Menu size={20} />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="mobile-sidebar">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                {renderSidebar(false, "mobile")}
              </SheetContent>
            </Sheet>
            <div>
              <h1>{title}</h1>
            </div>
            <div className="header-right">
              <WorkspaceAlerts />
              <Link
                href="/profile"
                className="icon-action"
                aria-label="Your profile"
              >
                {session?.user?.name?.slice(0, 1) || "M"}
              </Link>
            </div>
          </header>
          <main
            ref={contentRef}
            id="main-content"
            className="workspace-content"
            tabIndex={0}
            aria-label={title}
          >
            {children}
          </main>
        </div>
      </div>
      <Toaster position="bottom-right" closeButton richColors />
    </div>
  );
}
