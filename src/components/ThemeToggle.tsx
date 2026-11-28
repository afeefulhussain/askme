"use client";

import React, { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta && resolvedTheme) {
      meta.setAttribute(
        "content",
        resolvedTheme === "dark" ? "dark" : "light"
      );
    }
  }, [mounted, resolvedTheme]);

  const isDark = !mounted || resolvedTheme === "dark";

  const handleToggle = () => {
    setTheme(isDark ? "light" : "dark");
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-void-border bg-void-card hover:border-cyan-axon/60 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors font-mono text-[11px] ${
        compact ? "w-8 h-8" : "h-8 px-2.5"
      }`}
    >
      {isDark ? (
        <Sun className="w-3.5 h-3.5 text-amber-500 dark:text-cyan-axon shrink-0" />
      ) : (
        <Moon className="w-3.5 h-3.5 text-slate-700 shrink-0" />
      )}
      {!compact && (
        <span className="hidden lg:inline">
          {mounted ? (isDark ? "Light" : "Dark") : "Theme"}
        </span>
      )}
    </button>
  );
}
