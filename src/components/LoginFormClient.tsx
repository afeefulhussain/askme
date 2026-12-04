"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  ArrowRight,
  AlertCircle,
  Lock,
  Eye,
  EyeOff,
} from "lucide-react";
import AxonMark from "@/components/AxonMark";
import { canAccessAdmin } from "@/lib/rbac";
import type { PortalRole } from "@/lib/types";

export default function LoginFormClient() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const navigateByRole = (role: PortalRole) => {
    window.dispatchEvent(new Event("axon-auth-changed"));
    if (canAccessAdmin(role)) {
      router.push("/admin");
    } else {
      router.push("/dashboard");
    }
    router.refresh();
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: identifier.trim(),
          password,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: { rbacRole: PortalRole };
      };
      if (!res.ok) {
        setError(data.error || "Invalid email/username or password.");
        return;
      }

      navigateByRole(data.user?.rbacRole || "APPROVED_MEMBER");
    } catch {
      setError("Network error while signing in.");
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="p-7 sm:p-8 rounded-2xl bg-void-card border border-void-border font-sans text-sm">
      <div className="text-center mb-6">
        <div className="w-12 h-12 rounded-xl bg-void-subtle border border-void-border flex items-center justify-center p-2 mx-auto mb-3.5">
          <AxonMark className="w-full h-full text-ink" />
        </div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
          AXON Portal Sign-In
        </h1>
        <p className="text-ink-muted text-xs mt-1">
          Sign in with your registered email or username and password.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handlePasswordLogin} className="space-y-4">
        <div>
          <label
            htmlFor="login-email-input"
            className="block text-slate-700 dark:text-slate-300 mb-1.5 text-xs font-medium"
          >
            Email or Username
          </label>
          <div className="relative">
            <input
              id="login-email-input"
              type="text"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@askme.pk or username"
              className="w-full bg-void-400 border border-void-border rounded-lg px-3.5 py-2.5 pl-9 text-sm text-ink placeholder-slate-400 focus:outline-none focus:border-cyan-axon"
            />
            <Mail className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
          </div>
        </div>

        <div>
          <label
            htmlFor="login-password-input"
            className="block text-slate-700 dark:text-slate-300 mb-1.5 text-xs font-medium"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="login-password-input"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full bg-void-400 border border-void-border rounded-lg px-3.5 py-2.5 pl-9 pr-10 text-sm text-ink placeholder-slate-400 focus:outline-none focus:border-cyan-axon"
            />
            <Lock className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2.5 top-2 p-1 text-ink-muted hover:text-ink rounded"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 bg-[#0F172A] dark:bg-white hover:opacity-90 text-white dark:text-[#0A0D14] text-sm font-medium rounded-lg transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <span>{loading ? "Signing in..." : "Sign In"}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
