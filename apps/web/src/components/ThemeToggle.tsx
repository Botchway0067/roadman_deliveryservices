"use client";

import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

function currentTheme(): Theme {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") return attr;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const toggle = () => {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("roadman-theme", next);
    } catch {
      // ignore storage failures — theme still applies for this visit
    }
  };

  // Both icons are rendered; CSS shows the right one from the active theme so
  // there is no hydration flash and no client state to keep in sync.
  return (
    <button
      type="button"
      onClick={toggle}
      className={`theme-toggle ${className}`.trim()}
      aria-label="Toggle light or dark theme"
      title="Toggle light or dark theme"
    >
      <Moon size={17} className="theme-icon-moon" aria-hidden="true" />
      <Sun size={17} className="theme-icon-sun" aria-hidden="true" />
    </button>
  );
}
