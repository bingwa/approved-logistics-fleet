"use client";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

// Both icons render on the server; the theme class on <html> shows one, so markup matches on hydration.
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      className="header-tool"
      aria-label="Switch between light and dark theme"
      title="Switch theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun size={16} className="theme-icon-dark" aria-hidden="true" />
      <Moon size={16} className="theme-icon-light" aria-hidden="true" />
    </button>
  );
}
