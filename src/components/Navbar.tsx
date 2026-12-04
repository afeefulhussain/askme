"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldCheck,
  ChevronDown,
  Menu,
  X,
  ArrowUpRight,
  Users,
  Bell,
} from "lucide-react";
import type { SessionUser, UserFeaturePermissions } from "@/lib/types";
import { canAccessDashboard, canOpenAdminWorkspace } from "@/lib/rbac";
import AxonMark from "@/components/AxonMark";
import LogoutButton from "@/components/LogoutButton";
import ThemeToggle from "@/components/ThemeToggle";

export default function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [utilitiesOpen, setUtilitiesOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [permissions, setPermissions] = useState<UserFeaturePermissions | null>(
    null
  );
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          authenticated: boolean;
          user: SessionUser | null;
          permissions?: UserFeaturePermissions | null;
        };
        const user = data.authenticated ? data.user : null;
        setSessionUser(user);
        setPermissions(data.authenticated ? data.permissions || null : null);
        if (user && canAccessDashboard(user.rbacRole)) {
          const notifRes = await fetch("/api/notifications", {
            cache: "no-store",
          }).catch(() => null);
          if (notifRes?.ok) {
            const nd = (await notifRes.json()) as { unreadCount?: number };
            setUnreadNotifications(nd.unreadCount || 0);
          }
        } else {
          setUnreadNotifications(0);
        }
      }
    } catch {
      setSessionUser(null);
      setPermissions(null);
      setUnreadNotifications(0);
    }
  }, []);

  useEffect(() => {
    fetchSession();
    const handler = () => fetchSession();
    window.addEventListener("axon-auth-changed", handler);
    return () => window.removeEventListener("axon-auth-changed", handler);
  }, [fetchSession, pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setUtilitiesOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setUtilitiesOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  return (
    <header className="sticky top-0 z-50 w-full bg-void/90 backdrop-blur-md border-b border-void-border no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Brand Identity */}
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="w-9 h-9 rounded-lg border border-void-border/80 bg-void-card flex items-center justify-center p-1 group-hover:border-slate-400 dark:group-hover:border-slate-600 transition-colors">
              <AxonMark className="w-full h-full text-ink" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-serif text-lg font-bold tracking-tight text-ink">
                AXON
              </span>
              <span className="text-[10px] font-sans tracking-wide text-ink-muted mt-0.5">
                Together We Transmit
              </span>
            </div>
          </Link>

          {/* Desktop Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1"
          >
            <Link
              href="/about"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname === "/about"
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              About
            </Link>
            <Link
              href="/wings"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/wings")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              11 Directorates
            </Link>
            <Link
              href="/events"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/events")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              Events
            </Link>
            <Link
              href="/projects"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/projects")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              Projects
            </Link>
            <Link
              href="/blogs"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/blogs")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              Research &amp; Blogs
            </Link>

            {/* Clean More Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                aria-expanded={utilitiesOpen}
                onClick={() => setUtilitiesOpen((prev) => !prev)}
                className="px-3 py-1.5 text-[13px] font-medium text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70 rounded-lg inline-flex items-center gap-1 transition-colors"
              >
                <span>More</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    utilitiesOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {utilitiesOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl bg-void-card border border-void-border p-1.5 text-sm shadow-sm z-50">
                  <Link
                    href="/verify"
                    onClick={() => setUtilitiesOpen(false)}
                    className="flex items-start gap-2.5 px-3 py-2.5 text-ink hover:bg-void-subtle rounded-lg transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-cyan-axon shrink-0 mt-0.5" />
                    <div>
                      <div className="font-medium text-[13px] leading-snug">
                        Verify Credential
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Certificates &amp; Member IDs
                      </div>
                    </div>
                  </Link>
                  <Link
                    href="/talent"
                    onClick={() => setUtilitiesOpen(false)}
                    className="flex items-start gap-2.5 px-3 py-2.5 text-ink hover:bg-void-subtle rounded-lg transition-colors"
                  >
                    <Users className="w-4 h-4 text-cyan-axon shrink-0 mt-0.5" />
                    <div>
                      <div className="font-medium text-[13px] leading-snug">
                        Talent Directory
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Verified Member Portfolios
                      </div>
                    </div>
                  </Link>
                </div>
              )}
            </div>
          </nav>

          {/* Right Action CTAs + Theme Toggle */}
          <div className="hidden sm:flex items-center gap-2.5">
            <ThemeToggle />
            {sessionUser && canAccessDashboard(sessionUser.rbacRole) ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard?tab=notifications"
                  aria-label="Workspace notifications"
                  className="relative p-2 rounded-lg border border-void-border/80 text-ink hover:border-cyan-axon transition-colors"
                >
                  <Bell className="w-4 h-4 text-cyan-axon" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-cyan-axon text-white dark:text-[#0A0D14] text-[9px] font-bold leading-none">
                      {unreadNotifications}
                    </span>
                  )}
                </Link>
                <Link
                  href={
                    canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                      ? "/admin"
                      : "/dashboard"
                  }
                  className="px-4 py-2 text-[13px] font-medium text-white dark:text-[#0A0D14] bg-[#0F172A] dark:bg-white hover:opacity-90 rounded-lg transition-opacity inline-flex items-center gap-1.5"
                >
                  <span>
                    {canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                      ? "Console"
                      : "Dashboard"}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
                <LogoutButton
                  label="Sign Out"
                  redirectTo="/"
                  onAfterLogout={() => setSessionUser(null)}
                  className="px-3 py-2 rounded-lg border border-void-border/80 text-[13px] font-medium text-ink-muted hover:text-red-500 hover:border-red-500/40 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                />
              </div>
            ) : (
              <Link
                href="/join"
                className="px-4 py-2 text-[13px] font-medium text-white dark:text-[#0A0D14] bg-[#0F172A] dark:bg-white hover:opacity-90 rounded-lg transition-opacity inline-flex items-center gap-1.5"
              >
                <span>Join AXON</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {/* Mobile controls */}
          <div className="flex md:hidden items-center gap-2">
            <ThemeToggle compact />
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="p-2 text-ink-muted hover:text-ink"
            >
              {mobileMenuOpen ? (
                <X className="w-6 h-6" />
              ) : (
                <Menu className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-void-border bg-void-card px-4 pt-3 pb-6 space-y-1.5 font-sans text-sm">
          <Link
            href="/about"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            About AXON
          </Link>
          <Link
            href="/wings"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            11 Directorates
          </Link>
          <Link
            href="/events"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Events &amp; Workshops
          </Link>
          <Link
            href="/projects"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Student Projects
          </Link>
          <Link
            href="/blogs"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Research &amp; Blogs
          </Link>
          <Link
            href="/talent"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Talent Directory
          </Link>
          <div className="pt-2 border-t border-void-border">
            <Link
              href="/verify"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 py-2 text-cyan-axon"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Verify Credential / Member ID</span>
            </Link>
          </div>
          <div className="pt-3">
            {sessionUser && canAccessDashboard(sessionUser.rbacRole) ? (
              <div className="flex flex-col gap-2">
                <Link
                  href={
                    canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                      ? "/admin"
                      : "/dashboard"
                  }
                  onClick={() => setMobileMenuOpen(false)}
                  className="block w-full py-2.5 text-center text-sm bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] font-medium rounded-lg"
                >
                  {canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                    ? "Open Console"
                    : "Open Dashboard"}
                </Link>
                <LogoutButton
                  label="Sign Out"
                  redirectTo="/"
                  onAfterLogout={() => {
                    setSessionUser(null);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2.5 text-center text-sm border border-void-border text-ink hover:text-red-500 hover:border-red-500/40 font-medium rounded-lg inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                />
              </div>
            ) : (
              <Link
                href="/join"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full py-2.5 text-center text-sm bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] font-medium rounded-lg"
              >
                Apply to Join AXON
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
