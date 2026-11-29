"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  KeyRound,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Lock,
  Eye,
  EyeOff,
} from "lucide-react";
import AxonMark from "@/components/AxonMark";
import { canAccessAdmin } from "@/lib/rbac";
import type { PortalRole } from "@/lib/types";

export default function LoginFormClient() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<"password" | "otp">("password");
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [devPreviewCode, setDevPreviewCode] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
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
          email: email.trim(),
          password,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: { rbacRole: PortalRole };
      };
      if (!res.ok) {
        setError(data.error || "Invalid @askme.pk login credentials.");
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
    setDevPreviewCode(null);

    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = (await res.json()) as {
        error?: string;
        message?: string;
        provider?: string;
        sentVia?: string;
        recipientName?: string;
        devOtpPreview?: string;
      };

      if (!res.ok) {
        setError(data.error || "Failed to send verification code.");
        return;
      }

      setRecipientName(data.recipientName || email.trim());
      setStep("otp");
      setSentNotice(
        data.message ||
          `6-digit verification code sent via ${data.provider || data.sentVia || "email"} to ${email.trim()}.`
      );
      if (data.devOtpPreview) {
        setDevPreviewCode(data.devOtpPreview);
      }
    } catch {
      setError("Network error while requesting verification code.");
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
          email: email.trim(),
          code: otpCode.trim(),
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        user?: { rbacRole: PortalRole };
      };

      if (!res.ok) {
        setError(data.error || "OTP verification failed.");
        return;
      }

      navigateByRole(data.user?.rbacRole || "APPROVED_MEMBER");
    } catch {
      setError("Network error while verifying OTP.");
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
          Sign in with your @askme.pk credentials or a 6-digit email code.
        </p>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Authentication method"
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-void-subtle border border-void-border mb-6"
      >
        <button
          type="button"
          role="tab"
          aria-selected={authMode === "password"}
          onClick={() => {
            setAuthMode("password");
            setError(null);
          }}
          className={`py-2 rounded-lg text-xs font-medium transition-colors ${
            authMode === "password"
              ? "bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14]"
              : "text-slate-600 dark:text-slate-300 hover:text-ink"
          }`}
        >
          Password
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={authMode === "otp"}
          onClick={() => {
            setAuthMode("otp");
            setError(null);
          }}
          className={`py-2 rounded-lg text-xs font-medium transition-colors ${
            authMode === "otp"
              ? "bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14]"
              : "text-slate-600 dark:text-slate-300 hover:text-ink"
          }`}
        >
          Email OTP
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

      {authMode === "password" ? (
        <form onSubmit={handlePasswordLogin} className="space-y-4">
          <div>
            <label
              htmlFor="login-email-input"
              className="block text-slate-700 dark:text-slate-300 mb-1.5 text-xs font-medium"
            >
              Email Address
            </label>
            <div className="relative">
              <input
                id="login-email-input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@askme.pk"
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
      ) : step === "email" ? (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <div>
            <label
              htmlFor="otp-email-input"
              className="block text-slate-700 dark:text-slate-300 mb-1.5 text-xs font-medium"
            >
              Registered Email Address
            </label>
            <div className="relative">
              <input
                id="otp-email-input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@askme.pk"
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
            <span>
              {loading ? "Sending code..." : "Send 6-Digit Code"}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          {sentNotice && (
            <div className="p-3 rounded-lg bg-circuit-green/10 border border-circuit-green/30 text-circuit-green text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{recipientName}</div>
                <div>{sentNotice}</div>
              </div>
            </div>
          )}

          {devPreviewCode && (
            <div className="p-3 rounded-lg bg-cyan-axon/10 border border-cyan-axon/30 text-ink flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-cyan-axon font-medium">
                  Verification Preview
                </div>
                <div className="text-lg font-mono font-bold tracking-widest text-ink">
                  {devPreviewCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOtpCode(devPreviewCode)}
                className="px-3 py-1.5 bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] font-medium rounded-md text-xs"
              >
                Use Code
              </button>
            </div>
          )}

          <div>
            <label
              htmlFor="otp-code-input"
              className="block text-slate-700 dark:text-slate-300 mb-1.5 text-xs font-medium"
            >
              6-Digit Verification Code
            </label>
            <div className="relative">
              <input
                id="otp-code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) =>
                  setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="000000"
                className="w-full bg-void-400 border border-void-border rounded-lg px-4 py-3 pl-10 text-ink font-mono tracking-[0.4em] text-base font-bold placeholder-slate-400 focus:outline-none focus:border-cyan-axon"
              />
              <KeyRound className="w-4 h-4 text-cyan-axon absolute left-3 top-3.5" />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || otpCode.length !== 6}
            className="w-full py-2.5 bg-[#0F172A] dark:bg-white hover:opacity-90 text-white dark:text-[#0A0D14] text-sm font-medium rounded-lg transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <span>{loading ? "Verifying..." : "Verify & Continue"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setStep("email");
              setOtpCode("");
              setError(null);
            }}
            className="w-full py-2 text-ink-muted hover:text-ink flex items-center justify-center gap-1.5 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Use Different Email</span>
          </button>
        </form>
      )}
    </div>
  );
}
