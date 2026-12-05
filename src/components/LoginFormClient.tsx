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
  KeyRound,
  CheckCircle2,
} from "lucide-react";
import AxonMark from "@/components/AxonMark";
import { canAccessAdmin } from "@/lib/rbac";
import type { PortalRole } from "@/lib/types";

export default function LoginFormClient() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<"password" | "otp">("password");

  // Password login state
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Email OTP state
  const [otpEmail, setOtpEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpStep, setOtpStep] = useState<"request" | "verify">("request");
  const [otpNotice, setOtpNotice] = useState<string | null>(null);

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
    setOtpNotice(null);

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

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setLoading(true);
    setError(null);
    setOtpNotice(null);

    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: otpEmail.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        delivered?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Unable to send Email OTP code.");
        return;
      }

      setOtpStep("verify");
      setOtpNotice(
        data.delivered
          ? `A 6-digit login code has been sent to ${otpEmail.trim()}. Check your inbox (and spam folder).`
          : data.message ||
              "OTP generated. If delivery fails, check RESEND_API_KEY configuration or use Password sign-in."
      );
    } catch {
      setError("Network error while requesting Email OTP.");
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: otpEmail.trim(),
          code: otpCode.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: { rbacRole: PortalRole };
      };
      if (!res.ok) {
        setError(data.error || "Invalid or expired 6-digit code.");
        return;
      }

      navigateByRole(data.user?.rbacRole || "APPROVED_MEMBER");
    } catch {
      setError("Network error while verifying Email OTP.");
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
          {authMode === "password"
            ? "Sign in with your registered email or username and password."
            : "Receive a one-time 6-digit login code on your registered email."}
        </p>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Authentication method"
        className="grid grid-cols-2 gap-1.5 p-1 mb-5 rounded-xl bg-void-subtle border border-void-border font-mono text-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={authMode === "password"}
          onClick={() => {
            setAuthMode("password");
            setError(null);
            setOtpNotice(null);
          }}
          className={`py-2 px-3 rounded-lg font-medium flex items-center justify-center gap-1.5 transition-colors ${
            authMode === "password"
              ? "bg-void-card text-ink border border-void-border shadow-sm"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Lock className="w-3.5 h-3.5 text-cyan-axon" />
          <span>Password</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={authMode === "otp"}
          onClick={() => {
            setAuthMode("otp");
            setError(null);
          }}
          className={`py-2 px-3 rounded-lg font-medium flex items-center justify-center gap-1.5 transition-colors ${
            authMode === "otp"
              ? "bg-void-card text-ink border border-void-border shadow-sm"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <KeyRound className="w-3.5 h-3.5 text-cyan-axon" />
          <span>Email OTP</span>
        </button>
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

      {otpNotice && authMode === "otp" && (
        <div className="mb-4 p-3 rounded-lg bg-circuit-green/10 border border-circuit-green/35 text-circuit-green text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{otpNotice}</span>
        </div>
      )}

      {authMode === "password" ? (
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
      ) : otpStep === "request" ? (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <div>
            <label
              htmlFor="login-otp-email"
              className="block text-slate-700 dark:text-slate-300 mb-1.5 text-xs font-medium"
            >
              Registered Email Address
            </label>
            <div className="relative">
              <input
                id="login-otp-email"
                type="email"
                autoComplete="email"
                required
                value={otpEmail}
                onChange={(e) => setOtpEmail(e.target.value)}
                placeholder="you@uet.edu.pk or member@askme.pk"
                className="w-full bg-void-400 border border-void-border rounded-lg px-3.5 py-2.5 pl-9 text-sm text-ink placeholder-slate-400 focus:outline-none focus:border-cyan-axon"
              />
              <Mail className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-[#0F172A] dark:bg-white hover:opacity-90 text-white dark:text-[#0A0D14] text-sm font-medium rounded-lg transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <span>{loading ? "Sending Code..." : "Send 6-Digit Login Code"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5 text-xs">
              <label
                htmlFor="login-otp-code"
                className="text-slate-700 dark:text-slate-300 font-medium"
              >
                6-Digit Verification Code
              </label>
              <button
                type="button"
                onClick={() => {
                  setOtpStep("request");
                  setOtpCode("");
                  setError(null);
                }}
                className="text-cyan-axon hover:underline font-mono text-[11px]"
              >
                Change email
              </button>
            </div>
            <input
              id="login-otp-code"
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              autoComplete="one-time-code"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className="w-full bg-void-400 border border-void-border rounded-lg px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-ink placeholder-slate-400 focus:outline-none focus:border-cyan-axon"
            />
          </div>

          <button
            type="submit"
            disabled={loading || otpCode.length !== 6}
            className="w-full py-2.5 bg-[#0F172A] dark:bg-white hover:opacity-90 text-white dark:text-[#0A0D14] text-sm font-medium rounded-lg transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <span>{loading ? "Verifying..." : "Verify & Sign In"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
}
