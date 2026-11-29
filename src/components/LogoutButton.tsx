"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

interface LogoutButtonProps {
  label?: string;
  redirectTo?: string;
  className?: string;
  onAfterLogout?: () => void;
}

export default function LogoutButton({
  label = "Sign Out",
  redirectTo = "/login",
  className,
  onAfterLogout,
}: LogoutButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.dispatchEvent(new Event("axon-auth-changed"));
      if (onAfterLogout) onAfterLogout();
      router.push(redirectTo);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      aria-label={label}
      className={
        className ||
        "px-3.5 py-2 bg-void-card border border-void-border hover:border-red-500/50 hover:text-red-500 text-ink rounded inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
      }
    >
      <LogOut className="w-3.5 h-3.5 shrink-0" />
      <span>{loading ? "Signing out..." : label}</span>
    </button>
  );
}
